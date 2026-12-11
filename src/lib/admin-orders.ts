import type { Prisma } from "@/generated/prisma/client";
import { ORDER_STATUSES, type OrderStatus } from "./order-rules";
import { normalizeMoroccanPhone } from "./phone";
import { reviewAskSince } from "./reviews/ask";
import { moroccanDate } from "./time";

/**
 * `view: "board"` shows the orders as columns by status (desktop) instead of the table. `reviewAsk`: delivered orders
 * still waiting for their review request (lib/reviews/ask.ts), oldest delivery first. `products`: orders holding any of
 * these products (productKey), whatever else is in them.
 */
export type OrderFilters = { status?: OrderStatus; q?: string; city?: string; products?: string[]; risky?: boolean; reviewAsk?: boolean; msg?: MessageFilter; from?: string; to?: string; page: number; view?: "board" };

/** WhatsApp messages: review request sent, offer sent, cancelled with no "why?" message yet. */
const MESSAGE_FILTERS = ["review_sent", "offer_sent", "cancel_nomsg"] as const;
export type MessageFilter = (typeof MESSAGE_FILTERS)[number];
const MESSAGE_WHERE: Record<MessageFilter, Prisma.OrderWhereInput> = {
  review_sent: { reviewAskedAt: { not: null } },
  offer_sent: { offerSentAt: { not: null } },
  cancel_nomsg: { status: "CANCELLED", cancelMsgSentAt: null },
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const isoDate = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/**
 * A product in the orders filter: its id, or "n:" + the name saved on the order line when the line lost its product
 * (deleted from the catalogue), so old orders can still be found.
 */
export const productKey = (productId: string | null, lineName: string) => (productId ?? `n:${lineName}`);
const MAX_PRODUCTS = 20;

/** Order lines of any of these products (productKey). */
export function productLinesWhere(keys: string[]): Prisma.OrderItemWhereInput {
  const ids = keys.filter((k) => !k.startsWith("n:"));
  const names = keys.filter((k) => k.startsWith("n:")).map((k) => k.slice(2));
  return {
    OR: [
      ...(ids.length ? [{ variant: { productId: { in: ids } } }] : []),
      ...(names.length ? [{ variantId: null, nameAr: { in: names } }] : []),
    ],
  };
}

export function parseOrderFilters(raw: Raw): OrderFilters {
  const status = one(raw.status) as OrderStatus | undefined;
  return {
    status: status && ORDER_STATUSES.includes(status) ? status : undefined,
    q: one(raw.q)?.slice(0, 80),
    // A city's id: anything longer than an id is ignored.
    city: one(raw.city)?.slice(0, 40),
    // ?product=…&product=…: several may be picked.
    products: [...new Set([raw.product ?? []].flat().map((p) => p.trim().slice(0, 160)).filter(Boolean))].slice(0, MAX_PRODUCTS),
    risky: raw.risky === "1",
    reviewAsk: raw.review === "ask",
    msg: MESSAGE_FILTERS.find((m) => m === one(raw.msg)),
    from: isoDate(one(raw.from)),
    to: isoDate(one(raw.to)),
    page: Math.max(1, Number(one(raw.page)) || 1),
    view: one(raw.view) === "board" ? "board" : undefined,
  };
}

/** The database side of awaitsReviewAsk (lib/reviews/ask.ts): the bell's count and the orders filter use it. */
export const awaitingReviewAskWhere = (now: Date): Prisma.OrderWhereInput => ({
  status: "DELIVERED",
  reviewAskedAt: null,
  deliveredAt: { gte: reviewAskSince(now) },
  items: { none: { review: { isNot: null } } },
});

/** Same filters for the orders table and the CSV export. */
export function orderWhere(f: OrderFilters, now = new Date()): Prisma.OrderWhereInput {
  const phone = f.q ? normalizeMoroccanPhone(f.q) : null;
  return {
    ...(f.status ? { status: f.status } : {}),
    ...(f.city ? { cityId: f.city } : {}),
    // In AND: "awaiting a review request" sets its own condition on the lines.
    ...(f.products?.length ? { AND: [{ items: { some: productLinesWhere(f.products) } }] } : {}),
    ...(f.risky ? { riskScore: { gte: 30 } } : {}),
    ...(f.reviewAsk ? awaitingReviewAskWhere(now) : {}),
    // After the status: "cancelled, no message" narrows to cancelled orders whatever status was picked.
    ...(f.msg ? MESSAGE_WHERE[f.msg] : {}),
    ...(f.from || f.to
      ? {
          createdAt: {
            ...(f.from ? { gte: moroccanDate(f.from) } : {}),
            ...(f.to ? { lte: moroccanDate(`${f.to}T23:59:59`) } : {}),
          },
        }
      : {}),
    ...(f.q
      ? {
          OR: [
            { number: { contains: f.q.toUpperCase() } },
            { trackingNumber: { contains: f.q, mode: "insensitive" } },
            { customerName: { contains: f.q, mode: "insensitive" } },
            // A product's name (as saved on the order, Arabic or English) or its SKU.
            {
              items: {
                some: {
                  OR: [
                    { nameAr: { contains: f.q, mode: "insensitive" } },
                    { nameEn: { contains: f.q, mode: "insensitive" } },
                    { sku: { contains: f.q, mode: "insensitive" } },
                  ],
                },
              },
            },
            ...(phone ? [{ phone }] : []),
          ],
        }
      : {}),
  };
}

/** "منذ 6 ساعات" on a board card: minutes, hours, days, then the date after a week. */
export function ageLabel(d: Date, now: Date, locale: string, timeZone: string) {
  const ago = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  const minutes = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (minutes < 60) return ago.format(-Math.max(1, minutes), "minute");
  if (minutes < 24 * 60) return ago.format(-Math.round(minutes / 60), "hour");
  if (minutes < 7 * 24 * 60) return ago.format(-Math.round(minutes / 1440), "day");
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).format(d);
}

export function filterQuery(f: Partial<OrderFilters>) {
  const s = new URLSearchParams();
  if (f.status) s.set("status", f.status);
  if (f.q) s.set("q", f.q);
  if (f.city) s.set("city", f.city);
  for (const p of f.products ?? []) s.append("product", p);
  if (f.risky) s.set("risky", "1");
  if (f.reviewAsk) s.set("review", "ask");
  if (f.msg) s.set("msg", f.msg);
  if (f.from) s.set("from", f.from);
  if (f.to) s.set("to", f.to);
  if (f.page && f.page > 1) s.set("page", String(f.page));
  if (f.view) s.set("view", f.view);
  const qs = s.toString();
  return qs ? `?${qs}` : "";
}
