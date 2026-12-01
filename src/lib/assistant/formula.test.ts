import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatorProblem, evaluate, FormulaError, parseFormula, runCalculator } from "./formula";
import { calculatorView, tableView } from "./views";

const calc = (src: string, vars: Record<string, number | null> = {}) => evaluate(parseFormula(src), vars);

test("formulas follow the usual order of operations", () => {
  assert.equal(calc("1 + 2 * 3"), 7);
  assert.equal(calc("(1 + 2) * 3"), 9);
  assert.equal(calc("2 ^ 3 ^ 2"), 512);
  assert.equal(calc("-2 ^ 2"), 4);
  assert.equal(calc("10 - 4 - 3"), 3);
  assert.equal(calc("round(2.345, 2) + max(1, 5, 3) - abs(-1)"), 6.35);
  assert.equal(calc("visits * rate", { visits: 8000, rate: 0.02 }), 160);
});

test("a division by zero or a missing value gives no result instead of Infinity", () => {
  assert.equal(calc("5 / 0"), null);
  assert.equal(calc("a + 1", {}), null);
  assert.equal(calc("a + 1", { a: null }), null);
});

test("anything outside plain arithmetic is refused", () => {
  for (const bad of ["alert(1)", "a.b", "1 +", "(1", "1 2", "x[0]", "`1`", "a = 2", "1;2", "max(1,", ""]) {
    assert.throws(() => parseFormula(bad), FormulaError, bad);
  }
  // A plain name is only a variable: it never reaches the object's prototype.
  assert.equal(calc("constructor"), null);
});

const spec = {
  fields: [
    { key: "visits", type: "number" as const, value: 8000 },
    { key: "conversion", type: "percent" as const, value: 2 },
    { key: "delivered", type: "percent" as const, value: 70 },
    { key: "basket", type: "number" as const, value: 300 },
    { key: "shop", type: "choice" as const, value: 0, options: [{ value: 0 }, { value: 3000 }] },
  ],
  results: [
    { key: "orders", formula: "visits * conversion * delivered" },
    { key: "revenue", formula: "orders * basket" },
    { key: "after_rent", formula: "revenue - shop" },
  ],
};

test("a calculator reads percents as fractions and chains its results", () => {
  assert.deepEqual(runCalculator(spec, {}), { orders: 112, revenue: 33600, after_rent: 33600 });
  assert.deepEqual(runCalculator(spec, { shop: 3000, delivered: 50 }), { orders: 80, revenue: 24000, after_rent: 21000 });
});

test("a calculator that reads an unknown name or a later result is refused before it is shown", () => {
  assert.equal(calculatorProblem(spec), null);
  assert.match(calculatorProblem({ ...spec, results: [{ key: "x", formula: "y * 2" }, { key: "y", formula: "1" }] }) ?? "", /"y"/);
  assert.match(calculatorProblem({ ...spec, results: [{ key: "x", formula: "visits +" }] }) ?? "", /x/);
  assert.match(calculatorProblem({ ...spec, results: [{ key: "visits", formula: "1" }] }) ?? "", /twice/);
});

test("the show_ tools reject a malformed view and fill defaults", () => {
  assert.equal(tableView.safeParse({ title: null, columns: ["a", "b"], rows: [["1"]], total: null, note: null }).success, false);
  const t = tableView.parse({ title: null, columns: ["a", "b"], rows: [["x", 60000]], total: null, note: "" });
  assert.deepEqual(t.rows, [["x", "60000"]]);
  assert.equal(t.note, null);
  const c = calculatorView.safeParse({ title: "t", fields: [{ key: "Bad Key", label: "x", type: "number", value: 1 }], results: [{ key: "r", label: "r", formula: "1", format: "number" }], note: null });
  assert.equal(c.success, false);
});
