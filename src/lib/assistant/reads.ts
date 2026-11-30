import "server-only";
import { db } from "@/lib/db";
import { TIME_ZONE } from "@/lib/time";

// What the assistant can look at beyond the catalog: orders, sales and the shop's daily health. Read only.

const DAY = 86_400_000;
const when = new Intl.DateTimeFormat("fr-MA", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
const clampDays = (days: number) => Math.min(Math.max(Math.trunc(days) || 1, 1), 365);
const LIVE: ("NEW" | "CONFIRMED" | "SHIPPING" | "DELIVERED")[] = ["NEW", "CONFIRMED", "SHIPPING", "DELIVERED"];

/** Orders by number, phone, customer name or city, and/or status, newest first. */
export async function findOrders(input: { query: string | null; status: string | null; days: number }) {
  const q = input.query?.trim() ?? "";
  const digits = q.replace(/\D/g, "");
  const contains = { contains: q, mode: "insensitive" as const };
  const rows = await db.order.findMany({
    where: {
      createdAt: { gte: new Date(Date.now() - clampDays(input.days) * DAY) },
      ...(input.status ? { status: input.status as never } : {}),
      ...(q
        ? {
            OR: [
              { number: contains },
              ...(digits.length >= 6 ? [{ phone: { contains: digits.slice(-9) } }] : []),
              { customerName: contains },
              { cityName: contains },
              { items: { some: { OR: [{ nameAr: contains }, { nameEn: contains }] } } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      number: true,
      status: true,
      createdAt: true,
      customerName: true,
      phone: true,
      cityName: true,
      total: true,
      couponCode: true,
      carrier: true,
      trackingNumber: true,
      carrierStatus: true,
      source: true,
      channel: true,
      notes: true,
      riskScore: true,
      items: { select: { nameAr: true, variantLabel: true, quantity: true, unitPrice: true } },
    },
  });
  return {
    orders: rows.map((o) => ({
      order_id: o.id,
      number: o.number,
      status: o.status,
      created: when.format(o.createdAt),
      customer: o.customerName,
      phone: o.phone,
      city: o.cityName,
      total_mad: o.total,
      coupon: o.couponCode,
      items: o.items.map((i) => `${i.quantity} × ${i.nameAr}${i.variantLabel ? ` (${i.variantLabel})` : ""} · ${i.unitPrice} DH`),
      carrier: o.carrier,
      tracking: o.trackingNumber,
      carrier_status: o.carrierStatus,
      source: o.source,
      came_from: o.channel,
      note: o.notes,
      risk_score: o.riskScore,
    })),
  };
}

/** Sales over a period: orders by status, revenue, best sellers, cities and where buyers came from. */
export async function salesReport(days: number) {
  const period = clampDays(days);
  const since = new Date(Date.now() - period * DAY);
  const where = { createdAt: { gte: since } };
  const [byStatus, live, products, cities, channels, perDay] = await Promise.all([
    db.order.groupBy({ by: ["status"], where, _count: true, _sum: { total: true } }),
    db.order.aggregate({ where: { ...where, status: { in: LIVE } }, _count: true, _sum: { total: true, discount: true, shippingFee: true } }),
    db.orderItem.groupBy({
      by: ["nameAr"],
      where: { order: { ...where, status: { in: LIVE } } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 15,
    }),
    db.order.groupBy({ by: ["cityName"], where: { ...where, status: { in: LIVE } }, _count: true, orderBy: { _count: { cityName: "desc" } }, take: 10 }),
    db.order.groupBy({ by: ["channel"], where, _count: true }),
    db.$queryRaw<{ day: string; orders: bigint }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD') AS day, count(*) AS orders
      FROM "Order" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
  ]);
  const delivered = byStatus.find((s) => s.status === "DELIVERED");
  return {
    period_days: period,
    note: "Live orders = new, confirmed, shipping or delivered (cancelled and returned left out). Money is in dirhams.",
    orders_by_status: byStatus.map((s) => ({ status: s.status, orders: s._count, total_mad: s._sum.total ?? 0 })),
    live_orders: live._count,
    live_revenue_mad: live._sum.total ?? 0,
    delivered_revenue_mad: delivered?._sum.total ?? 0,
    discounts_given_mad: live._sum.discount ?? 0,
    best_sellers: products.map((p) => ({ product: p.nameAr, units: p._sum.quantity ?? 0 })),
    top_cities: cities.map((c) => ({ city: c.cityName, orders: c._count })),
    orders_by_source: channels.map((c) => ({ came_from: c.channel ?? "unknown", orders: c._count })),
    orders_per_day: perDay.map((d) => ({ day: d.day, orders: Number(d.orders) })),
  };
}

/** The shop's to-do list right now: what waits for the owner, and what is wrong in the catalog. */
export async function storeHealth() {
  const now = Date.now();
  const [newOrders, oldNew, staleShipping, returning, products, lowStock, reviews, support, coupons] = await Promise.all([
    db.order.count({ where: { status: "NEW" } }),
    db.order.count({ where: { status: "NEW", createdAt: { lt: new Date(now - DAY) } } }),
    db.order.count({ where: { status: "SHIPPING", updatedAt: { lt: new Date(now - 5 * DAY) } } }),
    db.order.count({ where: { status: "RETURNING" } }),
    db.product.findMany({
      select: {
        nameAr: true,
        isActive: true,
        costPrice: true,
        warrantyMonths: true,
        _count: { select: { images: true } },
        variants: { select: { price: true, stock: true, costPrice: true } },
      },
    }),
    db.variant.findMany({
      where: { product: { isActive: true }, stock: { gt: 0 } },
      select: { stock: true, lowStockAt: true, colorAr: true, product: { select: { nameAr: true } } },
    }),
    db.review.count({ where: { isApproved: false, rejectedAt: null } }),
    db.supportTicket.count({ where: { status: "ESCALATED" } }),
    db.coupon.findMany({ where: { isActive: true }, select: { code: true, expiresAt: true, maxUses: true, usedCount: true } }),
  ]);
  const active = products.filter((p) => p.isActive);
  const names = (list: typeof products) => list.slice(0, 15).map((p) => p.nameAr);
  return {
    orders_waiting_confirmation: newOrders,
    new_orders_older_than_24h: oldNew,
    shipping_without_news_5_days: staleShipping,
    parcels_coming_back: returning,
    visible_but_sold_out: names(active.filter((p) => p.variants.every((v) => v.stock <= 0))),
    low_stock: lowStock
      .filter((v) => v.stock <= v.lowStockAt)
      .slice(0, 20)
      .map((v) => `${v.product.nameAr}${v.colorAr ? ` · ${v.colorAr}` : ""}: ${v.stock}`),
    visible_without_photo: names(active.filter((p) => !p._count.images)),
    visible_without_purchase_price: names(active.filter((p) => p.costPrice === null && p.variants.some((v) => v.costPrice === null))),
    hidden_products: names(products.filter((p) => !p.isActive)),
    hidden_count: products.length - active.length,
    reviews_waiting_approval: reviews,
    support_cases_waiting_owner: support,
    active_coupons: coupons.map((c) => ({
      code: c.code,
      expires: c.expiresAt ? when.format(c.expiresAt) : null,
      expired: !!c.expiresAt && c.expiresAt.getTime() < now,
      uses: c.maxUses ? `${c.usedCount}/${c.maxUses}` : String(c.usedCount),
    })),
  };
}

export async function listCoupons() {
  const rows = await db.coupon.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  return {
    coupons: rows.map((c) => ({
      code: c.code,
      type: c.type,
      value: c.value,
      min_subtotal_mad: c.minSubtotal,
      max_uses: c.maxUses,
      used: c.usedCount,
      starts: c.startsAt ? when.format(c.startsAt) : null,
      expires: c.expiresAt ? when.format(c.expiresAt) : null,
      active: c.isActive,
    })),
  };
}
