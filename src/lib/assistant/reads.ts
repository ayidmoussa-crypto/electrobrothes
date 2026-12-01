import "server-only";
import { db } from "@/lib/db";
import { loadCapital, loadProfit } from "@/lib/finance-data";
import { TIME_ZONE } from "@/lib/time";
import { loadVisitors } from "@/lib/visitors-data";
import { VISIT_RETENTION_DAYS } from "@/lib/visitors";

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

// ── Everything else the admin pages show, read only ─────────────────────────────────────────────────────────────

const since = (days: number) => new Date(Date.now() - clampDays(days) * DAY);

/** Visitors, the path to an order, abandoned carts, sources, devices, searches: the visitors page, as data. */
export async function visitorsReport(days: number) {
  const v = await loadVisitors({ from: since(Math.min(days, VISIT_RETENTION_DAYS)), until: new Date() });
  const name = (p: { nameAr: string } | null) => p?.nameAr ?? "(منتج محذوف)";
  return {
    note: `Visits are kept ${VISIT_RETENTION_DAYS} days. A session is one visit; an abandoned cart is a visitor who added to cart and placed no order in the period.`,
    tracking_since: v.trackingSince ? when.format(v.trackingSince) : null,
    visitors: v.visitors,
    new_visitors: v.newVisitors,
    sessions: v.sessions,
    page_views: v.views,
    buyers: v.buyers,
    funnel_sessions: v.funnel,
    abandoned_carts: { visitors: v.abandoned.visitors, value_mad: v.abandoned.value },
    abandoned_products: v.abandonedProducts.map((p) => ({ product: name(p.product), visitors: p.visitors, value_mad: p.value })),
    sources: v.sources,
    cities: v.cities,
    devices: v.devices,
    top_products: v.products.map((p) => ({ product: name(p.product), viewers: p.viewers, added_to_cart: p.adders, orders: p.orders })),
    searches: v.searches,
    searches_with_no_result: v.emptySearches,
    top_pages: v.pages.slice(0, 10),
    visitors_per_day: v.daily,
  };
}

/** Profit of the period against the one before, and where all the money is today: the finance page, as data. */
export async function financeReport(days: number) {
  const d = clampDays(days);
  const now = Date.now();
  const [period, before, capital] = await Promise.all([
    loadProfit(new Date(now - d * DAY), new Date(now)),
    loadProfit(new Date(now - 2 * d * DAY), new Date(now - d * DAY - 1)),
    loadCapital(),
  ]);
  return {
    note: "Amounts in MAD. A sale counts on its delivery day, a return on the day it came back. netProfit = grossProfit - returnsCost - businessExpenses - stockLoss. Personal expenses are the owner's own and stay out of netProfit.",
    period_days: d,
    profit: period,
    previous_period: before,
    capital,
  };
}

/** Reviews and after-sale support: ratings, what customers complain about, what waits for the owner. */
export async function feedbackReport(days: number) {
  const from = since(days);
  const [ratings, low, waiting, tickets, categories, escalated] = await Promise.all([
    db.review.groupBy({ by: ["rating"], where: { createdAt: { gte: from }, rejectedAt: null }, _count: true }),
    db.review.findMany({
      where: { createdAt: { gte: from }, rating: { lte: 3 }, rejectedAt: null },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { rating: true, comment: true, city: true, createdAt: true, product: { select: { nameAr: true } } },
    }),
    db.review.count({ where: { isApproved: false, rejectedAt: null } }),
    db.supportTicket.groupBy({ by: ["status"], where: { createdAt: { gte: from } }, _count: true }),
    db.supportTicket.groupBy({ by: ["category", "productName"], where: { createdAt: { gte: from } }, _count: true, orderBy: { _count: { id: "desc" } }, take: 10 }),
    db.supportTicket.findMany({ where: { status: "ESCALATED" }, orderBy: { updatedAt: "desc" }, take: 10, select: { productName: true, summary: true, verdict: true, updatedAt: true } }),
  ]);
  const count = ratings.reduce((s, r) => s + r._count, 0);
  return {
    reviews: {
      count,
      average: count ? Math.round((ratings.reduce((s, r) => s + r.rating * r._count, 0) / count) * 10) / 10 : null,
      by_stars: Object.fromEntries(ratings.map((r) => [r.rating, r._count])),
      waiting_approval: waiting,
      low_ratings: low.map((r) => ({ product: r.product.nameAr, rating: r.rating, comment: r.comment.slice(0, 300), city: r.city, date: when.format(r.createdAt) })),
    },
    support: {
      by_status: Object.fromEntries(tickets.map((t) => [t.status, t._count])),
      top_problems: categories.map((c) => ({ category: c.category, product: c.productName, cases: c._count })),
      waiting_for_owner: escalated.map((t) => ({ product: t.productName, summary: t.summary, verdict: t.verdict, updated: when.format(t.updatedAt) })),
    },
  };
}

/** Offers, offer pages, giveaways and the mailing list: what marketing runs and how it does. */
export async function marketingReport(days: number) {
  const from = since(days);
  const [offers, events, landings, giveaways, subscribers, newSubscribers, blacklisted] = await Promise.all([
    db.offer.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, isPublished: true, startsAt: true, endsAt: true, product: { select: { nameAr: true } } } }),
    db.campaignEvent.groupBy({ by: ["offerId", "type"], where: { createdAt: { gte: from } }, _count: true }),
    db.landingPage.findMany({ select: { publishedAt: true, published: true, template: true, product: { select: { nameAr: true, slug: true } } } }),
    db.giveaway.findMany({ orderBy: { drawAt: "desc" }, take: 5, select: { titleAr: true, prizeAr: true, prizeValue: true, drawAt: true, drawnAt: true, isPublished: true, _count: { select: { entries: true } } } }),
    db.emailSubscriber.count(),
    db.emailSubscriber.count({ where: { createdAt: { gte: from } } }),
    db.blacklist.count(),
  ]);
  const clicks = (offerId: string | null, type: string) => events.find((e) => e.offerId === offerId && e.type === type)?._count ?? 0;
  return {
    offers: offers.map((o) => ({
      name: o.name,
      product: o.product.nameAr,
      published: o.isPublished,
      starts: o.startsAt ? when.format(o.startsAt) : null,
      ends: o.endsAt ? when.format(o.endsAt) : null,
      clicks: clicks(o.id, "hero_cta_click"),
      whatsapp_clicks: clicks(o.id, "whatsapp_click"),
      order_forms_sent: clicks(o.id, "order_form_submit"),
    })),
    offer_pages: landings.map((l) => ({ product: l.product.nameAr, live: !!l.published, published: l.publishedAt ? when.format(l.publishedAt) : null, template: l.template })),
    giveaways: giveaways.map((g) => ({ title: g.titleAr, prize: g.prizeAr, prize_value_mad: g.prizeValue, draw: when.format(g.drawAt), drawn: !!g.drawnAt, published: g.isPublished, entries: g._count.entries })),
    email_subscribers: { total: subscribers, new_in_period: newSubscribers },
    blacklisted_phones: blacklisted,
  };
}