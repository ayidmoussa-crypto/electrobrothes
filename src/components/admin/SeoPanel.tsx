"use client";

import { Brain, CircleAlert, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { generateSeoSuggestions, type SeoActionState } from "@/app/actions/admin-seo";
import { buttonClass } from "@/components/ui/button";
import type { ProductChanges } from "@/lib/seo-content/service";
import { useAdminTr } from "./AdminLang";
import { ScoreRing } from "./SeoDashboard";
import { ChangesTable } from "./SeoSuggestions";
import { FormMessage } from "./ui";

const box = "rounded-2xl bg-white ring-1 ring-warm-200";

/** The product page's SEO tab: score, the generate button, what is missing, and this product's changes. */
export function SeoPanel({ productId, score, missing, changes }: { productId: string; score: number; missing: { label: string; points: number }[]; changes: ProductChanges }) {
  const [state, setState] = useState<SeoActionState>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const { tr } = useAdminTr();

  const generate = () =>
    start(async () => {
      setState({});
      try {
        setState(await generateSeoSuggestions(productId));
        router.refresh();
      } catch {
        setState({ ok: false, message: tr("ما قدرناش نوصلو للسيرفر. عاود جرب.", "Could not reach the server. Try again.") });
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid items-start gap-4 @2xl:grid-cols-[1fr_1.7fr]">
        <div className={`${box} flex flex-col items-center gap-4 p-5`}>
          <ScoreRing score={score} size={112} label={tr("نقطة السيو", "SEO score")} />
          <button type="button" onClick={generate} disabled={pending} className={buttonClass({ variant: "outline", className: "w-full !px-3 !text-sm" })}>
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Brain className="size-4" aria-hidden="true" />}
            {tr("توليد بالذكاء الاصطناعي", "Generate with AI")}
          </button>
        </div>
        <div className={`${box} p-4`}>
          <h2 className="text-sm">{missing.length ? tr(`شنو ناقص (${missing.length})`, `What is missing (${missing.length})`) : tr("كلشي كامل", "All complete")}</h2>
          {missing.length ? (
            <ul className="mt-2 divide-y divide-warm-200 text-sm text-warm-800">
              {missing.map((m) => (
                <li key={m.label} className="flex items-start justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-start gap-2">
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
                    {m.label}
                  </span>
                  <b className="shrink-0 text-xs text-warm-600" dir="ltr">
                    +{m.points}
                  </b>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {changes.pending.length || changes.auto.length || changes.accepted.length ? (
        <div className={`${box} overflow-hidden`}>
          <ChangesTable product={changes} />
          <p className="border-t border-warm-200 bg-warm-50 px-3 py-1.5 text-xs text-warm-600">{tr("كل قبول ولا تراجع كيحدّث هاد الصفحة: احفظ تعديلاتك ديال المنتج قبل.", "Every accept or undo reloads this page: save your product edits first.")}</p>
        </div>
      ) : null}
    </div>
  );
}
