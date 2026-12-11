"use client";

import { Select } from "@/components/ui/Select";
import { LoaderCircle, Store, Truck, UserCheck } from "lucide-react";
import { searchCustomers } from "@/app/actions/admin-customers";
import { customerSearchTerms, type PastCustomer } from "@/lib/customer-search";
import { formatMoroccanPhone } from "@/lib/phone";
import { CustomerPicker } from "./CustomerPicker";
import { OrderLinesPicker, type OrderLine, type PickVariant } from "./OrderLinesPicker";
import { useActionState, useState } from "react";
import { Undo2 } from "lucide-react";
import { looksLikeDetails, parsePastedCustomer } from "@/lib/smart-paste";
import { createOrderByHand, type ActionState } from "@/app/actions/admin-orders";
import { buttonClass } from "@/components/ui/button";
import { submitKeepingValues } from "@/lib/forms";
import { billedLines, MANUAL_SOURCES, MANUAL_SOURCES_EN, manualTotals, priceCut, START_AS, START_AS_EN, suggestedShipping, typedDiscount } from "@/lib/manual-order";
import { useAdminTr } from "./AdminLang";
import { formatMAD } from "@/lib/money";
import { OrderProfit } from "./OrderProfit";
import { ESTIMATED_DELIVERY, maxExtraDiscount } from "@/lib/finance";
import { FormMessage, inputClass, L, Panel } from "./ui";

type StartAs = keyof typeof START_AS;
const START_HINT: Record<StartAs, [ar: string, en: string]> = {
  NEW: ["كيبقى جديد حتى تأكدو مع الزبون. المخزون ما كيتقاسش.", "Stays new until you confirm it with the customer. Stock is not touched."],
  CONFIRMED: ["الزبون أكّد: كيدخل مؤكَّد ويُخصم من المخزون.", "The customer confirmed: it goes in confirmed and comes off the stock."],
  DELIVERED: ["الزبون خدا السلعة من المحل: كتتسجل مبيوعة، كتخرج من المخزون، بلا توصيل، والفلوس عندك.", "The customer took the goods at the shop: recorded as sold, off the stock, no delivery, and the money is yours."],
};

export type { PickVariant };
/** names: the Arabic and Latin spellings, so a pasted city is found in either. */
export type PickCity = { id: string; name: string; names: string[]; fee: number };

export function ManualOrderForm({
  variants,
  cities,
  freeThreshold,
  defaults,
  agent = false,
  shopSale = false,
}: {
  variants: PickVariant[];
  cities: PickCity[];
  freeThreshold: number;
  defaults: { name: string; phone: string };
  /** A confirmation agent: no "sold at the shop", which puts cash in the owner's hands. */
  agent?: boolean;
  /** Opens ready for a sale at the shop. */
  shopSale?: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createOrderByHand, {});
  const { tr, lang } = useAdminTr();
  const mad = (v: number) => formatMAD(v, lang);
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [cityId, setCityId] = useState("");
  const [extra, setExtra] = useState(0);
  // Follows the city and the free-delivery rule until the owner types an agreed fee.
  const [shippingTyped, setShippingTyped] = useState<number | null>(null);
  const [startAs, setStartAs] = useState<StartAs>(shopSale ? "DELIVERED" : "CONFIRMED");
  const inShop = startAs === "DELIVERED";
  // The customer fields, filled by hand or from a past buyer picked above them.
  const [name, setName] = useState(defaults.name);
  const [phone, setPhone] = useState(defaults.phone);
  const [address, setAddress] = useState("");
  const [picked, setPicked] = useState<PastCustomer | null>(null);
  // A phone typed by hand that belongs to a past buyer: offered once, never filled in behind the admin's back.
  const [known, setKnown] = useState<PastCustomer | null>(null);

  const fillFrom = (c: PastCustomer) => {
    setPicked(c);
    setKnown(null);
    setName(c.name);
    setPhone(c.phone.startsWith("+212") ? formatMoroccanPhone(c.phone) : c.phone);
    setAddress(c.address);
    // Only a city the shop still delivers to; otherwise the admin picks one.
    if (cities.some((x) => x.id === c.cityId)) setCityId(c.cityId);
  };
  const checkPhone = async (value = phone) => {
    const { digits } = customerSearchTerms(value);
    if (picked || digits.length < 9) return;
    const found = (await searchCustomers(value).catch(() => [])).find((c) => customerSearchTerms(c.phone).digits === digits);
    setKnown(found ?? null);
  };

  // Customer details pasted into the name field are split into the fields (lib/smart-paste.ts). A field already filled
  // by hand is never replaced: what does not fit goes to the notes. Undo puts everything back as it was, with the
  // pasted text in the name field as a plain paste would have left it.
  const [notes, setNotes] = useState("");
  const [flash, setFlash] = useState<string[]>([]);
  const [undo, setUndo] = useState<null | { phone: string; address: string; cityId: string; notes: string; raw: string }>(null);
  const flashClass = (field: string) => (flash.includes(field) ? "ring-3 ring-yellow-300 bg-yellow-50! transition-shadow" : "");
  const smartPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!looksLikeDetails(text)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const kept = el.value.slice(0, start) + el.value.slice(end);
    const p = parsePastedCustomer(text, cities);
    const extra: string[] = [];
    const filled: string[] = [];
    const label = (ar: string, en: string, v: string) => `${tr(ar, en)}: ${v}`;

    if (p.name) {
      if (kept.trim()) extra.push(label("الاسم", "Name", p.name));
      else {
        setName(p.name);
        filled.push("name");
      }
    }
    if (p.phone) {
      if (phone.trim() && customerSearchTerms(phone).digits !== customerSearchTerms(p.phone).digits) extra.push(label("الهاتف", "Phone", p.phone));
      else if (!phone.trim()) {
        setPhone(p.phone);
        setKnown(null);
        filled.push("phone");
        void checkPhone(p.phone);
      }
    }
    if (p.cityId && (!cityId || cityId === p.cityId)) {
      setCityId(p.cityId);
      filled.push("city");
    } else if (p.cityText && p.cityId !== cityId) extra.push(label("المدينة", "City", p.cityText));
    if (p.address) {
      if (inShop || address.trim()) extra.push(label("العنوان", "Address", p.address));
      else {
        setAddress(p.address);
        filled.push("address");
      }
    }
    const added = [p.notes, ...extra].filter(Boolean).join("\n");
    if (added) {
      setNotes((n) => (n.trim() ? `${n.trim()}\n${added}` : added).slice(0, 500));
      filled.push("notes");
    }
    setUndo({ phone, address, cityId, notes, raw: el.value.slice(0, start) + text + el.value.slice(end) });
    setFlash(filled);
    setTimeout(() => setFlash([]), 2500);
  };
  const undoPaste = () => {
    if (!undo) return;
    setName(undo.raw.slice(0, 80));
    setPhone(undo.phone);
    setAddress(undo.address);
    setCityId(undo.cityId);
    setNotes(undo.notes);
    setKnown(null);
    setFlash([]);
    setUndo(null);
  };

  // Prices lowered on the lines fill the discount on their own, next to what is typed there.
  const discount = priceCut(lines) + extra;
  const billed = billedLines(lines);
  const subtotal = billed.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const city = cities.find((c) => c.id === cityId);
  // Sold at the shop: nothing to deliver.
  const shipping = inShop ? 0 : (shippingTyped ?? (city && lines.length ? suggestedShipping(subtotal, discount, city.fee, freeThreshold) : 0));
  const totals = manualTotals(billed, shipping, discount);
  // The margin counts the carrier at the city's price, or at an estimate before a city is picked; a delivery typed by
  // hand stays as typed whatever the discount, otherwise it follows the free-delivery rule.
  const carrierPrice = city?.fee ?? ESTIMATED_DELIVERY;
  const shippingAt = (d: number) => (inShop ? 0 : (shippingTyped ?? (lines.length ? suggestedShipping(subtotal, d, carrierPrice, freeThreshold) : 0)));
  const marginItems = lines.map((l) => ({ unitCost: variants.find((v) => v.id === l.variantId)?.cost ?? null, quantity: l.qty }));
  const marginShipping = shippingAt(discount);
  const maxExtra = maxExtraDiscount({ subtotal, discount, shippingFor: shippingAt, carrierFee: inShop ? 0 : null, cityFee: carrierPrice, items: marginItems, inShop });

  const num = (s: string) => Math.max(0, Math.floor(Number(s) || 0));

  return (
    <form action={action} onSubmit={(e) => submitKeepingValues(e, action)} className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <input type="hidden" name="items" value={JSON.stringify(billed)} />
      <div className="flex flex-col gap-6">
        {agent ? null : (
          <fieldset>
            <legend className="sr-only">{tr("نوع الطلب", "Order type")}</legend>
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-warm-100 p-1">
              {[
                { shop: false, label: tr("طلب للتوصيل", "Order to deliver"), icon: Truck },
                { shop: true, label: tr("بيع فالمحل", "Shop sale"), icon: Store },
              ].map(({ shop, label, icon: Icon }) => (
                <label
                  key={label}
                  className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold text-warm-600 transition-colors has-checked:bg-yellow-500 has-checked:text-ink has-focus-visible:ring-3 has-focus-visible:ring-yellow-300"
                >
                  <input type="radio" name="orderType" checked={inShop === shop} onChange={() => setStartAs(shop ? "DELIVERED" : "CONFIRMED")} className="sr-only" />
                  <Icon className="size-4.5" aria-hidden="true" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {/* Who first, like a phone call: then what they want. Above the next card so its list of customers shows over it. */}
        <Panel title={tr("الزبون", "Customer")} className="relative z-20">
          <CustomerPicker picked={picked} onPick={fillFrom} onClear={() => setPicked(null)} />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <L label={tr("الاسم", "Name")}>
              <input name="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onPaste={smartPaste} className={`${inputClass} ${flashClass("name")}`} />
            </L>
            <L label={tr("الهاتف", "Phone")}>
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                required
                dir="ltr"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setKnown(null);
                }}
                onBlur={() => checkPhone()}
                className={`${inputClass} text-start ${flashClass("phone")}`}
              />
            </L>
            {undo ? (
              <div role="status" className="flex items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-sm text-success sm:col-span-2">
                <span className="flex-1 font-semibold">
                  {tr("تفرقو البيانات ✓", "Details split ✓")} <span className="font-normal text-warm-800">{tr("شوف واش كلشي فبلاصتو.", "Check each field.")}</span>
                </span>
                <button type="button" onClick={undoPaste} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 font-bold text-ink hover:bg-white/60">
                  <Undo2 className="size-4" aria-hidden="true" />
                  {tr("تراجع", "Undo")}
                </button>
              </div>
            ) : null}
            {known ? (
              <button
                type="button"
                onClick={() => fillFrom(known)}
                className="flex cursor-pointer items-center gap-2 rounded-xl bg-yellow-100 px-3 py-2.5 text-start text-sm text-yellow-900 transition-colors hover:bg-yellow-200 sm:col-span-2"
              >
                <UserCheck className="size-4.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {tr(`هاد الرقم ديال ${known.name} (${known.orders} طلب).`, `This number belongs to ${known.name} (${known.orders} orders).`)}{" "}
                  <b className="underline underline-offset-2">{tr("عمّر المعلومات ديالو", "Use their details")}</b>
                </span>
              </button>
            ) : null}
            <L label={tr("المدينة", "City")}>
              <Select name="cityId" required value={cityId} onChange={(e) => setCityId(e.target.value)} className={`${inputClass} ${flashClass("city")}`}>
                <option value="">{tr("اختر المدينة", "Pick the city")}</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </L>
            {inShop ? (
              <input type="hidden" name="source" value="OTHER" />
            ) : (
              <>
                <L label={tr("مصدر الطلب", "Order source")}>
                  <Select name="source" defaultValue="WHATSAPP" className={inputClass}>
                    {Object.entries(lang === "en" ? MANUAL_SOURCES_EN : MANUAL_SOURCES).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </L>
                <L label={tr("العنوان", "Address")} className="sm:col-span-2">
                  <input name="address" required maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} className={`${inputClass} ${flashClass("address")}`} />
                </L>
              </>
            )}
            <L label={tr("ملاحظات (اختياري)", "Notes (optional)")} className="sm:col-span-2">
              <textarea name="notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} py-2 ${flashClass("notes")}`} />
            </L>
          </div>
        </Panel>

        {/* Above the next card: glass cards each make their own layer, which would cover the search results. */}
        <Panel title={tr("المنتجات", "Products")} className="relative z-10">
          <OrderLinesPicker variants={variants} lines={lines} onChange={setLines} />
        </Panel>
      </div>

      <Panel title={tr("الملخص", "Summary")} className="h-fit lg:sticky lg:top-40">
        <div className={`grid gap-3 ${inShop ? "" : "grid-cols-2"}`}>
          <L label={tr("الخصم (درهم)", "Discount (MAD)")}>
            <input name="discount" type="number" min={0} value={discount || ""}
              placeholder="0"
              onChange={(e) => {
                const next = typedDiscount(lines, num(e.target.value));
                setLines(next.lines);
                setExtra(next.extra);
              }} className={inputClass} />
          </L>
          {inShop ? (
            <input type="hidden" name="shippingFee" value={0} />
          ) : (
            <L label={tr("التوصيل (درهم)", "Delivery (MAD)")}>
              <input name="shippingFee" type="number" min={0} value={shipping || ""} placeholder="0" onChange={(e) => setShippingTyped(num(e.target.value))} className={inputClass} />
            </L>
          )}
        </div>
        <dl className="mt-4 flex flex-col gap-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-warm-600">{tr("المجموع الفرعي", "Subtotal")}</dt>
            <dd>{mad(subtotal)}</dd>
          </div>
          <div className="mt-2 flex justify-between border-t border-warm-200 pt-2 text-base">
            <dt className="font-bold text-ink">{inShop ? tr("المبلغ اللي خلّص", "Amount paid") : tr("المبلغ عند الاستلام", "Cash on delivery")}</dt>
            <dd className="font-extrabold text-ink">{totals.total === null ? "—" : mad(totals.total)}</dd>
          </div>
        </dl>
        {totals.total === null ? <p className="mt-2 text-sm font-medium text-danger">{tr("الخصم أكبر من ثمن المنتجات.", "The discount is larger than the products' price.")}</p> : null}
        {!agent && lines.length && totals.total !== null ? (
          <OrderProfit
            inShop={inShop}
            estimated={!inShop && !city}
            maxExtra={maxExtra}
            order={{
              total: subtotal - discount + marginShipping,
              // Sold at the shop: no carrier at all.
              carrierFee: inShop ? 0 : null,
              shippingFee: marginShipping,
              cityFee: carrierPrice,
              items: marginItems,
            }}
          />
        ) : null}
        {inShop ? (
          <>
            <input type="hidden" name="startAs" value="DELIVERED" />
            <p className="mt-4 text-xs text-warm-600">{tr(...START_HINT.DELIVERED)}</p>
          </>
        ) : (
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-ink">{tr("حالة الطلب", "Order status")}</legend>
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-warm-100 p-1">
              {(Object.entries(lang === "en" ? START_AS_EN : START_AS) as [StartAs, string][]).filter(([value]) => value !== "DELIVERED").map(([value, label]) => (
                <label
                  key={value}
                  className="flex min-h-10 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-sm font-semibold text-warm-600 transition-colors has-checked:bg-white has-checked:text-ink has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-yellow-300"
                >
                  <input type="radio" name="startAs" value={value} checked={startAs === value} onChange={() => setStartAs(value)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-warm-600">{tr(...START_HINT[startAs])}</p>
          </fieldset>
        )}
        <button type="submit" disabled={pending || !lines.length || totals.total === null} className={buttonClass({ className: "mt-4 w-full" })}>
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
          {inShop ? tr("سجّل البيع", "Save sale") : tr("سجّل الطلب", "Save order")}
        </button>
        <div className="mt-3">
          <FormMessage state={state} />
        </div>
      </Panel>
    </form>
  );
}

