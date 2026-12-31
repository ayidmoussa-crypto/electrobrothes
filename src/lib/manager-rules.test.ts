import assert from "node:assert/strict";
import { test } from "node:test";
import { managerChangeInput, mayChangeManager, newManagerInput } from "./manager-rules";

test("only managers added from the panel can be changed, and never oneself", () => {
  const me = { id: "me" };
  assert.equal(mayChangeManager(me, { id: "m1", role: "OWNER", addedBy: "owner@example.com" }), true);
  // The shop's own account, made by the script.
  assert.equal(mayChangeManager(me, { id: "boss", role: "OWNER", addedBy: null }), false);
  assert.equal(mayChangeManager(me, { id: "me", role: "OWNER", addedBy: "owner@example.com" }), false);
  assert.equal(mayChangeManager(me, { id: "a1", role: "AGENT", addedBy: null }), false);
});

test("a new manager needs a valid email, 12 characters and the password of who adds them", () => {
  const good = { name: "Sara", email: " Sara@Example.com ", password: "abcdefghijkl", current: "x" };
  assert.equal(newManagerInput.parse(good).email, "sara@example.com");
  assert.equal(newManagerInput.safeParse({ ...good, password: "abcdefghijk" }).success, false);
  assert.equal(newManagerInput.safeParse({ ...good, email: "sara" }).success, false);
  assert.equal(newManagerInput.safeParse({ ...good, current: "" }).success, false);
});

test("an empty new password keeps the old one; a short one is refused", () => {
  const base = { id: "m1", active: "0", current: "x" };
  assert.equal(managerChangeInput.parse({ ...base, password: "" }).password, "");
  assert.equal(managerChangeInput.safeParse({ ...base, password: "short" }).success, false);
});
