import "server-only";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { crmConfig, isReceived, orderPayload, retryDelayMs, sendable, statusPayload, type CrmConfig, type CrmOrderInput, type ShopStatus } from "./crm";
import { db } from "./db";

// The agency's CRM outbox: each message is written to CrmOutbox, then sent after the response. A failed send stays
// queued and goes again later (the next send, or /api/cron/crm). Nothing here may block or fail an order: every
// error is caught and logged, and with the env vars unset nothing is queued at all.

const TIMEOUT_MS = 8000;
// While one run is sending a message, others leave it alone this long.
const HOLD_MS = 2 * 60_000;

async function enqueue(orderId: string, kind: "order" | "status", payload: Prisma.InputJsonValue) {
  if (!crmConfig()) return;
  try {
    await db.crmOutbox.create({ data: { orderId, kind, payload } });
  } catch (e) {
    console.error("[crm] could not queue", kind, orderId, e);
    return;
  }
  try {
    after(() => flushCrmOutbox());
  } catch {
    // Outside a request (a script): the cron sends it.
  }
}

/** A new order, from the site or typed in by hand. Call after the order is saved. */
export const queueCrmOrder = (orderId: string, order: CrmOrderInput) => enqueue(orderId, "order", orderPayload(order));

/** An order moved to another status. Call after the change is saved. */
export const queueCrmStatus = (orderId: string, number: string, status: ShopStatus) => enqueue(orderId, "status", statusPayload(number, status));

async function post(config: CrmConfig, payload: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Webhook-Secret": config.secret },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (isReceived(res.status)) return { ok: true };
    const text = await res.text().catch(() => "");
    return { ok: false, error: `HTTP ${res.status} ${text}`.trim() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

/** Sends what is due, oldest first, each order's messages in order. Returns how many went and failed. */
export async function flushCrmOutbox(limit = 50) {
  const config = crmConfig();
  if (!config) return { sent: 0, failed: 0, skipped: "not configured" as const };
  let sent = 0;
  let failed = 0;
  try {
    const now = new Date();
    const rows = await db.crmOutbox.findMany({ where: { sentAt: null }, orderBy: { createdAt: "asc" }, take: 500, select: { id: true, orderId: true, nextAt: true, attempts: true, payload: true } });
    const stopped = new Set<string>();
    for (const row of sendable(rows, now).slice(0, limit)) {
      if (stopped.has(row.orderId)) continue;
      // Claim it: another run that read the same row finds nextAt moved and leaves it.
      const claim = await db.crmOutbox.updateMany({ where: { id: row.id, sentAt: null, nextAt: row.nextAt }, data: { nextAt: new Date(Date.now() + HOLD_MS) } });
      if (!claim.count) {
        stopped.add(row.orderId);
        continue;
      }
      const r = await post(config, row.payload);
      if (r.ok) {
        sent++;
        await db.crmOutbox.update({ where: { id: row.id }, data: { sentAt: new Date(), attempts: row.attempts + 1, lastError: null } });
      } else {
        failed++;
        stopped.add(row.orderId);
        const attempts = row.attempts + 1;
        await db.crmOutbox.update({ where: { id: row.id }, data: { attempts, nextAt: new Date(Date.now() + retryDelayMs(attempts)), lastError: r.error.slice(0, 300) } });
      }
    }
  } catch (e) {
    console.error("[crm] flush failed", e);
  }
  return { sent, failed };
}
