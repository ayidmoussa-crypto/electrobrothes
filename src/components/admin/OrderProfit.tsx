"use client";

import { deliveryFee, orderProfit, type FinanceOrder } from "@/lib/finance";
import { formatMAD } from "@/lib/money";
import { useAdminTr } from "./AdminLang";

/**
 * What one order leaves in the owner's pocket, so they know how far they can go down while bargaining.
 * Owner only: it shows purchase prices, never render it for an agent. `noCity`: delivery is not known yet.
 */
export function OrderProfit({ order, noCity = false, bargaining = false }: { order: FinanceOrder; noCity?: boolean; bargaining?: boolean }) {
  const { tr, lang } = useAdminTr();
  const mad = (v: number) => formatMAD(v, lang);
  const p = orderProfit(order);
  return (
    <div className="mt-3 rounded-xl bg-warm-100 p-3 text-sm">
      <dl className="flex flex-col gap-1">
        <div className="flex justify-between gap-3">
          <dt className="text-warm-600">{tr("تكلفة السلعة", "Cost of goods")}</dt>
          <dd>{p.cost === null ? tr("ثمن الشراء ناقص", "Purchase price missing") : mad(p.cost)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-warm-600">{tr("رسوم شركة التوصيل", "Carrier's fee")}</dt>
          <dd>{noCity ? "—" : mad(deliveryFee(order))}</dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-warm-200 pt-2">
          <dt className="font-bold text-ink">{tr("الربح الصافي", "Net profit")}</dt>
          <dd aria-live="polite" className={`text-xl font-extrabold ${p.net === null ? "text-warm-600" : p.net < 0 ? "text-danger" : "text-success"}`}>
            {p.net === null ? "—" : mad(p.net)}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-xs text-warm-600">
        {p.net === null
          ? tr("كمّل ثمن الشراء فصفحة المنتج باش يتحسب الربح.", "Add the purchase price on the product page to get the profit.")
          : p.net < 0
            ? tr("بهاد الثمن كتخسر فهاد الطلبية.", "At this price you lose money on this order.")
            : noCity
              ? tr("اختر المدينة باش يتحسب التوصيل.", "Pick the city to count the delivery.")
              : bargaining
                ? tr(`تقدر تنقص حتى ${mad(p.net)} بلا ما تخسر.`, `You can go down by up to ${mad(p.net)} without losing money.`)
                : tr("لك فقط. بلا الإعلانات والمصاريف العامة.", "Only you see this. Ads and general expenses not counted.")}
      </p>
    </div>
  );
}
