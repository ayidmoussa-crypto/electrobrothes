import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ADMIN_STATS_TAG } from "./admin-stats-tag";
import { db } from "./db";
import { loadProfit } from "./finance-data";
import { monthFigures } from "./finance-overview";

// Read-only extras for the finance page, cached like lib/finance-stats.ts: two minutes, expired by any order, stock or
// money change. Each month runs through the same loadProfit as the rest of the page.

/** The four calendar months up to the one `untilMs` falls in (that one counted up to `untilMs`): basket and margins. */
export async function financeMonths(untilMs: number) {
  "use cache";
  cacheLife({ stale: 0, revalidate: 120, expire: 600 });
  cacheTag(ADMIN_STATS_TAG);
  const end = new Date(untilMs);
  const starts = [3, 2, 1, 0].map((back) => Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - back, 1));
  return Promise.all(
    starts.map(async (from, i) => ({
      from,
      ...monthFigures(await loadProfit(new Date(from), new Date(i === starts.length - 1 ? untilMs : starts[i + 1] - 1))),
    })),
  );
}

/** The latest transfers from the carriers, for the full list under "see the details". */
export async function financeTransfers() {
  "use cache";
  cacheLife({ stale: 0, revalidate: 120, expire: 600 });
  cacheTag(ADMIN_STATS_TAG);
  return db.order.findMany({
    // Same rule as financeLists: orders brought over from the old platform are settled with no amount.
    where: { codReceivedAt: { not: null }, codReceivedAmount: { not: null } },
    orderBy: { codReceivedAt: "desc" },
    take: 50,
    select: { id: true, number: true, codReceivedAt: true, codReceivedAmount: true },
  });
}
