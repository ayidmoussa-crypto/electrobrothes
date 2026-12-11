import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseOfferProduct,
  DEFAULT_TEMPLATES,
  kindAllowed,
  MESSAGE_KINDS,
  messageSlot,
  offerCode,
  offerExpiry,
  pickTemplate,
  productPhrase,
  renderTemplate,
  shortDate,
  shortDateTime,
  unknownVars,
} from "./order-messages";
import { whatsappAppLink } from "./order-whatsapp";

const none = { CONFIRM: null, REVIEW: null, OFFER: null, CANCEL: null };

test("one action slot follows the order: confirm, review, then the offer; ask why once cancelled", () => {
  assert.deepEqual(messageSlot("NEW", none), { kind: "CONFIRM", sentAt: null });
  assert.deepEqual(messageSlot("NEW", { ...none, CONFIRM: "d1" }), { kind: "CONFIRM", sentAt: "d1" });
  assert.deepEqual(messageSlot("DELIVERED", none), { kind: "REVIEW", sentAt: null });
  assert.deepEqual(messageSlot("DELIVERED", { ...none, REVIEW: "d2" }), { kind: "OFFER", sentAt: null });
  assert.deepEqual(messageSlot("DELIVERED", { ...none, REVIEW: "d2", OFFER: "d3" }), { kind: "OFFER", sentAt: "d3" });
  assert.deepEqual(messageSlot("CANCELLED", { ...none, CONFIRM: "d1" }), { kind: "CANCEL", sentAt: null });
});

test("the server refuses a message that does not fit the order", () => {
  assert.equal(kindAllowed("OFFER", "DELIVERED", false), false);
  assert.equal(kindAllowed("OFFER", "DELIVERED", true), true);
  assert.equal(kindAllowed("CANCEL", "NEW", false), false);
  assert.equal(kindAllowed("REVIEW", "SHIPPING", false), false);
  assert.equal(kindAllowed("CONFIRM", "CANCELLED", false), false);
});

test("a template is filled in; a variable with no value disappears instead of showing braces", () => {
  assert.equal(renderTemplate("سلام {name}، {product} بـ {amount} درهم", { name: "Sara", product: "سماعة", amount: "290" }), "سلام Sara، سماعة بـ 290 درهم");
  assert.equal(renderTemplate("سلام {name} {code} شكراً", { name: "Sara" }), "سلام Sara شكراً");
});

test("a misspelt variable is caught before it reaches a customer", () => {
  assert.deepEqual(unknownVars("سلام {nom} {name} {produit}"), ["nom", "produit"]);
  for (const k of MESSAGE_KINDS) for (const body of DEFAULT_TEMPLATES[k]) assert.deepEqual(unknownVars(body), [], body);
});

test("never the same template twice in a row", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
  for (const r of [0, 0.4, 0.99]) assert.notEqual(pickTemplate(list, "b", () => r)!.id, "b");
  assert.equal(pickTemplate([{ id: "a" }], "a", () => 0.5)!.id, "a");
  assert.equal(pickTemplate([], null, () => 0), null);
});

test("each kind starts with six different templates, some with emojis and some without, in UTF-8", () => {
  const emoji = /\p{Extended_Pictographic}/u;
  for (const k of MESSAGE_KINDS) {
    const list = DEFAULT_TEMPLATES[k];
    assert.equal(list.length, 6);
    assert.equal(new Set(list).size, 6);
    assert.ok(list.some((b) => emoji.test(b)) && list.some((b) => !emoji.test(b)), k);
    for (const b of list) assert.doesNotMatch(b, /�/);
  }
  for (const b of DEFAULT_TEMPLATES.OFFER) for (const v of ["{offer_product}", "{discount}", "{code}", "{expiry}", "{link}"]) assert.ok(b.includes(v), `${b} lacks ${v}`);
  for (const b of DEFAULT_TEMPLATES.REVIEW) assert.ok(b.includes("{link}"));
});

test("a filled template keeps its emoji through the WhatsApp link", () => {
  const text = renderTemplate(DEFAULT_TEMPLATES.OFFER[0], { name: "سارة", product: "سماعة", offer_product: "شاحن", discount: "10", code: "EB-ABC234", expiry: "18/12", link: "https://x/p" });
  const link = whatsappAppLink("0619037539", text);
  assert.ok(link.startsWith("whatsapp://send?phone=212619037539&text="));
  assert.match(link, /%F0%9F%8E%81/); // 🎁
  assert.equal(decodeURIComponent(link.split("&text=")[1]), text);
});

test("the offer: bought together first, then the same category, then a best seller; in stock and never the same", () => {
  const bought = { productIds: ["p1"], categoryIds: ["audio"] };
  const c = (id: string, o: Partial<{ categoryId: string; inStock: boolean; boughtWith: number; bestSeller: boolean }> = {}) => ({ id, categoryId: "other", inStock: true, boughtWith: 0, bestSeller: false, ...o });
  assert.equal(chooseOfferProduct(bought, [c("p1", { boughtWith: 9 }), c("x", { categoryId: "audio" }), c("y", { boughtWith: 2 })]), "y");
  assert.equal(chooseOfferProduct(bought, [c("y", { boughtWith: 5, inStock: false }), c("x", { categoryId: "audio" }), c("z", { bestSeller: true })]), "x");
  assert.equal(chooseOfferProduct(bought, [c("z", { bestSeller: true }), c("w")]), "z");
  assert.equal(chooseOfferProduct(bought, [c("p1"), c("q", { inStock: false })]), null);
});

test("the offer code is readable and lasts to the end of the 7th day in Morocco", () => {
  let i = 0;
  assert.match(offerCode(() => i++ % 32), /^EB-[A-HJ-NP-Z2-9]{6}$/);
  const end = offerExpiry(new Date("2026-12-11T10:00:00Z"));
  assert.equal(end.toISOString(), "2026-12-18T22:59:59.000Z");
  assert.equal(shortDate(end), "18/12");
  // Sent at 13:30 UTC on 10 December: 14:30 in Morocco.
  assert.equal(shortDateTime(new Date("2026-12-10T13:30:00Z")), "10/12 14:30");
  assert.equal(shortDateTime(new Date("2026-12-10T23:05:00Z")), "11/12 00:05");
});

test("what was bought, in a few words", () => {
  assert.equal(productPhrase(["شاحن", "كابل"]), "شاحن وباقي المنتجات");
  assert.equal(productPhrase([" "]), "الطلبية ديالك");
});
