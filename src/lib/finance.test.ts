import assert from "node:assert/strict";
import { test } from "node:test";
import { changePct, computeCapital, computeProfit, entryValues, expectedFromCarrier, goodsOnTheRoad, marginTone, maxExtraDiscount, orderMargin, orderProfit, profitTrend, trendBuckets, type ProfitInput } from "./finance";

test("a mistaken entry is cancelled from the capital at its own price, the latest entry first", () => {
  const at = (d: number) => new Date(Date.UTC(2026, 10, d));
  // Fake opening stock of 10 at 290, 7 removed as a mistake: only 3 stay invested.
  assert.deepEqual(
    entryValues([
      { variantId: "a", reason: "OPENING", delta: 10, unitCost: 290, at: at(1) },
      { variantId: "a", reason: "CORRECTION", delta: -7, unitCost: 290, at: at(19) },
    ]),
    { opening: 870, purchases: 0 },
  );
  // A purchase typed by mistake after the opening: the purchase goes first, the opening stays.
  assert.deepEqual(
    entryValues([
      { variantId: "b", reason: "OPENING", delta: 5, unitCost: 100, at: at(1) },
      { variantId: "b", reason: "STOCK_IN", delta: 4, unitCost: 120, at: at(5) },
      { variantId: "b", reason: "CORRECTION", delta: -6, unitCost: 120, at: at(6) },
    ]),
    { opening: 300, purchases: 0 },
  );
  // An undone correction puts back exactly what it removed; other colours are untouched.
  assert.deepEqual(
    entryValues([
      { variantId: "c", reason: "STOCK_IN", delta: 3, unitCost: 50, at: at(1) },
      { variantId: "c", reason: "CORRECTION", delta: -3, unitCost: 50, at: at(2) },
      { variantId: "c", reason: "CORRECTION", delta: 3, unitCost: 50, at: at(3) },
      { variantId: "d", reason: "OPENING", delta: 2, unitCost: 10, at: at(1) },
    ]),
    { opening: 20, purchases: 150 },
  );
});

test("goods coming back are shown apart but counted once in the goods on the road", () => {
  const road = goodsOnTheRoad([
    { unitCost: 100, quantity: 2, status: "SHIPPING" },
    { unitCost: 50, quantity: 1, status: "CONFIRMED" },
    { unitCost: 30, quantity: 3, status: "RETURNING" },
    { unitCost: null, quantity: 4, status: "RETURNING" },
  ]);
  assert.deepEqual(road, { total: 340, returning: 90 });
});

const base: ProfitInput = { delivered: [], returned: [], expenses: [], stockAdjustmentValue: 0 };
// An order under the free-delivery threshold (customer paid 30) and one above it (shop pays the city's 30).
const paid = { carrierFee: null, shippingFee: 30, cityFee: 30 };
const free = { carrierFee: null, shippingFee: 0, cityFee: 30 };

test("no activity gives zeros and no rates", () => {
  const p = computeProfit(base);
  assert.equal(p.netProfit, 0);
  assert.equal(p.margin, null);
  assert.equal(p.perOrder, null);
});

test("net profit = revenue − goods − delivery − returns − expenses − stock lost", () => {
  const p = computeProfit({
    ...base,
    delivered: [
      { ...paid, total: 300, carrierFee: 25, items: [{ unitCost: 100, quantity: 2 }] },
      { ...free, total: 150, items: [{ unitCost: 50, quantity: 1 }] },
    ],
    returned: [{ ...paid, total: 200, carrierFee: 20, items: [{ unitCost: 90, quantity: 1 }] }],
    expenses: [
      { scope: "BUSINESS", category: "ADS", amount: 40 },
      { scope: "PERSONAL", category: "LIVING", amount: 500 },
    ],
    stockAdjustmentValue: -10,
  });
  assert.equal(p.revenue, 450);
  assert.equal(p.cogs, 250);
  assert.equal(p.deliveryCost, 55); // 25 typed on the order + 30 city price
  assert.equal(p.grossProfit, 145);
  assert.equal(p.returnsCost, 20);
  assert.equal(p.businessExpenses, 40);
  assert.equal(p.stockLoss, 10);
  assert.equal(p.netProfit, 75);
  assert.equal(p.margin, 17);
  assert.equal(p.perOrder, 38); // 75 over the 2 delivered orders; the returned one is not counted in
  assert.equal(p.costPerDelivered, 20);
});

test("personal spending never changes the shop's profit, only what is left after it", () => {
  const p = computeProfit({ ...base, expenses: [{ scope: "PERSONAL", category: "LOSS", amount: 1000 }] });
  assert.equal(p.netProfit, 0);
  assert.equal(p.personalExpenses, 1000);
  assert.equal(p.afterPersonal, -1000);
});

test("a returned order's goods are not a cost: they went back to stock", () => {
  const p = computeProfit({ ...base, returned: [{ ...paid, total: 500, carrierFee: 35, items: [{ unitCost: 400, quantity: 1 }] }] });
  assert.equal(p.cogs, 0);
  assert.equal(p.netProfit, -35);
});

test("a refused parcel costs nothing unless a fee was typed on it", () => {
  const p = computeProfit({ ...base, returned: [{ ...free, total: 600, items: [] }, { ...paid, total: 200, items: [] }] });
  assert.equal(p.returnsCost, 0);
  assert.equal(p.netProfit, 0);
});

test("the carrier takes the city price: paid by the customer under the threshold, by the shop above it", () => {
  // Under 500: 200 goods + 30 delivery collected, the carrier keeps 30, the shop gets its 200.
  assert.equal(expectedFromCarrier({ ...paid, total: 230 }), 200);
  // Above 500: 600 collected, the carrier keeps the city's 30, the shop gets 570.
  assert.equal(expectedFromCarrier({ ...free, total: 600 }), 570);
  // A fee typed on the order wins.
  assert.equal(expectedFromCarrier({ ...free, total: 600, carrierFee: 25 }), 575);
  // Paid before shipping: nothing collected, the carrier still takes its fee.
  assert.equal(expectedFromCarrier({ ...free, total: 600, prepaid: true }), -30);
});

test("money paid before shipping is cash in hand", () => {
  const zero = { injections: 0, withdrawals: 0, openingStockValue: 0, purchases: 0, codReceived: 0, businessExpenses: 0, personalExpenses: 0, inventoryValue: 0, goodsInTransit: 0, owedByCarrier: 0 };
  assert.equal(computeCapital({ ...zero, prepaidReceived: 900 }).cash, 900);
});

test("unknown costs are reported, never silently treated as free", () => {
  const p = computeProfit({
    ...base,
    delivered: [{ total: 100, carrierFee: null, shippingFee: 0, cityFee: 0, items: [{ unitCost: null, quantity: 3 }] }],
  });
  assert.deepEqual(p.gaps, { unitsWithoutCost: 3, deliveredWithoutFee: 1 });
});

test("a carrier fee of zero on the order (handed over by the owner) wins and is not a gap", () => {
  const p = computeProfit({ ...base, delivered: [{ ...free, total: 100, carrierFee: 0, items: [] }] });
  assert.equal(p.deliveryCost, 0);
  assert.equal(p.gaps.deliveredWithoutFee, 0);
});

test("chart slots: days, then weeks, then months, oldest first", () => {
  const now = new Date("2026-11-08T15:00:00Z");
  const week = trendBuckets(7, now);
  assert.equal(week.count, 7);
  assert.equal(week.labelOf(6), "08/11");
  assert.equal(week.labelOf(0), "02/11");
  assert.equal(week.indexOf(new Date("2026-11-08T00:10:00Z")), 6);
  assert.equal(week.indexOf(new Date("2026-11-01T23:00:00Z")), -1);

  const quarter = trendBuckets(90, now);
  assert.equal(quarter.count, 13);
  assert.equal(quarter.indexOf(new Date("2026-11-02T10:00:00Z")), 12);
  assert.equal(quarter.indexOf(new Date("2026-11-01T10:00:00Z")), 11);
  assert.equal(quarter.labelOf(12), "02/11");

  const year = trendBuckets(365, now);
  assert.equal(year.count, 13);
  assert.equal(year.labelOf(12), "11/26");
  assert.equal(year.labelOf(0), "11/25");
  assert.equal(year.indexOf(new Date("2026-10-31T10:00:00Z")), 11);
});

test("the slots add up to the whole period", () => {
  const now = new Date("2026-11-08T15:00:00Z");
  const delivered = [
    { ...free, total: 600, at: new Date("2026-11-08T09:00:00Z"), items: [{ unitCost: 400, quantity: 1 }] },
    { ...paid, total: 230, at: new Date("2026-11-06T09:00:00Z"), items: [{ unitCost: 100, quantity: 1 }] },
  ];
  const expenses = [{ scope: "BUSINESS" as const, category: "ADS", amount: 50, at: new Date("2026-11-06T12:00:00Z") }];
  const t = profitTrend(trendBuckets(7, now), { delivered, returned: [], expenses, adjustments: [] });
  assert.deepEqual(t.map((s) => s.revenue), [0, 0, 0, 0, 230, 0, 600]);
  assert.deepEqual(t.map((s) => s.net), [0, 0, 0, 0, 50, 0, 170]);
  assert.equal(t.reduce((s, x) => s + x.net, 0), computeProfit({ ...base, delivered, expenses }).netProfit);
});

test("change from the previous period", () => {
  assert.equal(changePct(1180, 1000), 18);
  assert.equal(changePct(500, 1000), -50);
  assert.equal(changePct(100, 0), null);
});

test("hand corrections that add stock are not a profit", () => {
  assert.equal(computeProfit({ ...base, stockAdjustmentValue: 300 }).netProfit, 0);
});

test("expenses are grouped by scope and category", () => {
  const p = computeProfit({
    ...base,
    expenses: [
      { scope: "BUSINESS", category: "ADS", amount: 10 },
      { scope: "BUSINESS", category: "ADS", amount: 5 },
      { scope: "PERSONAL", category: "OTHER", amount: 7 },
      { scope: "BUSINESS", category: "OTHER", amount: 3 },
    ],
  });
  assert.deepEqual(p.expensesByCategory, [
    { scope: "BUSINESS", category: "ADS", amount: 15 },
    { scope: "PERSONAL", category: "OTHER", amount: 7 },
    { scope: "BUSINESS", category: "OTHER", amount: 3 },
  ]);
});

test("capital: cash, position and the result of the whole business", () => {
  const c = computeCapital({
    injections: 10000,
    withdrawals: 1000,
    openingStockValue: 2000,
    purchases: 4000,
    codReceived: 3000,
    businessExpenses: 500,
    personalExpenses: 700,
    inventoryValue: 5000,
    goodsInTransit: 300,
    owedByCarrier: 200,
  });
  assert.equal(c.cash, 6800);
  assert.equal(c.position, 12300);
  assert.equal(c.invested, 11000);
  assert.equal(c.result, 1300);
  assert.equal(c.resultPct, 12);
});

test("capital with nothing invested has no percentage", () => {
  const zero = { injections: 0, withdrawals: 0, openingStockValue: 0, purchases: 0, codReceived: 0, businessExpenses: 0, personalExpenses: 0, inventoryValue: 0, goodsInTransit: 0, owedByCarrier: 0 };
  assert.equal(computeCapital(zero).resultPct, null);
});

test("one order's profit: total minus goods and the carrier, unknown without a purchase price", () => {
  const o = { total: 450, carrierFee: null, shippingFee: 20, cityFee: 20, items: [{ unitCost: 240, quantity: 1 }, { unitCost: 35, quantity: 2 }] };
  assert.deepEqual(orderProfit(o), { cost: 310, net: 120 });
  // Free delivery: the shop pays the city's price.
  assert.equal(orderProfit({ ...o, shippingFee: 0 }).net, 120);
  // Sold at the shop: no carrier.
  assert.equal(orderProfit({ ...o, shippingFee: 0, carrierFee: 0 }).net, 140);
  assert.deepEqual(orderProfit({ ...o, items: [{ unitCost: null, quantity: 1 }] }), { cost: null, net: null });
});

test("the owner's example: the customer pays the delivery, which only passes through to the carrier", () => {
  // Subtotal 190, no discount, delivery 30 paid by the customer: 220 collected, goods 130, the carrier keeps 30.
  const m = orderMargin({ total: 220, shippingFee: 30, carrierFee: null, cityFee: 30, items: [{ unitCost: 130, quantity: 1 }] });
  assert.equal(m.delivery, 30);
  assert.equal(m.net, 60);
  assert.equal(m.paidForGoods, 190);
  assert.equal(m.pct, 31.6);
  assert.equal(m.tone, "good");
});

test("from the free-delivery threshold the shop pays the carrier", () => {
  const m = orderMargin({ total: 500, shippingFee: 0, carrierFee: null, cityFee: 30, items: [{ unitCost: 330, quantity: 1 }] });
  assert.equal(m.delivery, 30);
  assert.equal(m.net, 140);
  assert.equal(m.pct, 28);
  assert.equal(m.tone, "good");
});

test("margin colours, a shop sale and a missing purchase price", () => {
  // The owner's four cases, and each band's edge.
  assert.equal(marginTone(36), "strong");
  assert.equal(marginTone(29.2), "good");
  assert.equal(marginTone(24), "warn");
  assert.equal(marginTone(15), "bad");
  assert.equal(marginTone(35), "strong");
  assert.equal(marginTone(34.9), "good");
  assert.equal(marginTone(28), "good");
  assert.equal(marginTone(27.9), "warn");
  assert.equal(marginTone(20), "warn");
  assert.equal(marginTone(19.9), "bad");
  const shop = orderMargin({ total: 300, shippingFee: 0, carrierFee: 0, cityFee: 30, items: [{ unitCost: 200, quantity: 1 }], inShop: true });
  assert.equal(shop.net, 100);
  assert.equal(orderMargin({ total: 300, shippingFee: 0, carrierFee: null, cityFee: 30, items: [{ unitCost: null, quantity: 1 }] }).pct, null);
});

test("the largest extra discount that keeps 30%, counting delivery coming back under the threshold", () => {
  const base = { carrierFee: null, cityFee: 30, shippingFor: (d: number) => (1000 - d >= 500 ? 0 : 30) };
  // Goods 500 on a 1000 sale, the shop paying 30: 470 - d >= 0.3 (1000 - d) → d <= 242.8; at 243 the margin shows 30.0%.
  const extra = maxExtraDiscount({ ...base, subtotal: 1000, discount: 0, items: [{ unitCost: 500, quantity: 1 }] });
  assert.equal(extra, 243);
  assert.ok(orderMargin({ total: 1000 - 243, shippingFee: 0, carrierFee: null, cityFee: 30, items: [{ unitCost: 500, quantity: 1 }] }).pct! >= 30);
  // 70 on 330 = 21%: already under 30%, no room.
  assert.equal(maxExtraDiscount({ ...base, subtotal: 330, discount: 0, shippingFor: () => 30, items: [{ unitCost: 260, quantity: 1 }] }), null);
});