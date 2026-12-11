import assert from "node:assert/strict";
import { test } from "node:test";
import { carrierWatch, monthFigures, shares } from "./finance-overview";

const month = (o: Partial<Parameters<typeof monthFigures>[0]> = {}) => ({ revenue: 72065, grossProfit: 21400, deliveredCount: 240, margin: 23, gaps: { unitsWithoutCost: 0 }, ...o });

test("a month's basket is its delivered sales over its delivered orders", () => {
  assert.equal(monthFigures(month()).basket, 300);
  assert.equal(monthFigures(month({ revenue: 0, deliveredCount: 0 })).basket, null);
});

test("the margin is sales less goods and delivery, over sales, to one decimal", () => {
  const m = monthFigures(month());
  assert.equal(m.margin, 29.7);
  assert.equal(m.netMargin, 23);
  assert.equal(m.missing, false);
  assert.equal(monthFigures(month({ revenue: 0, grossProfit: 0, deliveredCount: 0, margin: null })).margin, null);
});

test("a month with units sold without a purchase price has no margin, only the basket", () => {
  const m = monthFigures(month({ gaps: { unitsWithoutCost: 3 } }));
  assert.equal(m.margin, null);
  assert.equal(m.netMargin, null);
  assert.equal(m.missing, true);
  assert.equal(m.basket, 300);
});

test("the capital bar splits by share and leaves out what is negative", () => {
  assert.deepEqual(shares([30, 10, 60]), [30, 10, 60]);
  assert.deepEqual(shares([50, -20, 50]), [50, 0, 50]);
  assert.deepEqual(shares([0, 0, 0]), [0, 0, 0]);
});

test("the carrier's money is flagged when it beats the stock or a transfer is over a week late", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const days = (n: number) => new Date(now - n * 24 * 3600 * 1000);
  assert.deepEqual(carrierWatch(38326, 31825, [], now), { overStock: true, late: 0 });
  assert.deepEqual(carrierWatch(1000, 31825, [days(8), days(3), null], now), { overStock: false, late: 1 });
  assert.deepEqual(carrierWatch(0, 0, [], now), { overStock: false, late: 0 });
});
