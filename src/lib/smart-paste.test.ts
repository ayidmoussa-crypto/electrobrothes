import { test } from "node:test";
import assert from "node:assert/strict";
import { findPhone, foldText, looksLikeDetails, parsePastedCustomer, type PasteCity } from "./smart-paste";

const CITIES: PasteCity[] = [
  { id: "casa", names: ["الدار البيضاء", "Casablanca"] },
  { id: "rabat", names: ["الرباط", "Rabat"] },
  { id: "kenitra", names: ["القنيطرة", "Kenitra"] },
  { id: "tanger", names: ["طنجة", "Tanger"] },
  { id: "fes", names: ["فاس", "Fès"] },
];

test("example 1: labels on one line", () => {
  const r = parsePastedCustomer("الاسم : ايوب السملالي. الرقم : 0613647448 العنوان : حي السلام زنقة 12 رقم 5 المدينة : القنيطرة", CITIES);
  assert.deepEqual(r, { name: "ايوب السملالي", phone: "0613647448", cityId: "kenitra", cityText: "القنيطرة", address: "حي السلام زنقة 12 رقم 5", notes: "" });
});

test("example 2: no labels, one detail per line, city alias", () => {
  const r = parsePastedCustomer("ايوب السملالي\n06 13 64 74 48\nكازا، حي مولاي رشيد", CITIES);
  assert.deepEqual(r, { name: "ايوب السملالي", phone: "0613647448", cityId: "casa", cityText: "كازا", address: "حي مولاي رشيد", notes: "" });
});

test("example 3: French labels, +212 with spaces and a dash", () => {
  const r = parsePastedCustomer("Nom: Youssef Alami, Tel: +212 661-234567, Ville: Rabat, Adresse: Hay Riad Bloc 3", CITIES);
  assert.deepEqual(r, { name: "Youssef Alami", phone: "0661234567", cityId: "rabat", cityText: "Rabat", address: "Hay Riad Bloc 3", notes: "" });
});

test("example 4: a name alone is left to the normal paste", () => {
  assert.equal(looksLikeDetails("ايوب السملالي"), false);
  assert.equal(looksLikeDetails("Youssef Alami"), false);
  assert.equal(looksLikeDetails("ايوب السملالي. الرقم : 0613647448"), true);
});

test("phones: Arabic-Indic digits, 00212, 212, dots", () => {
  assert.equal(findPhone("رقمي ٠٦١٢٣٤٥٦٧٨ عافاك")?.phone, "0612345678");
  assert.equal(findPhone("00212 7 12 34 56 78")?.phone, "0712345678");
  assert.equal(findPhone("212.5.22.33.44.55")?.phone, "0522334455");
  assert.equal(findPhone("+212 (0)6 61 23 45 67")?.phone, "0661234567");
  assert.equal(findPhone("زنقة 12 رقم 5"), null);
});

test("cities: case, accents and the article are ignored", () => {
  assert.equal(foldText("Fès"), "fes");
  assert.equal(foldText("القنيطرة"), foldText("قنيطرة"));
  assert.equal(parsePastedCustomer("Sara\n0612345678\nFES", CITIES).cityId, "fes");
  assert.equal(parsePastedCustomer("Sara\n0612345678\ntanja, rue 5", CITIES).cityId, "tanger");
  assert.equal(parsePastedCustomer("Sara\n0612345678\nحي السلام القنيطرة", CITIES).cityId, "kenitra");
});

test("what fits nowhere goes to the notes; labels are removed from values", () => {
  const r = parsePastedCustomer("السمية - Sara\nالهاتف 0612345678\nعيطو ليا من بعد 6", CITIES);
  assert.equal(r.name, "Sara");
  assert.equal(r.phone, "0612345678");
  assert.equal(r.notes, "عيطو ليا من بعد 6");
});
