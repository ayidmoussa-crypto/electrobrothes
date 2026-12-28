// The agency's CRM: what the shop tells it about each order. Pure, so every rule is tested;
// lib/crm-outbox.ts stores the messages and sends them, from the server only.

export type CrmConfig = { url: string; secret: string };

/** Both env vars, and an https address, or nothing is sent (and nothing is queued). */
export function crmConfig(env: Record<string, string | undefined> = process.env): CrmConfig | null {
  const url = env.CRM_WEBHOOK_URL?.trim();
  const secret = env.CRM_WEBHOOK_SECRET?.trim();
  if (!url || !secret || !/^https:\/\//.test(url)) return null;
  return { url, secret };
}

/** The shop's statuses as the CRM receives them (docs/crm-statuses.md explains each one). */
export const CRM_STATUS = {
  NEW: "new",
  CONFIRMED: "confirmed",
  SHIPPING: "shipping",
  DELIVERED: "delivered",
  RETURNING: "returning",
  RETURNED: "returned",
  CANCELLED: "cancelled",
} as const;

export type ShopStatus = keyof typeof CRM_STATUS;
export const crmStatus = (s: ShopStatus) => CRM_STATUS[s];

/** +212612345678 → 0612345678. Anything else is passed as it is. */
export function localPhone(phone: string) {
  const m = /^\+212([5-7]\d{8})$/.exec(phone);
  return m ? `0${m[1]}` : phone;
}

export type CrmOrderInput = {
  number: string;
  status: ShopStatus;
  customerName: string;
  phone: string;
  cityName: string;
  address: string;
  // MAD, before the order's discount; the discount is everything taken off the goods (pack + coupon or by hand).
  subtotal: number;
  discount: number;
  channel: string | null;
  channelDetail: string | null;
  items: { sku: string; name: string; quantity: number; unitPrice: number }[];
};

export type CrmOrderPayload = {
  order_id: string;
  status: string;
  customer_name: string;
  phone: string;
  city: string;
  address: string;
  items: { sku: string; name: string; quantity: number; unit_price: number }[];
  utm_source: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
};

export type CrmStatusPayload = { order_id: string; status: string };

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * A new order. The discount is on the whole order, so each line's price takes its share of it (the same split as
 * the dashboard's revenue). The shop keeps where the buyer came from as a channel and its campaign or site
 * (lib/attribution.ts), not the raw utm tags: the channel goes as utm_source, the detail as utm_campaign.
 */
export function orderPayload(o: CrmOrderInput): CrmOrderPayload {
  const kept = o.subtotal > 0 ? Math.max(0, o.subtotal - o.discount) / o.subtotal : 1;
  return {
    order_id: o.number,
    status: crmStatus(o.status),
    customer_name: o.customerName,
    phone: localPhone(o.phone),
    city: o.cityName,
    address: o.address,
    items: o.items.map((i) => ({ sku: i.sku, name: i.name, quantity: i.quantity, unit_price: cents(i.unitPrice * kept) })),
    utm_source: o.channel ? o.channel.toLowerCase() : null,
    utm_campaign: o.channelDetail || null,
    utm_content: null,
  };
}

export const statusPayload = (number: string, status: ShopStatus): CrmStatusPayload => ({ order_id: number, status: crmStatus(status) });

/** Wait before the next try after `attempts` failures: 1 min, 5 min, 30 min, 2 h, then 6 h. */
export function retryDelayMs(attempts: number) {
  const minutes = [1, 5, 30, 120][attempts - 1] ?? 360;
  return minutes * 60_000;
}

/** Only HTTP 200 means received; anything else (and a timeout) is sent again later. */
export const isReceived = (httpStatus: number) => httpStatus === 200;

type Row = { id: string; orderId: string; nextAt: Date };

/**
 * Which queued messages to send now, oldest first. An order's messages go in order: once one of them is not due
 * yet, the later ones of that order wait too, so the CRM never gets a status before the order itself.
 */
export function sendable<T extends Row>(rows: T[], now: Date): T[] {
  const held = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    if (held.has(r.orderId)) continue;
    if (r.nextAt > now) {
      held.add(r.orderId);
      continue;
    }
    out.push(r);
  }
  return out;
}
