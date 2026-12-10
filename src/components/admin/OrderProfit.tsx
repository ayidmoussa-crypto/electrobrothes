"use client";

import { MARGIN_TARGET, marginTone, orderMargin, type FinanceOrder, type MarginTone, type OrderCosts } from "@/lib/finance";
import { formatMAD } from "@/lib/money";
import { useAdminTr } from "./AdminLang";

/** Text and pill colours per margin band: green from the target, orange (the brand's warning) from 20%, red below. */
export const TONE_TEXT: Record<MarginTone, string> = { good: "text-success", warn: "text-warning-text", bad: "text-danger" };
export const TONE_PILL: Record<MarginTone, string> = { good: "bg-success-soft text-success", warn: "bg-warning-soft text-warning-text", bad: "bg-danger-soft text-danger" };

/** An order's margin as a small coloured pill (orders list); "—" when it cannot be known or nothing was earned. */
export function MarginPill({ pct, lang }: { pct: number | null; lang: "ar" | "en" }) {
  if (pct === null) return <span className="text-warm-500">—</span>;
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${TONE_PILL[marginTone(pct)]}`} dir="ltr">
      {pct.toLocaleString(lang === "ar" ? "ar-MA" : "en-US", { maximumFractionDigits: 1 })}%
    </span>
  );
}

/**
 * What one order leaves in the owner's pocket and its margin, so they know how far they can go down while bargaining.
 * Owner only: it shows purchase prices, never render it for an agent. `estimated`: no city yet, the delivery is a
 * guess. `maxExtra`: the most still to give off while keeping the target (null: already under it).
 */
export function OrderProfit({
  order,
  costs,
  inShop = false,
  estimated = false,
  maxExtra,
}: {
  order: FinanceOrder;
  costs: OrderCosts;
  inShop?: boolean;
  estimated?: boolean;
  maxExtra?: number | null;
}) {
  const { tr, lang } = useAdminTr();
  const mad = (v: number) => formatMAD(v, lang);
  const m = orderMargin({ ...order, costs, inShop });
  const row = (label: string, value: string, note?: string) => (
    <div className="flex justify-between gap-3">
      <dt className="text-warm-600">{label}</dt>
      <dd className="text-end">
        {value}
        {note ? <span className="block text-xs text-warm-500">{note}</span> : null}
      </dd>
    </div>
  );
  return (
    <div className="mt-3 rounded-xl bg-warm-100 p-3 text-sm">
      <dl className="flex flex-col gap-1">
        {row(tr("تكلفة السلعة", "Cost of goods"), m.goods === null ? tr("ثمن الشراء ناقص", "Purchase price missing") : mad(m.goods))}
        {inShop ? null : row(tr("رسوم شركة التوصيل", "Carrier's fee"), mad(m.delivery), estimated ? tr("تقديري", "Estimated") : undefined)}
        {inShop ? null : row(tr("التأكيد", "Confirmation"), mad(m.confirm))}
        {row(tr("مصاريف أخرى", "Other costs"), mad(m.other))}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-warm-200 pt-2">
          <dt className="font-bold text-ink">{tr("الربح الصافي", "Net profit")}</dt>
          <dd aria-live="polite" className="flex items-baseline gap-2">
            <span className={`text-xl font-extrabold ${m.net === null ? "text-warm-600" : m.net < 0 ? "text-danger" : "text-ink"}`}>{m.net === null ? "—" : mad(m.net)}</span>
            {m.pct === null || m.tone === null ? null : (
              <span className={`rounded-full px-2 py-0.5 text-sm font-bold ${TONE_PILL[m.tone]}`} dir="ltr">
                {m.pct.toLocaleString(lang === "ar" ? "ar-MA" : "en-US", { maximumFractionDigits: 1 })}%
              </span>
            )}
          </dd>
        </div>
      </dl>
      <p className={`mt-1 text-xs ${maxExtra === null && m.tone ? TONE_TEXT[m.tone] : "text-warm-600"}`}>
        {m.net === null
          ? tr("كمّل ثمن الشراء فصفحة المنتج باش يتحسب الربح.", "Add the purchase price on the product page to get the profit.")
          : maxExtra === undefined
            ? tr("نسبة الربح على ثمن السلعة اللي خلّص الكليان. بلا الإعلانات والمصاريف العامة.", "Margin on what the customer paid for the goods. Ads and general expenses not counted.")
            : maxExtra === null
              ? tr(`راك تحت ${MARGIN_TARGET}%: ما تزيدش الخصم.`, `You are under ${MARGIN_TARGET}%: give no more discount.`)
              : tr(`أقصى خصم إضافي باش تبقى فوق ${MARGIN_TARGET}%: ${mad(maxExtra)}`, `Most extra discount to stay above ${MARGIN_TARGET}%: ${mad(maxExtra)}`)}
      </p>
    </div>
  );
}
