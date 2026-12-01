// The arithmetic of the assistant's calculators: + - * / ^, brackets, numbers, field names and a few functions.
// A tiny parser rather than eval: the formulas are written by Claude and run in the admin's browser.

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  round: (x, digits = 0) => Math.round(x * 10 ** digits) / 10 ** digits,
  floor: Math.floor,
  ceil: Math.ceil,
  abs: Math.abs,
};

export class FormulaError extends Error {}

type Node =
  | { t: "num"; v: number }
  | { t: "var"; name: string }
  | { t: "neg"; a: Node }
  | { t: "op"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "call"; name: string; args: Node[] };

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(.))/y;

function tokenize(src: string) {
  if (src.length > 500) throw new FormulaError("formula too long");
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src);
    if (!m) break;
    const tok = m[1] ?? m[2] ?? m[3];
    if (tok === undefined) break; // trailing spaces
    if (m[3] !== undefined && !"+-*/^(),".includes(tok)) throw new FormulaError(`unexpected "${tok}"`);
    out.push(tok);
  }
  return out;
}

/** Parses a formula; throws FormulaError on anything outside the grammar. */
export function parseFormula(src: string): Node {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const take = (want?: string) => {
    const tok = toks[i++];
    if (tok === undefined || (want !== undefined && tok !== want)) throw new FormulaError(want ? `expected "${want}"` : "formula ends too early");
    return tok;
  };

  const expr = (): Node => {
    let a = term();
    while (peek() === "+" || peek() === "-") a = { t: "op", op: take() as "+" | "-", a, b: term() };
    return a;
  };
  const term = (): Node => {
    let a = power();
    while (peek() === "*" || peek() === "/") a = { t: "op", op: take() as "*" | "/", a, b: power() };
    return a;
  };
  const power = (): Node => {
    const a = unary();
    if (peek() !== "^") return a;
    take();
    return { t: "op", op: "^", a, b: power() };
  };
  const unary = (): Node => {
    const sign = peek();
    if (sign !== "-" && sign !== "+") return atom();
    take();
    return sign === "-" ? { t: "neg", a: unary() } : unary();
  };
  const atom = (): Node => {
    const tok = take();
    if (tok === "(") {
      const e = expr();
      take(")");
      return e;
    }
    if (/^\d/.test(tok)) return { t: "num", v: Number(tok) };
    if (/^[A-Za-z_]/.test(tok)) {
      if (peek() !== "(") return { t: "var", name: tok };
      if (!FUNCTIONS[tok]) throw new FormulaError(`unknown function "${tok}"`);
      take("(");
      const args = [expr()];
      while (peek() === ",") {
        take();
        args.push(expr());
      }
      take(")");
      return { t: "call", name: tok, args };
    }
    throw new FormulaError(`unexpected "${tok}"`);
  };

  const tree = expr();
  if (i < toks.length) throw new FormulaError(`unexpected "${toks[i]}"`);
  return tree;
}

/** The names a formula reads. */
export function formulaNames(node: Node): string[] {
  switch (node.t) {
    case "num":
      return [];
    case "var":
      return [node.name];
    case "neg":
      return formulaNames(node.a);
    case "op":
      return [...formulaNames(node.a), ...formulaNames(node.b)];
    case "call":
      return node.args.flatMap(formulaNames);
  }
}

/** The value, or null when it cannot be computed (division by zero, a missing value). */
export function evaluate(node: Node, vars: Record<string, number | null>): number | null {
  const ev = (n: Node): number | null => {
    switch (n.t) {
      case "num":
        return n.v;
      case "var":
        // Own keys only: "constructor" must not reach the object's prototype.
        return Object.hasOwn(vars, n.name) ? (vars[n.name] ?? null) : null;
      case "neg": {
        const a = ev(n.a);
        return a === null ? null : -a;
      }
      case "op": {
        const a = ev(n.a);
        const b = ev(n.b);
        if (a === null || b === null) return null;
        if (n.op === "/" && b === 0) return null;
        return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? a / b : a ** b;
      }
      case "call": {
        const args = n.args.map(ev);
        return args.some((x) => x === null) ? null : FUNCTIONS[n.name](...(args as number[]));
      }
    }
  };
  const v = ev(node);
  return v === null || !Number.isFinite(v) ? null : v;
}

export type CalculatorSpec = {
  fields: { key: string; type: "number" | "percent" | "choice"; value: number; options?: { value: number }[] | null }[];
  results: { key: string; formula: string }[];
};

/**
 * Checks a whole calculator before it is shown: every formula parses and reads only fields or earlier
 * results. Returns the problem in plain English for Claude to fix, or null.
 */
export function calculatorProblem(spec: CalculatorSpec): string | null {
  const known = new Set<string>();
  for (const f of spec.fields) {
    if (known.has(f.key)) return `field key "${f.key}" is used twice`;
    if (f.type === "choice" && !f.options?.length) return `choice field "${f.key}" has no options`;
    known.add(f.key);
  }
  for (const r of spec.results) {
    try {
      const missing = formulaNames(parseFormula(r.formula)).find((n) => !known.has(n));
      if (missing) return `result "${r.key}" reads "${missing}", which is no field or earlier result`;
    } catch (e) {
      return `result "${r.key}": ${e instanceof Error ? e.message : "bad formula"}`;
    }
    if (known.has(r.key)) return `result key "${r.key}" is used twice`;
    known.add(r.key);
  }
  return null;
}

/** Every result of a calculator for the current inputs. A percent field reads as a fraction: 70 → 0.7. */
export function runCalculator(spec: CalculatorSpec, inputs: Record<string, number>) {
  const vars: Record<string, number | null> = {};
  for (const f of spec.fields) {
    const raw = Number.isFinite(inputs[f.key]) ? inputs[f.key] : f.value;
    vars[f.key] = f.type === "percent" ? raw / 100 : raw;
  }
  const out: Record<string, number | null> = {};
  for (const r of spec.results) {
    let v: number | null = null;
    try {
      v = evaluate(parseFormula(r.formula), vars);
    } catch {
      v = null;
    }
    vars[r.key] = v;
    out[r.key] = v;
  }
  return out;
}
