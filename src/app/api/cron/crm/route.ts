import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { flushCrmOutbox } from "@/lib/crm-outbox";

// Sends again the CRM messages that failed (lib/crm-outbox.ts). Called by Vercel Cron with
// Authorization: Bearer <CRON_SECRET>; every new order's send also retries what is due.
const digest = (s: string) => createHash("sha256").update(s).digest();

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await flushCrmOutbox(200), { headers: { "Cache-Control": "no-store" } });
}
