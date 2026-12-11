// The finance page's small summaries on top of computeProfit and computeCapital (lib/finance.ts), kept free of the
// database so they can be tested on their own. They only read figures already computed; nothing is counted twice.

type MonthProfit = {
  revenue: number;
  grossProfit: number;
  deliveredCount: number;
  margin: number | null;
  gaps: { unitsWithoutCost: number };
};

const DAY = 24 * 3600 * 1000;

/**
 * One month's average basket and margins. A month with sold units missing their purchase price gets no margin at all:
 * its goods would count as free and the margin would look higher than it is.
 */
export function monthFigures(p: MonthProfit) {
  const missing = p.gaps.unitsWithoutCost > 0;
  return {
    /** Delivered sales ÷ delivered orders; null with no delivery. */
    basket: p.deliveredCount ? Math.round(p.revenue / p.deliveredCount) : null,
    /** (sales − goods − delivery) ÷ sales, %, one decimal. */
    margin: p.revenue > 0 && !missing ? Math.round((p.grossProfit / p.revenue) * 1000) / 10 : null,
    /** The same once every expense is out (computeProfit's own margin). */
    netMargin: missing ? null : p.margin,
    missing,
  };
}

/** Each part's share of the whole, %: what the capital bar draws. Negative parts draw nothing. */
export function shares(parts: number[]) {
  const kept = parts.map((v) => Math.max(0, v));
  const total = kept.reduce((s, v) => s + v, 0);
  return kept.map((v) => (total ? (v / total) * 100 : 0));
}

/**
 * Whether the money still at the carrier needs following up: more than all the stock is worth, or parcels delivered
 * over a week ago and still not paid out.
 */
export function carrierWatch(owed: number, stock: number, deliveredAt: (Date | null)[], now: number) {
  const late = deliveredAt.filter((d) => d !== null && now - d.getTime() > 7 * DAY).length;
  return { overStock: owed > 0 && owed > stock, late };
}
