import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmCost, dayRange, monthSummary, orderRows, productProfit, type ReportOrder } from "./report";

const at = (d: string) => new Date(`${d}T10:00:00Z`);
const order = (o: Partial<ReportOrder> & Pick<ReportOrder, "number" | "status" | "lines">): ReportOrder => ({
  createdAt: at("2026-11-02"),
  deliveredAt: null,
  returnedAt: null,
  source: "WEBSITE",
  channel: "TIKTOK",
  city: "Casablanca",
  total: 0,
  shippingFee: 0,
  carrierFee: null,
  cityFee: 30,
  prepaid: false,
  confirmCost: null,
  ...o,
});
const line = (productId: string, unitPrice: number, unitCost: number | null, quantity = 1) => ({ productId, name: productId, variant: null, quantity, unitPrice, unitCost });

const NOV = { from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-12-01T00:00:00Z") };

const orders: ReportOrder[] = [
  // Delivered in November: 400 paid, goods 250, the city's 30 to the carrier, agent paid 5 + 10.
  order({ number: "A", status: "DELIVERED", deliveredAt: at("2026-11-04"), total: 400, confirmCost: 15, lines: [line("speaker", 300, 200), line("cable", 100, 50)] }),
  // Placed in October, delivered in November: counts in November's sales, not its orders.
  order({ number: "B", status: "DELIVERED", createdAt: at("2026-10-30"), deliveredAt: at("2026-11-01"), total: 100, carrierFee: 20, lines: [line("cable", 100, 50)] }),
  // Refused, the carrier charged 25 for the return.
  order({ number: "C", status: "RETURNED", returnedAt: at("2026-11-10"), total: 300, carrierFee: 25, lines: [line("speaker", 300, 200)] }),
  order({ number: "D", status: "CANCELLED", total: 100, lines: [line("cable", 100, 50)] }),
  order({ number: "E", status: "NEW", total: 160, lines: [line("earbuds", 160, null)] }),
  // Delivered in November with no purchase price known.
  order({ number: "F", status: "DELIVERED", deliveredAt: at("2026-11-20"), total: 160, lines: [line("earbuds", 160, null)] }),
];

test("an agent's pay per order follows the staff page; the owner confirms for free", () => {
  const agent = { role: "AGENT", payPerConfirmed: 5, payPerDelivered: 10 };
  assert.equal(confirmCost({ handledAs: "CONFIRMED", status: "DELIVERED" }, agent), 15);
  assert.equal(confirmCost({ handledAs: "CONFIRMED", status: "RETURNED" }, agent), 5);
  assert.equal(confirmCost({ handledAs: "CANCELLED", status: "CANCELLED" }, agent), 0);
  assert.equal(confirmCost({ handledAs: "CONFIRMED", status: "DELIVERED" }, { role: "OWNER", payPerConfirmed: 5, payPerDelivered: 10 }), null);
  assert.equal(confirmCost({ handledAs: "CONFIRMED", status: "DELIVERED" }, null), null);
});

test("the orders list carries the carrier's cut and no personal data", () => {
  const [a, , c, d] = orderRows(orders);
  assert.equal(a.deliveryCost, 30);
  assert.equal(c.deliveryCost, 25);
  assert.equal(d.deliveryCost, null);
  assert.deepEqual(Object.keys(a).sort(), ["channel", "city", "confirmationCost", "date", "deliveredOn", "deliveryCost", "items", "number", "returnedOn", "source", "status", "total"]);
});

test("a month counts orders when placed, sales when delivered, returns when they came back", () => {
  const m = monthSummary(orders, NOV.from, NOV.to);
  assert.equal(m.orders, 5);
  assert.equal(m.delivered, 3);
  assert.equal(m.returned, 1);
  assert.equal(m.cancelled, 1);
  assert.equal(m.stillOpen, 1);
  assert.equal(m.sales, 660);
  assert.equal(m.goodsCost, 300);
  assert.equal(m.deliveryCost, 80);
  assert.equal(m.returnsCost, 25);
  assert.equal(m.grossProfit, 660 - 300 - 80 - 25);
  assert.equal(m.confirmationCost, 15);
  assert.equal(m.unitsWithoutPurchasePrice, 1);
  assert.equal(m.cancelRatePct, 20);
  assert.equal(m.returnRatePct, 20);
});

test("profit per product shares each order's costs by line value, weakest first", () => {
  const list = productProfit(orders, NOV.from, NOV.to);
  assert.deepEqual(list.map((p) => p.product), ["speaker", "cable", "earbuds"]);
  const speaker = list[0];
  // 3/4 of order A: sales 300, delivery 22.5, confirmation 11.25; plus the whole 25 of the refused order C.
  assert.equal(speaker.quantitySold, 1);
  assert.equal(speaker.returnedUnits, 1);
  assert.equal(speaker.netProfit, Math.round(300 - 200 - 22.5 - 11.25 - 25));
  const cable = list[1];
  assert.equal(cable.quantitySold, 2);
  assert.equal(cable.netProfit, Math.round(100 + 100 - 100 - 7.5 - 20 - 3.75));
  assert.equal(list[2].marginPct, null);
  assert.equal(list[2].goodsCost, null);
});

test("day ranges include the last day and refuse a backwards period", () => {
  const r = dayRange("2026-11-01", "2026-11-30")!;
  assert.equal(r.days, 30);
  assert.equal(r.to.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(dayRange("2026-11-02", "2026-11-01"), null);
  assert.equal(dayRange("2026-13-01", "2026-13-02"), null);
});
