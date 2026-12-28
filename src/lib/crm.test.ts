import assert from "node:assert/strict";
import { test } from "node:test";
import { CRM_STATUS, crmConfig, isReceived, localPhone, orderPayload, retryDelayMs, sendable, statusPayload, type CrmOrderInput } from "./crm";

const order: CrmOrderInput = {
  number: "EB-1042",
  status: "NEW",
  customerName: "Sara B.",
  phone: "+212612345678",
  cityName: "الدار البيضاء",
  address: "Rue 12, Maarif",
  subtotal: 1000,
  discount: 100,
  channel: "META_ADS",
  channelDetail: "promo-dec",
  items: [
    { sku: "EB-ABC-BLK", name: "سماعة", quantity: 2, unitPrice: 300 },
    { sku: "EB-XYZ", name: "شاحن", quantity: 1, unitPrice: 400 },
  ],
};

test("config: both vars and https, or nothing", () => {
  assert.equal(crmConfig({}), null);
  assert.equal(crmConfig({ CRM_WEBHOOK_URL: "https://x.test/hook" }), null);
  assert.equal(crmConfig({ CRM_WEBHOOK_SECRET: "s" }), null);
  assert.equal(crmConfig({ CRM_WEBHOOK_URL: "http://x.test/hook", CRM_WEBHOOK_SECRET: "s" }), null);
  assert.deepEqual(crmConfig({ CRM_WEBHOOK_URL: " https://x.test/hook ", CRM_WEBHOOK_SECRET: " s " }), { url: "https://x.test/hook", secret: "s" });
});

test("phone goes as 0XXXXXXXXX", () => {
  assert.equal(localPhone("+212612345678"), "0612345678");
  assert.equal(localPhone("+212712345678"), "0712345678");
  assert.equal(localPhone("+212512345678"), "0512345678");
  assert.equal(localPhone("0612345678"), "0612345678");
});

test("new order: the agency's fields, discount spread over the lines", () => {
  const p = orderPayload(order);
  assert.deepEqual(p, {
    order_id: "EB-1042",
    status: "new",
    customer_name: "Sara B.",
    phone: "0612345678",
    city: "الدار البيضاء",
    address: "Rue 12, Maarif",
    items: [
      { sku: "EB-ABC-BLK", name: "سماعة", quantity: 2, unit_price: 270 },
      { sku: "EB-XYZ", name: "شاحن", quantity: 1, unit_price: 360 },
    ],
    utm_source: "meta_ads",
    utm_campaign: "promo-dec",
    utm_content: null,
  });
  // The lines add up to what the customer pays for the goods.
  assert.equal(p.items.reduce((s, i) => s + i.unit_price * i.quantity, 0), order.subtotal - order.discount);
});

test("new order: no discount, uneven split, no channel", () => {
  assert.equal(orderPayload({ ...order, discount: 0 }).items[0].unit_price, 300);
  assert.equal(orderPayload({ ...order, subtotal: 900, discount: 100, items: [{ sku: "A", name: "a", quantity: 3, unitPrice: 300 }] }).items[0].unit_price, 266.67);
  const none = orderPayload({ ...order, channel: null, channelDetail: null });
  assert.equal(none.utm_source, null);
  assert.equal(none.utm_campaign, null);
  // A discount larger than the goods never gives a negative price; an empty subtotal keeps the prices.
  assert.equal(orderPayload({ ...order, discount: 5000 }).items[0].unit_price, 0);
  assert.equal(orderPayload({ ...order, subtotal: 0, discount: 0 }).items[0].unit_price, 300);
});

test("status change: order id and status only, every status mapped", () => {
  assert.deepEqual(statusPayload("EB-1042", "RETURNING"), { order_id: "EB-1042", status: "returning" });
  for (const s of ["NEW", "CONFIRMED", "SHIPPING", "DELIVERED", "RETURNING", "RETURNED", "CANCELLED"] as const) assert.match(CRM_STATUS[s], /^[a-z]+$/);
});

test("only 200 is received", () => {
  assert.ok(isReceived(200));
  for (const s of [201, 204, 400, 401, 500, 502]) assert.ok(!isReceived(s));
});

test("retry waits grow, then stay at 6 hours", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map((a) => retryDelayMs(a) / 60_000), [1, 5, 30, 120, 360, 360]);
});

test("sendable: oldest first, an order waits behind its own message", () => {
  const now = new Date("2026-12-28T10:00:00Z");
  const past = new Date("2026-12-28T09:00:00Z");
  const later = new Date("2026-12-28T11:00:00Z");
  const rows = [
    { id: "1", orderId: "a", nextAt: later },
    { id: "2", orderId: "b", nextAt: past },
    { id: "3", orderId: "a", nextAt: past },
    { id: "4", orderId: "b", nextAt: past },
  ];
  assert.deepEqual(sendable(rows, now).map((r) => r.id), ["2", "4"]);
});
