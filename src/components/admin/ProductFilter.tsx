"use client";

import { Check, ChevronDown, Package, Search } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Popover, panelHost } from "@/components/ui/Popover";
import { useAdminTr } from "./AdminLang";

/** A product that appears in orders: `key` is lib/admin-orders.ts productKey. */
export type ProductOption = { key: string; name: string; other: string; image: string | null; count: number; state: "shown" | "hidden" | "deleted" };

/**
 * The orders list's product filter: a box that opens a searchable list (photo, name, number of orders), where several
 * products can be ticked. It sends one `product` field per ticked product with its form, so the choice lives in the URL.
 */
export function ProductFilter({ options, defaultValue, className = "" }: { options: ProductOption[]; defaultValue: string[]; className?: string }) {
  const { tr } = useAdminTr();
  const uid = useId();
  const [picked, setPicked] = useState<string[]>(defaultValue);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [host, setHost] = useState<Element | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const fields = useRef<HTMLSpanElement>(null);

  const needle = query.trim().toLowerCase();
  const visible = options.filter((o) => !needle || o.name.toLowerCase().includes(needle) || o.other.toLowerCase().includes(needle));
  const names = new Map(options.map((o) => [o.key, o.name]));
  const summary = !picked.length ? tr("كل المنتجات", "All products") : picked.length === 1 ? (names.get(picked[0]) ?? picked[0].replace(/^n:/, "")) : tr(`${picked.length} منتجات`, `${picked.length} products`);

  // A reset of the form (none today, but cheap) puts back what the page was opened with.
  useEffect(() => {
    const form = fields.current?.closest("form");
    if (!form) return;
    const reset = () => setPicked(defaultValue);
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  useEffect(() => {
    if (open) document.getElementById(`${uid}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, uid]);

  const toggle = (key: string) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  const show = () => {
    setHost(panelHost(button.current));
    setQuery("");
    setActive(0);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (visible.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      // Enter ticks the highlighted product; it never submits the form from inside the list.
      e.preventDefault();
      if (visible[active]) toggle(visible[active].key);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        aria-label={`${tr("المنتج", "Product")}: ${summary}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        className={`${className} flex cursor-pointer items-center justify-between gap-2 text-start transition-colors hover:border-warm-300 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-300`}
      >
        <span className={`min-w-0 flex-1 truncate ${picked.length ? "" : "text-warm-500"}`}>{summary}</span>
        <ChevronDown className={`size-4 shrink-0 text-warm-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {/* What the form sends: one field per ticked product (?product=…&product=…). */}
      <span ref={fields} hidden>
        {picked.map((k) => (
          <input key={k} type="hidden" name="product" value={k} />
        ))}
      </span>

      <Popover anchor={button} host={host} open={open} onClose={() => setOpen(false)} minWidth={300} estimate={Math.min(options.length, 7) * 52 + 72} className="p-1.5">
        <div className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 bg-white p-1.5">
          <label className="relative block">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-warm-500" aria-hidden="true" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKey}
              aria-label={tr("قلّب على منتج", "Search a product")}
              aria-controls={`${uid}-list`}
              aria-activedescendant={visible[active] ? `${uid}-${active}` : undefined}
              placeholder={tr("قلّب على منتج…", "Search a product…")}
              autoComplete="off"
              className="min-h-10 w-full rounded-xl border border-warm-200 bg-warm-50 ps-9 pe-3 text-sm font-semibold text-ink placeholder:text-warm-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-300"
            />
          </label>
          {picked.length ? (
            <button type="button" onClick={() => setPicked([])} className="mt-1.5 min-h-8 rounded-lg px-2 text-xs font-semibold text-warm-700 underline underline-offset-4 hover:text-ink">
              {tr(`حيّد الاختيار (${picked.length})`, `Clear the choice (${picked.length})`)}
            </button>
          ) : null}
        </div>
        <ul id={`${uid}-list`} role="listbox" aria-multiselectable="true" aria-label={tr("المنتجات", "Products")} className="outline-none">
          {visible.length === 0 ? (
            <li role="presentation" className="px-3 py-4 text-center text-sm text-warm-500">
              {tr("ما كاين حتى منتج", "No product found")}
            </li>
          ) : null}
          {visible.map((o, i) => {
            const on = picked.includes(o.key);
            return (
              <li
                key={o.key}
                id={`${uid}-${i}`}
                role="option"
                aria-selected={on}
                // The search box keeps the focus: a press on a product must not take it away.
                onMouseDown={(e) => e.preventDefault()}
                onPointerEnter={() => setActive(i)}
                onClick={() => toggle(o.key)}
                className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-sm ${i === active ? "bg-warm-100" : ""}`}
              >
                <span className={`grid size-5 shrink-0 place-items-center rounded-md border-2 ${on ? "border-ink bg-ink text-white" : "border-warm-300 bg-white"}`} aria-hidden="true">
                  {on ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </span>
                <span className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-warm-100">
                  {o.image ? <Image src={o.image} alt="" fill sizes="36px" unoptimized className="object-contain p-0.5" /> : <Package className="size-4 text-warm-500" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{o.name}</span>
                  {o.state !== "shown" ? (
                    <span className="block text-xs text-warm-600">{o.state === "hidden" ? tr("ماشي معروض", "Not shown in the shop") : tr("تمسح من الكاتالوغ", "Deleted from the catalogue")}</span>
                  ) : null}
                </span>
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-warm-700 tabular-nums ring-1 ring-warm-200" title={tr(`${o.count} طلب`, `${o.count} orders`)}>
                  {o.count}
                </span>
              </li>
            );
          })}
        </ul>
      </Popover>
    </>
  );
}
