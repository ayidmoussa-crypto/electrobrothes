"use client";

import { Check } from "lucide-react";
import { MARGIN_TARGET, marginTone, orderMargin, type FinanceOrder, type MarginTone } from "@/lib/finance";
import { formatMAD } from "@/lib/money";
import { useAdminTr } from "./AdminLang";

/**
 * The margin badge per band (lib/finance.ts MARGIN_BANDS). Strong and bad are solid like the notifications badge;
 * at night the admin theme keeps bg-success and bg-danger at their full colour, so white text stays readable. The
 * warning band uses the brand's warning (orange), never yellow.
 */
const BADGE: Record<MarginTone, string> = {
  strong: "bg-success text-white",
  good: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning-text",
  bad: "bg-danger text-white motion-safe:animate-pulse",
};
const SENTENCE_CLASS: Record<MarginTone, string> = {
  strong: "font-semibold text-success",
  good: "text-success",
  warn: "font-semibold text-warning-text",
  bad: "font-semibold text-danger",
};
const SENTENCE: Record<MarginTone, [string, string]> = {
  strong: ["ممتاز، هامش قوي", "Excellent, a strong margin"],
  good: ["مزيان، فالمستوى", "Good, on target"],
  warn: ["رد البال، ما تزيدش الخصم", "Careful, no more discount"],
  bad: ["خطر: الربح ضعيف", "Danger: the profit is weak"],
};

const percent = (pct: number, lang: "ar" | "en") => `${pct.toLocaleString(lang === "ar" ? "ar-MA" : "en-US", { maximumFractionDigits: 1 })}%`;

/** An order's margin as a rounded coloured badge; "—" when it cannot be known or nothing was earned. */
export function MarginBadge({ pct, lang, size = "sm" }: { pct: number | null; lang: "ar" | "en"; size?: "sm" | "md" }) {
  if (pct === null) return <span className="text-warm-500">—</span>;
  const tone = marginTone(pct);
  return (
    <span
      dir="ltr"
      className={`inline-flex items-center gap-1 rounded-full font-extrabold whitespace-nowrap tabular-nums ${size === "md" ? "px-2.5 py-0.5 text-sm" : "px-2 py-0.5 text-xs"} ${BADGE[tone]}`}
    >
      {tone === "strong" ? <Check className={size === "md" ? "size-3.5" : "size-3"} strokeWidth={3} aria-hidden="true" /> : null}
      {percent(pct, lang)}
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
  inShop = false,
  estimated = false,
  maxExtra,
}: {
  order: FinanceOrder;
  inShop?: boolean;
  estimated?: boolean;
  maxExtra?: number | null;
}) {
  const { tr, lang } = useAdminTr();
  const mad = (v: number) => formatMAD(v, lang);
  const m = orderMargin({ ...order, inShop });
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
        <div className="mt-1 flex items-center justify-between gap-3 border-t border-warm-200 pt-2">
          <dt className="font-bold text-ink">{tr("الربح الصافي", "Net profit")}</dt>
          <dd aria-live="polite" className="flex items-center gap-2">
            <span className={`text-xl font-extrabold ${m.net === null ? "text-warm-600" : m.net < 0 ? "text-danger" : "text-ink"}`}>{m.net === null ? "—" : mad(m.net)}</span>
            <MarginBadge pct={m.pct} lang={lang} size="md" />
          </dd>
        </div>
      </dl>
      {m.net === null ? (
        <p className="mt-1 text-xs text-warm-600">{tr("كمّل ثمن الشراء فصفحة المنتج باش يتحسب الربح.", "Add the purchase price on the product page to get the profit.")}</p>
      ) : (
        <>
          {m.tone ? <p className={`mt-1 text-xs ${SENTENCE_CLASS[m.tone]}`}>{tr(...SENTENCE[m.tone])}</p> : null}
          {maxExtra === undefined ? null : (
            <p className="mt-0.5 text-xs text-warm-600">
              {tr(`أقصى خصم إضافي باش تبقى فوق ${MARGIN_TARGET}%: ${mad(maxExtra ?? 0)}`, `Most extra discount to stay above ${MARGIN_TARGET}%: ${mad(maxExtra ?? 0)}`)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
