import { createHash, timingSafeEqual } from "node:crypto";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { clientIp, hit } from "@/lib/guard";
import { loadProducts, ordersPlaced, ordersTouched } from "@/lib/mcp/data";
import { dayRange, monthSummary, orderRows, productProfit } from "@/lib/mcp/report";

// Read-only MCP server for the owner's sales advisor in Claude (custom connector). The address carries a long secret
// (MCP_TOKEN, set in Vercel, never in the code); a wrong or missing one answers 404 as if nothing were here. Tools only
// read, inside READ ONLY transactions (lib/mcp/data.ts), and never return a customer's name, phone or address.

const PER_MINUTE = 60;
const MAX_DAYS = 93;

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

function period(from: string, to: string) {
  const r = dayRange(from, to);
  if (!r) return "Bad dates: 'from' must be a day on or before 'to'.";
  if (r.days > MAX_DAYS) return `At most ${MAX_DAYS} days per call: split the period.`;
  return r;
}

const NOTE =
  "Amounts in MAD (dirham). A sale counts on its delivery day, a return on the day it came back (finance page rules). " +
  "deliveryCost = what the carrier keeps; confirmationCost = the confirming agent's pay at today's rates (null: confirmed by the owner, free). " +
  "Orders before 2026-11 came from the old platform: delivered only, no source, some without a purchase price.";

const mcp = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_products",
      {
        title: "Products",
        description: "Every product: name, category, purchase price and sale price per colour, stock, and whether it is shown in the shop.",
        inputSchema: z.object({}),
        annotations: READ,
      },
      async () => json({ products: await loadProducts() }),
    );

    server.registerTool(
      "get_orders",
      {
        title: "Orders",
        description: `Orders placed between two days (inclusive, at most ${MAX_DAYS} days): number, date, products and quantities, total, delivery cost, confirmation cost, city, status, source. No customer names, phones or addresses.`,
        inputSchema: z.object({ from: day.describe("First day, YYYY-MM-DD"), to: day.describe("Last day, YYYY-MM-DD") }),
        annotations: READ,
      },
      async ({ from, to }) => {
        const p = period(from, to);
        if (typeof p === "string") return fail(p);
        const orders = orderRows(await ordersPlaced(p.from, p.to));
        return json({ from, to, count: orders.length, note: NOTE, orders });
      },
    );

    server.registerTool(
      "get_monthly_summary",
      {
        title: "Monthly summary",
        description: "One month: orders placed, delivered, returned, cancelled, sales, purchase cost of the goods, delivery, returns, profit, and the confirmation cost.",
        inputSchema: z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "YYYY-MM").describe("Month, YYYY-MM") }),
        annotations: READ,
      },
      async ({ month }) => {
        const from = new Date(`${month}-01T00:00:00Z`);
        const to = new Date(from);
        to.setUTCMonth(to.getUTCMonth() + 1);
        return json({ month, note: NOTE, ...monthSummary(await ordersTouched(from, to), from, to) });
      },
    );

    server.registerTool(
      "get_product_profit",
      {
        title: "Profit per product",
        description: `Each product sold between two days (inclusive, at most ${MAX_DAYS} days): quantity, sales, purchase cost, its share of delivery, confirmation and returns, net profit and margin %, weakest margin first. marginPct null = a purchase price is missing.`,
        inputSchema: z.object({ from: day.describe("First day, YYYY-MM-DD"), to: day.describe("Last day, YYYY-MM-DD") }),
        annotations: READ,
      },
      async ({ from, to }) => {
        const p = period(from, to);
        if (typeof p === "string") return fail(p);
        return json({ from, to, note: NOTE, products: productProfit(await ordersTouched(p.from, p.to), p.from, p.to) });
      },
    );
  },
  { serverInfo: { name: "electrobrothers-sales", version: "1.0.0" } },
);

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The secret in the address against MCP_TOKEN, in constant time. No token set (or a short one) = the server is off. */
function allowed(token: string) {
  const secret = process.env.MCP_TOKEN ?? "";
  return secret.length >= 32 && timingSafeEqual(digest(token), digest(secret));
}

async function handle(request: Request, { params }: { params: Promise<{ token: string }> }) {
  // Counted before the secret is checked, so guessing it is as slow as using it.
  if ((await hit(`mcp:${await clientIp()}`, 60)) > PER_MINUTE) {
    return new Response("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
  }
  if (!allowed((await params).token)) return new Response("Not found", { status: 404 });
  return mcp(request);
}

export { handle as GET, handle as POST, handle as DELETE };
