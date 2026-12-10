// The figures the read-only MCP server gives the sales advisor (app/api/mcp). Pure: the rows come from lib/mcp/data.ts,
// so every rule here is tested without a database. Whole MAD. The rules are the finance page's (lib/finance.ts): a
// sale counts on its delivery day, a return on the day it came back, and a missing purchase price is reported, never
// taken as 0. Customer names, phones and addresses never reach this file.

import { deliveryFee, returnFee } from "@/lib/finance";

export type Line = { productId: string | null; name: string; variant: string | null; quantity: number; unitPrice: number; unitCost: number | null };

export type ReportOrder = {
  number: string;
  createdAt: Date;
  deliveredAt: Date | null;
  returnedAt: Date | null;
  status: string;
  source: string;
  channel: string | null;
  city: string;
  total: number;
  shippingFee: number;
  carrierFee: number | null;
  cityFee: number;
  prepaid: boolean;
  /** What confirming it cost (the agent's pay), null when no paid agent handled it. */
  confirmCost: number | null;
  lines: Line[];
};

export type Agent = { role: string; payPerConfirmed: number; payPerDelivered: number } | null;

/** An agent's pay for one order, at their current rates (staff page rule); the owner confirms for free. */
export function confirmCost(o: { handledAs: string | null; status: string }, agent: Agent): number | null {
  if (!agent || agent.role === "OWNER" || (!agent.payPerConfirmed && !agent.payPerDelivered)) return null;
  if (o.handledAs !== "CONFIRMED") return 0;
  return agent.payPerConfirmed + (o.status === "DELIVERED" ? agent.payPerDelivered : 0);
}

const fee = (o: ReportOrder) => deliveryFee({ total: o.total, carrierFee: o.carrierFee, shippingFee: o.shippingFee, cityFee: o.cityFee, prepaid: o.prepaid });
const isReturn = (s: string) => s === "RETURNED" || s === "RETURNING";
const within = (d: Date | null, from: Date, to: Date) => d !== null && d >= from && d < to;
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** The orders list: what was bought and what it cost the shop to deliver and confirm. */
export function orderRows(orders: ReportOrder[]) {
  return orders.map((o) => ({
    number: o.number,
    date: o.createdAt.toISOString().slice(0, 16).replace("T", " "),
    items: o.lines.map((l) => ({ product: l.name, variant: l.variant, quantity: l.quantity, unitPrice: l.unitPrice })),
    total: o.total,
    // What the carrier keeps: on a delivered parcel the city's price (or the fee typed in), on a refused one only a typed fee.
    deliveryCost: o.status === "DELIVERED" ? fee(o) : isReturn(o.status) ? returnFee(o) : null,
    confirmationCost: o.confirmCost,
    city: o.city,
    status: o.status,
    source: o.source,
    channel: o.channel,
    deliveredOn: day(o.deliveredAt),
    returnedOn: day(o.returnedAt),
  }));
}

/**
 * One month. Orders and cancellations by the day they were placed; deliveries, sales and their costs by the
 * delivery day; returns by the day they came back (finance page). grossProfit = sales - goods - delivery - returns.
 */
export function monthSummary(orders: ReportOrder[], from: Date, to: Date) {
  const placed = orders.filter((o) => within(o.createdAt, from, to));
  const delivered = orders.filter((o) => o.status === "DELIVERED" && within(o.deliveredAt, from, to));
  const returned = orders.filter((o) => o.status === "RETURNED" && within(o.returnedAt, from, to));
  let goodsCost = 0;
  let unitsWithoutCost = 0;
  for (const o of delivered)
    for (const l of o.lines) {
      if (l.unitCost === null) unitsWithoutCost += l.quantity;
      else goodsCost += l.unitCost * l.quantity;
    }
  const sales = delivered.reduce((s, o) => s + o.total, 0);
  const deliveryCost = delivered.reduce((s, o) => s + fee(o), 0);
  const returnsCost = returned.reduce((s, o) => s + returnFee(o), 0);
  const confirmationCost = delivered.reduce((s, o) => s + (o.confirmCost ?? 0), 0);
  const grossProfit = sales - goodsCost - deliveryCost - returnsCost;
  const share = (n: number) => (placed.length ? Math.round((n / placed.length) * 1000) / 10 : null);
  const cancelled = placed.filter((o) => o.status === "CANCELLED").length;
  return {
    orders: placed.length,
    delivered: delivered.length,
    returned: returned.length,
    cancelled,
    stillOpen: placed.filter((o) => ["NEW", "CONFIRMED", "SHIPPING"].includes(o.status)).length,
    sales,
    goodsCost,
    deliveryCost,
    returnsCost,
    grossProfit,
    confirmationCost,
    profitAfterConfirmation: grossProfit - confirmationCost,
    cancelRatePct: share(cancelled),
    returnRatePct: share(placed.filter((o) => isReturn(o.status)).length),
    unitsWithoutPurchasePrice: unitsWithoutCost,
  };
}

/**
 * Each product's result over a period, weakest margin first. An order's total (its discount and the delivery the
 * customer paid included), its delivery and its confirmation are shared between its lines by their value; a refused
 * parcel's fee goes to its products the same way. A product with a line of unknown purchase price has no profit.
 */
export function productProfit(orders: ReportOrder[], from: Date, to: Date) {
  type Row = { product: string; quantity: number; sales: number; goodsCost: number; deliveryCost: number; confirmationCost: number; returnsCost: number; returnedUnits: number; unknownCost: boolean };
  const rows = new Map<string, Row>();
  const row = (l: Line) => {
    const key = l.productId ?? `deleted:${l.name}`;
    if (!rows.has(key)) rows.set(key, { product: l.name, quantity: 0, sales: 0, goodsCost: 0, deliveryCost: 0, confirmationCost: 0, returnsCost: 0, returnedUnits: 0, unknownCost: false });
    return rows.get(key)!;
  };
  const shares = (o: ReportOrder) => {
    const value = o.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    return o.lines.map((l) => (value > 0 ? (l.unitPrice * l.quantity) / value : 1 / o.lines.length));
  };

  for (const o of orders) {
    if (o.status === "DELIVERED" && within(o.deliveredAt, from, to)) {
      const part = shares(o);
      o.lines.forEach((l, i) => {
        const r = row(l);
        r.quantity += l.quantity;
        r.sales += o.total * part[i];
        r.deliveryCost += fee(o) * part[i];
        r.confirmationCost += (o.confirmCost ?? 0) * part[i];
        if (l.unitCost === null) r.unknownCost = true;
        else r.goodsCost += l.unitCost * l.quantity;
      });
    } else if (o.status === "RETURNED" && within(o.returnedAt, from, to)) {
      const part = shares(o);
      o.lines.forEach((l, i) => {
        const r = row(l);
        r.returnedUnits += l.quantity;
        r.returnsCost += returnFee(o) * part[i];
      });
    }
  }

  const list = [...rows.values()].map((r) => {
    const net = r.unknownCost ? null : Math.round(r.sales - r.goodsCost - r.deliveryCost - r.confirmationCost - r.returnsCost);
    return {
      product: r.product,
      quantitySold: r.quantity,
      returnedUnits: r.returnedUnits,
      sales: Math.round(r.sales),
      goodsCost: r.unknownCost ? null : r.goodsCost,
      deliveryCost: Math.round(r.deliveryCost),
      confirmationCost: Math.round(r.confirmationCost),
      returnsCost: Math.round(r.returnsCost),
      netProfit: net,
      marginPct: net === null || r.sales <= 0 ? null : Math.round((net / r.sales) * 1000) / 10,
    };
  });
  // Weakest first; products whose margin cannot be known go last, flagged by marginPct null.
  return list.sort((a, b) => (a.marginPct ?? Infinity) - (b.marginPct ?? Infinity) || b.sales - a.sales);
}

/** "YYYY-MM-DD" (start of day, shop time = UTC, lib/time.ts) → Date; "to" is inclusive, so it ends the next midnight. */
export function dayRange(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  return { from: start, to: end, days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };
}
