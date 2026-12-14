"use client";

import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { DateField } from "@/components/ui/DateField";
import { Popover, panelHost } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { useAdminTr } from "./AdminLang";

type Values = { from: string; to: string; msg: string; risky: boolean; review: boolean };
const NONE: Values = { from: "", to: "", msg: "", risky: false, review: false };

/**
 * The orders filters used less often (dates, WhatsApp messages, suspicious, awaiting a review), behind one button so
 * the bar stays on one line. The panel is drawn outside the form: the choices are kept here and sent by hidden fields,
 * which also carries them along on phones, where the button is not shown.
 */
export function OrderMoreFilters({ formId, defaultValue, fieldClass }: { formId: string; defaultValue: Values; fieldClass: string }) {
  const { tr, lang } = useAdminTr();
  const [v, setV] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const set = (next: Partial<Values>) => setV((old) => ({ ...old, ...next }));
  // The two dates are one filter: a period.
  const count = [v.from || v.to, v.msg, v.risky, v.review].filter(Boolean).length;

  useEffect(() => {
    if (!open) return;
    // On the next frame: the panel is hidden, so not focusable, until it has been placed.
    const frame = requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const label = "flex min-w-0 flex-col gap-1 text-xs text-warm-600";
  const check = "flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-warm-800";
  return (
    <div className="max-lg:hidden">
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? tr(`فلاتر أخرى (${count})`, `More filters (${count})`) : tr("فلاتر أخرى", "More filters")}
        title={tr("فلاتر أخرى", "More filters")}
        onClick={() => {
          setHost(panelHost(button.current));
          setOpen(!open);
        }}
        className={`${fieldClass} flex cursor-pointer items-center gap-2 font-semibold whitespace-nowrap transition-colors hover:border-warm-300 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-300`}
      >
        <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
        <span className="max-xl:hidden">{tr("فلاتر أخرى", "More filters")}</span>
        {count ? <span className="grid size-5 place-items-center rounded-full bg-ink text-xs font-bold text-white tabular-nums">{count}</span> : null}
      </button>

      {v.from ? <input type="hidden" name="from" value={v.from} /> : null}
      {v.to ? <input type="hidden" name="to" value={v.to} /> : null}
      {v.msg ? <input type="hidden" name="msg" value={v.msg} /> : null}
      {v.risky ? <input type="hidden" name="risky" value="1" /> : null}
      {v.review ? <input type="hidden" name="review" value="ask" /> : null}

      <Popover
        anchor={button}
        host={host}
        open={open}
        onClose={() => setOpen(false)}
        minWidth={360}
        estimate={340}
        role="dialog"
        aria-label={tr("فلاتر أخرى", "More filters")}
        onKeyDown={(e) => {
          // A list or calendar opened from the panel closes first (it marks the key as used).
          if (e.key !== "Escape" || e.defaultPrevented) return;
          setOpen(false);
          button.current?.focus({ preventScroll: true });
        }}
      >
        <div ref={panel} tabIndex={-1} className="flex flex-col gap-3 p-4 outline-none">
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              {tr("من", "From")}
              <DateField value={v.from} onChange={(e) => set({ from: e.target.value })} className={fieldClass} lang={lang} />
            </label>
            <label className={label}>
              {tr("إلى", "To")}
              <DateField value={v.to} onChange={(e) => set({ to: e.target.value })} className={fieldClass} lang={lang} />
            </label>
          </div>
          <label className={label}>
            {tr("رسائل واتساب", "WhatsApp messages")}
            <Select value={v.msg} onChange={(e) => set({ msg: e.target.value })} className={fieldClass}>
              <option value="">{tr("الكل", "All")}</option>
              <option value="review_sent">{tr("التقييم تصيفط", "Review sent")}</option>
              <option value="offer_sent">{tr("العرض تصيفط", "Offer sent")}</option>
              <option value="cancel_nomsg">{tr("ملغية بلا رسالة", "Cancelled, no message")}</option>
            </Select>
          </label>
          <div>
            <label className={check}>
              <input type="checkbox" checked={v.risky} onChange={(e) => set({ risky: e.target.checked })} className="size-5 accent-ink" />
              {tr("المشبوهة فقط", "Suspicious only")}
            </label>
            <label className={check}>
              <input type="checkbox" checked={v.review} onChange={(e) => set({ review: e.target.checked })} className="size-5 accent-ink" />
              {tr("كيتسناو طلب التقييم", "Awaiting a review request")}
            </label>
          </div>
          <div className="flex items-center gap-2 border-t border-warm-200 pt-3">
            <button type="submit" form={formId} className={buttonClass({ variant: "dark", className: "flex-1" })}>
              {tr("تصفية", "Filter")}
            </button>
            {count ? (
              <button type="button" onClick={() => setV(NONE)} className={buttonClass({ variant: "ghost" })}>
                {tr("مسح", "Clear")}
              </button>
            ) : null}
          </div>
        </div>
      </Popover>
    </div>
  );
}
