import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageLookup } from "./live-pages";

function setup(list: () => unknown = () => ({ products: ["a", "b"], categories: ["chargers"] })) {
  const asked: string[] = [];
  const clock = { now: 1_000 };
  const lookup = createPageLookup(async (path) => {
    asked.push(path);
    if (path === "/api/live-pages") return list();
    return path.endsWith("slug=old") ? { exists: false, to: "a" } : { exists: path.endsWith("slug=new"), to: null };
  }, () => clock.now);
  return { asked, clock, ask: (kind: "products" | "category", slug: string) => lookup(kind, slug, "https://shop.test") };
}

test("known pages cost one request in all, even when visitors arrive together", async () => {
  const { asked, ask } = setup();
  const answers = await Promise.all([ask("products", "a"), ask("products", "b"), ask("category", "chargers")]);
  assert.ok(answers.every((a) => a.exists));
  assert.equal((await ask("products", "a")).exists, true);
  assert.deepEqual(asked, ["/api/live-pages"]);
});

test("new, moved and missing pages are asked about each time", async () => {
  const { asked, ask } = setup();
  assert.equal((await ask("products", "new")).exists, true);
  assert.equal((await ask("products", "old")).to, "a");
  assert.equal((await ask("products", "nothing")).exists, false);
  assert.equal((await ask("products", "nothing")).exists, false);
  assert.equal(asked.length, 5);
});

test("a product is not mistaken for a category", async () => {
  const { ask } = setup();
  assert.equal((await ask("category", "a")).exists, false);
});

test("the list is read again after an hour", async () => {
  const { asked, clock, ask } = setup();
  await ask("products", "a");
  clock.now += 59 * 60_000;
  await ask("products", "a");
  assert.equal(asked.length, 1);
  clock.now += 60_000;
  await ask("products", "a");
  assert.equal(asked.length, 2);
});

test("when the list cannot be read, pages are asked about one by one and the list is retried a minute later", async () => {
  let broken = true;
  const { asked, clock, ask } = setup(() => {
    if (broken) throw new Error("down");
    return { products: ["a"], categories: [] };
  });
  await ask("products", "new");
  await ask("products", "new");
  assert.deepEqual(asked, ["/api/live-pages", "/api/product-redirect?slug=new", "/api/product-redirect?slug=new"]);
  broken = false;
  clock.now += 60_000;
  assert.equal((await ask("products", "a")).exists, true);
  assert.equal(asked.length, 4);
});
