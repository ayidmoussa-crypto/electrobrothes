import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewWhatsappMessage } from "./reviews/rules";
import { confirmationText, orderRequestText, whatsappAppLink, whatsappLink } from "./order-whatsapp";

const order = { customerName: "Sara", number: "EB-TCELA6", total: 550, address: "Rue 1", cityName: "الدار البيضاء", prepaid: false };

test("the confirmation message names the order, the amount at the door and the address", () => {
  const t = confirmationText(order);
  assert.match(t, /EB-TCELA6/);
  assert.match(t, /550 درهم عند الاستلام/);
  assert.match(t, /Rue 1، الدار البيضاء/);
});

test("a prepaid order asks for no money", () => {
  const t = confirmationText({ ...order, prepaid: true });
  assert.doesNotMatch(t, /درهم/);
  assert.match(t, /المدفوع مسبقاً/);
});

test("the shopper's order request names the product and its price in dirhams", () => {
  assert.equal(orderRequestText("سماعة X", 349), "السلام عليكم، بغيت نطلب: سماعة X - 349 درهم");
});

test("the admin's link opens the app on the number in international digits, the text encoded once", () => {
  assert.equal(whatsappAppLink("0619037539", "a b+c"), "whatsapp://send?phone=212619037539&text=a%20b%2Bc");
  assert.equal(whatsappAppLink("+212 6 19 03 75 39"), "whatsapp://send?phone=212619037539");
  // Emojis survive the round trip: 👋 is the 4-byte UTF-8 F0 9F 91 8B, ⭐ the 3-byte E2 AD 90.
  const text = reviewWhatsappMessage("Sara", ["سماعة"], "https://x.test/r");
  const link = whatsappAppLink("0619037539", text);
  assert.match(link, /%F0%9F%91%8B/);
  assert.match(link, /%E2%AD%90/);
  assert.equal(decodeURIComponent(link.split("&text=")[1]), text);
  assert.doesNotMatch(text, /\uFFFD/);
});

test("the shoppers' link opens WhatsApp on the number with the text encoded", () => {
  assert.equal(whatsappLink("+212612345678", "a b"), "https://wa.me/212612345678?text=a%20b");
});
