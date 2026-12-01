"use client";

import { useId, useState } from "react";
import { runCalculator } from "@/lib/assistant/formula";
import type { AssistantView } from "@/lib/assistant/views";
import { useAdminTr } from "./AdminLang";

// The figures, tables and calculators the assistant draws under a reply. Display only: nothing here talks to the server.

type Of<K extends AssistantView["kind"]> = Extract<AssistantView, { kind: K }>;

// fr-FR groups thousands with a space (60 000), the way Moroccan shops write amounts (see lib/money.ts).
const whole = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export function formatResult(v: number | null, format: "mad" | "number" | "percent") {
  if (v === null) return "—";
  if (format === "mad") return `${whole.format(Math.round(v))} DH`;
  if (format === "percent") return `${decimal.format(Math.round(v * 1000) / 10)}%`;
  return Math.abs(v) >= 100 ? whole.format(Math.round(v)) : decimal.format(v);
}

const TONE = { good: "text-success", bad: "text-danger", neutral: "text-ink" } as const;

function Frame({ title, note, children }: { title: string | null; note: string | null; children: React.ReactNode }) {
  return (
    <section className="mt-2 rounded-xl border border-warm-200 bg-white p-3" dir="auto">
      {title ? <h3 className="mb-2 text-sm font-extrabold text-ink">{title}</h3> : null}
      {children}
      {note ? <p className="mt-2 text-xs text-warm-500">{note}</p> : null}
    </section>
  );
}

function Stats({ view }: { view: Of<"stats"> }) {
  return (
    <Frame title={view.title} note={view.note}>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3">
        {view.items.map((s, i) => (
          <div key={i} className="min-w-0">
            <dt className="text-xs text-warm-600">{s.label}</dt>
            <dd className={`text-xl font-extrabold tabular-nums ${TONE[s.tone]}`} dir="auto">
              {s.value}
            </dd>
            {s.hint ? <dd className="text-xs text-warm-500">{s.hint}</dd> : null}
          </div>
        ))}
      </dl>
    </Frame>
  );
}

function Table({ view }: { view: Of<"table"> }) {
  return (
    <Frame title={view.title} note={view.note}>
      <div className="-mx-3 overflow-x-auto px-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-warm-200">
              {view.columns.map((c, i) => (
                <th key={i} scope="col" className="py-1.5 pe-3 text-start text-xs font-semibold whitespace-nowrap text-warm-600 last:pe-0">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r, i) => (
              <tr key={i} className="border-b border-warm-100 last:border-0">
                {r.map((cell, j) => (
                  <td key={j} dir="auto" className="py-1.5 pe-3 text-start text-warm-800 tabular-nums last:pe-0">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {view.total ? (
            <tfoot>
              <tr className="border-t-2 border-ink">
                {view.total.map((cell, j) => (
                  <td key={j} dir="auto" className="py-1.5 pe-3 text-start font-extrabold text-ink tabular-nums last:pe-0">
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </Frame>
  );
}

function Calculator({ view }: { view: Of<"calculator"> }) {
  const { tr } = useAdminTr();
  const id = useId();
  const [inputs, setInputs] = useState<Record<string, number>>(() => Object.fromEntries(view.fields.map((f) => [f.key, f.value])));
  const results = runCalculator(view, inputs);
  const set = (key: string, raw: string | number) => setInputs((v) => ({ ...v, [key]: Number(raw) }));
  const field = "min-h-11 w-full rounded-lg border border-warm-200 bg-warm-50 px-3 text-sm text-ink tabular-nums focus:border-yellow-700 focus:ring-2 focus:ring-yellow-300 focus:outline-none";

  return (
    <Frame title={view.title} note={view.note}>
      <div className="space-y-3">
        {view.fields.map((f) => {
          const fid = `${id}-${f.key}`;
          if (f.type === "choice")
            return (
              <fieldset key={f.key}>
                <legend className="mb-1 text-sm font-semibold text-warm-800">{f.label}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {(f.options ?? []).map((o) => {
                    const on = inputs[f.key] === o.value;
                    return (
                      <label key={o.label} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${on ? "border-ink bg-yellow-100 text-ink" : "border-warm-200 text-warm-800 hover:bg-warm-100"}`}>
                        <input type="radio" name={fid} checked={on} onChange={() => set(f.key, o.value)} className="accent-ink" />
                        {o.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          if (f.type === "percent")
            return (
              <div key={f.key}>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor={fid} className="text-sm font-semibold text-warm-800">
                    {f.label}
                  </label>
                  <span className="text-sm font-extrabold text-ink tabular-nums" dir="ltr">
                    {inputs[f.key]}%
                  </span>
                </div>
                <input
                  id={fid}
                  type="range"
                  min={f.min ?? 0}
                  max={f.max ?? 100}
                  step={f.step ?? 1}
                  value={inputs[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                  className="mt-1 h-6 w-full cursor-pointer accent-yellow-500"
                />
              </div>
            );
          return (
            <div key={f.key}>
              <label htmlFor={fid} className="mb-1 block text-sm font-semibold text-warm-800">
                {f.label}
              </label>
              <input
                id={fid}
                type="number"
                inputMode="decimal"
                dir="ltr"
                min={f.min ?? undefined}
                max={f.max ?? undefined}
                step={f.step ?? "any"}
                value={Number.isFinite(inputs[f.key]) ? inputs[f.key] : ""}
                onChange={(e) => set(f.key, e.target.value === "" ? NaN : e.target.value)}
                className={field}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-lg bg-warm-100 p-3" aria-live="polite">
        <p className="mb-2 text-xs font-semibold text-warm-600">{tr("النتيجة", "Result")}</p>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          {view.results.map((r) => {
            const v = results[r.key];
            return (
              <div key={r.key} className={r.highlight ? "col-span-2" : ""}>
                <dt className="text-xs text-warm-600">{r.label}</dt>
                <dd className={`font-extrabold tabular-nums ${r.highlight ? "text-2xl" : "text-base"} ${v !== null && v < 0 ? "text-danger" : "text-ink"}`}>
                  <span dir="ltr">{formatResult(v, r.format)}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </Frame>
  );
}

export function AssistantViews({ views }: { views: AssistantView[] }) {
  return views.map((v, i) => (v.kind === "stats" ? <Stats key={i} view={v} /> : v.kind === "table" ? <Table key={i} view={v} /> : <Calculator key={i} view={v} />));
}

/** What Claude sees of a view on later turns, so "explain that" still knows what was shown. */
export function viewNote(v: AssistantView) {
  if (v.kind === "stats") return `[shown: ${v.items.map((s) => `${s.label} ${s.value}`).join(", ").slice(0, 600)}]`;
  if (v.kind === "table") return `[shown table: ${v.title ?? v.columns.join(", ")}, ${v.rows.length} rows]`;
  return `[shown calculator: ${v.title ?? v.results.map((r) => r.label).join(", ")}]`;
}
