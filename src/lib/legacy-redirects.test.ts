import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyListing, legacyRedirects } from "./legacy-redirects";

test("old shop, brand, tag and category pages open the page that replaced them", () => {
  assert.equal(legacyListing("/shop-2"), "/");
  assert.equal(legacyListing("/ar/shop-2/page/3"), "/");
  assert.equal(legacyListing("/ar/shop-2/brand/anker"), "/search?brand=anker");
  assert.equal(legacyListing("/shop-2/brand/xioami/"), "/search?brand=xiaomi");
  assert.equal(legacyListing("/ar/shop-2/brand/veger"), "/category/power-banks");
  assert.equal(legacyListing("/shop-2/brand/lenovo"), "/");
  assert.equal(legacyListing("/product-tag/charger"), "/category/chargers");
  assert.equal(legacyListing("/product-tag/anker"), "/search?brand=anker");
  assert.equal(legacyListing("/product-category/audio-electronics/earbuds"), "/category/headphones");
  assert.equal(legacyListing("/ar/product-category/computers"), "/");
  assert.equal(legacyListing("/ar/%D8%A7%D9%84%D8%B9%D9%84%D8%A7%D9%85%D8%A9%20%D8%A7%D9%84%D8%AA%D8%AC%D8%A7%D8%B1%D9%8A%D8%A9/usams"), "/search?brand=usams");
});

test("English addresses stay in English", () => {
  assert.equal(legacyListing("/en/product-tag/charger"), "/en/category/chargers");
  assert.equal(legacyListing("/en/shop-2"), "/en");
});

test("the shop's own pages are left alone", () => {
  for (const path of ["/", "/ar", "/en", "/search", "/products/anker-a", "/category/chargers", "/en/category/chargers", "/promotions", "/admin", "/shopping", "/%E0%A4%A"]) assert.equal(legacyListing(path), null, path);
});

test("a name every object has is not taken for a tag or category", () => {
  assert.equal(legacyListing("/product-tag/constructor"), "/");
  assert.equal(legacyListing("/product-category/tostring"), "/");
});

test("old product pages stay with next.config", () => {
  const rules = legacyRedirects();
  assert.deepEqual(rules.at(-1), { source: "/product/:slug", destination: "/products/:slug", permanent: true });
  assert.ok(rules.every((r) => r.source.startsWith("/product/")));
});