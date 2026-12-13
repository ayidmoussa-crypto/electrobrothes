"use client";

import { ArrowLeft, ArrowRight, ChevronLeft, CircleAlert, ExternalLink, ImageOff, ImagePlus, Link2, LoaderCircle, Plus, Save, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { deleteProduct, saveProduct, type ProductFormState } from "@/app/actions/admin-products";
import { buttonClass } from "@/components/ui/button";
import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { colorName } from "@/lib/color-names";
import { submitKeepingValues } from "@/lib/forms";
import { formatMAD } from "@/lib/money";
import { slugify, type ProductInput } from "@/lib/product-input";
import { EDITOR_TABS, type EditorTab } from "@/lib/product-tabs";
import { uploadImage } from "@/lib/upload-client";
import { ActionForm } from "./ActionForm";
import { useAdminTr } from "./AdminLang";
import { SEO_CARD } from "./seo-style";
import { FILTER_SPECS, KNOWN_SPECS, SpecPicker } from "./SpecPicker";
import { FormMessage } from "./ui";

type Option = { id: string; label: string };
type Variant = ProductInput["variants"][number];
type Spec = ProductInput["specs"][number];
type Img = ProductInput["images"][number];

// Phones keep 44px fields and 16px text (smaller text makes iOS zoom in); computers get the compact ones.
const input = "min-h-11 w-full min-w-0 admin-field rounded-lg px-3 text-base text-warm-800 md:min-h-10 md:text-sm";
const labelCls = "flex min-w-0 flex-col gap-1 text-xs font-semibold text-warm-600";
const iconBtn = "grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-warm-600 hover:bg-warm-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const box = "rounded-2xl bg-white ring-1 ring-warm-200";
// One colour per line once the card is wide enough; below that each colour is a small card with its labels.
const variantCols = "@3xl:grid-cols-[minmax(6rem,1.3fr)_4rem_4rem_minmax(6.5rem,1.5fr)_4.5rem_4.5rem_4.5rem_4.5rem_2rem] @3xl:gap-1.5";
const variantLabel = "@3xl:sr-only";
const FORM = "product-form";

const emptyVariant = (price: Variant["price"] = ""): Variant => ({
  sku: "",
  colorAr: "",
  colorEn: "",
  colorHex: "",
  storage: "",
  price,
  compareAtPrice: "",
  costPrice: "",
  stock: "0",
  stockBase: 0,
  lowStockAt: 3,
});
const num = (v: number | string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const shown = (url: string) => url.startsWith("https://") || url.startsWith("/");
// Starting value of the native colour picker: product swatch data (like the seed's colorHex), not a UI colour.
// eslint-disable-next-line no-restricted-syntax
const DEFAULT_SWATCH = "#111111";

function move<T>(list: T[], i: number, by: number) {
  const next = [...list];
  const [item] = next.splice(i, 1);
  next.splice(i + by, 0, item);
  return next;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm text-warm-800">
      {label}
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
        <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-yellow-300 ${checked ? "justify-end bg-[var(--color-ink)]" : "bg-warm-300"}`}>
          <span className="size-5 rounded-full bg-white" />
        </span>
      </span>
    </label>
  );
}

/**
 * The product page: the fields in four tabs on the wide side, and beside them the product as it looks in the shop
 * (pictures, price, what is switched on) with the save button. `seo`, `stock` and `notes` are the page's own panels,
 * each with its own forms: they sit under their tab, outside this form.
 */
export function ProductEditor({
  initial,
  categories,
  brands,
  uploadsEnabled,
  startTab = "info",
  created = false,
  seo,
  seoScore,
  stock,
  notes,
}: {
  initial: ProductInput;
  categories: Option[];
  brands: Option[];
  uploadsEnabled: boolean;
  startTab?: EditorTab;
  /** Just created: says so under the title. */
  created?: boolean;
  seo?: ReactNode;
  seoScore?: number;
  stock?: ReactNode;
  notes?: ReactNode;
}) {
  const [p, setP] = useState(initial);
  // After a save the server re-renders with fresh data (stock, its base, new colour ids): adopt it, so a
  // second save never re-applies the same stock change or re-creates a colour.
  const [loaded, setLoaded] = useState(initial);
  if (loaded !== initial) {
    setLoaded(initial);
    setP(initial);
  }
  const [tab, setTab] = useState<EditorTab>(startTab);
  const [slugTouched, setSlugTouched] = useState(!!initial.id);
  // Spec rows where "other spec" was picked and the owner types the key.
  const [customSpecs, setCustomSpecs] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState(0);
  const [editImage, setEditImage] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, {});
  const alert = useRef<HTMLDivElement>(null);
  const { tr, lang } = useAdminTr();

  // The save button can be far from the list of errors: bring the list into view.
  useEffect(() => {
    if (state.errors?.length) alert.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state]);

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => setP((prev) => ({ ...prev, [key]: value }));
  const setVariant = (i: number, patch: Partial<Variant>) => set("variants", p.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const setSpec = (i: number, patch: Partial<Spec>) => set("specs", p.specs.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const setImage = (i: number, patch: Partial<Img>) => set("images", p.images.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setUploadError(null);
    try {
      for (const file of [...files].slice(0, 6)) {
        const url = await uploadImage(file);
        setP((prev) => ({ ...prev, images: [...prev.images, { url: url, altAr: prev.nameAr, altEn: prev.nameEn }] }));
      }
    } catch {
      setUploadError(tr("فشل رفع الصورة. تحقق من إعدادات Cloudinary أو استعمل رابطاً.", "Image upload failed. Check the Cloudinary settings or use a link."));
    } finally {
      setUploading(false);
    }
  }

  const tabs: Record<EditorTab, { label: string; short: string; count?: number }> = {
    info: { label: tr("المعلومات", "Information"), short: tr("المعلومات", "Info") },
    colours: { label: tr("الألوان والأسعار", "Colours & prices"), short: tr("الألوان", "Colours"), count: p.variants.length },
    specs: { label: tr("المواصفات", "Specs"), short: tr("المواصفات", "Specs"), count: p.specs.length || undefined },
    seo: { label: tr("السيو", "SEO"), short: tr("السيو", "SEO"), count: seoScore },
  };
  const onTabKey = (e: KeyboardEvent) => {
    const last = EDITOR_TABS.length - 1;
    const at = EDITOR_TABS.indexOf(tab);
    // Arabic reads right to left, so the left arrow goes to the next tab.
    const forward = lang === "ar" ? "ArrowLeft" : "ArrowRight";
    const to = e.key === "Home" ? 0 : e.key === "End" ? last : e.key === forward ? (at + 1) % (last + 1) : e.key === "ArrowLeft" || e.key === "ArrowRight" ? (at + last) % (last + 1) : -1;
    if (to < 0) return;
    e.preventDefault();
    setTab(EDITOR_TABS[to]);
    document.getElementById(`editor-tab-${EDITOR_TABS[to]}`)?.focus();
  };
  const panel = (id: EditorTab) => ({ id: `editor-panel-${id}`, role: "tabpanel", "aria-labelledby": `editor-tab-${id}`, "data-tab": id, hidden: tab !== id });

  // A browser cannot point at an empty required field inside a hidden tab, and would refuse to save without a word:
  // open that tab first, then let the browser check as usual.
  const openInvalidTab = (e: MouseEvent<HTMLButtonElement>) => {
    const at = e.currentTarget.form?.querySelector("input:invalid, textarea:invalid")?.closest<HTMLElement>("[data-tab]")?.dataset.tab as EditorTab | undefined;
    if (at && at !== tab) flushSync(() => setTab(at));
  };
  const saveButton = (className: string) => (
    <button type="submit" form={FORM} disabled={pending} onClick={openInvalidTab} className={buttonClass({ size: "lg", className })}>
      {pending ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <Save className="size-5" aria-hidden="true" />}
      {tr("حفظ المنتج", "Save product")}
    </button>
  );

  const name = lang === "en" ? p.nameEn || p.nameAr : p.nameAr || p.nameEn;
  const at = Math.min(picked, p.images.length - 1);
  const image = p.images[at];
  const first = p.variants[0];
  const price = num(first.price);
  const before = num(first.compareAtPrice);
  const cost = first.costPrice !== "" ? first.costPrice : p.costPrice;
  const total = p.variants.reduce((s, v) => s + num(v.stock), 0);
  const ofDefault = p.variants.length > 1 ? tr(" (الافتراضي)", " (default)") : "";
  const summary = [
    { label: tr("الكمية الكلية", "Total quantity"), value: tr(`${total} قطعة`, `${total} units`) },
    { label: tr("البيع ناقص الشراء", "Sale minus purchase") + ofDefault, value: price && cost !== "" ? formatMAD(price - num(cost), lang) : "—" },
    { label: tr("التخفيض", "Discount") + ofDefault, value: price && before > price ? `⁦−${Math.round((1 - price / before) * 100)}%⁩` : "—" },
  ];

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <header>
          <p className="flex items-center gap-1.5 text-sm text-warm-600">
            <Link href="/admin/products" className="rounded-md underline-offset-4 hover:text-ink hover:underline">
              {tr("المنتجات", "Products")}
            </Link>
            <ChevronLeft className="size-4 ltr:rotate-180" aria-hidden="true" />
            {initial.id ? tr("تعديل", "Edit") : tr("إضافة", "New")}
          </p>
          <h1 className="mt-1 text-2xl break-words">{name || tr("منتج جديد", "New product")}</h1>
          {created ? <p className="mt-1 text-sm text-success">{tr("تم إنشاء المنتج بنجاح.", "Product created.")}</p> : null}
        </header>

        {state.errors?.length ? (
          <div ref={alert} role="alert" className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
            <p className="flex items-center gap-2 font-bold">
              <CircleAlert className="size-4" aria-hidden="true" />
              {state.message}
            </p>
            <ul className="mt-2 list-disc ps-6">
              {state.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : (
          <FormMessage state={state} />
        )}

        <div className={`${SEO_CARD} @container`}>
          <div role="tablist" aria-label={tr("أقسام المنتج", "Product sections")} onKeyDown={onTabKey} className="flex gap-1 rounded-t-[19px] border-b border-warm-200 bg-warm-100 p-1.5">
            {EDITOR_TABS.map((id) => {
              const on = id === tab;
              const t = tabs[id];
              return (
                <button
                  key={id}
                  id={`editor-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`editor-panel-${id}`}
                  aria-label={t.label}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setTab(id)}
                  className={`flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl px-1 text-xs font-bold transition-colors sm:text-sm md:min-h-10 ${on ? "bg-ink text-white" : "text-warm-600 hover:text-ink"}`}
                >
                  <span className="@2xl:hidden">{t.short}</span>
                  <span className="hidden @2xl:inline">{t.label}</span>
                  {t.count !== undefined ? <span className={`hidden rounded-full px-2 text-xs @md:inline ${on ? "bg-white text-ink" : "bg-warm-200 text-ink"}`}>{t.count}</span> : null}
                </button>
              );
            })}
          </div>

          <form id={FORM} action={action} onSubmit={(e) => submitKeepingValues(e, action)}>
            <input type="hidden" name="payload" value={JSON.stringify(p)} />

            <div {...panel("info")} className="p-4 md:p-5">
              <div className="grid gap-4 @xl:grid-cols-2">
                <label className={labelCls}>
                  {tr("الاسم بالعربية", "Name in Arabic")}
                  <input className={input} value={p.nameAr} onChange={(e) => set("nameAr", e.target.value)} required maxLength={160} />
                </label>
                <label className={labelCls}>
                  {tr("الاسم بالإنجليزية", "Name in English")}
                  <input
                    className={input}
                    dir="ltr"
                    value={p.nameEn}
                    onChange={(e) => {
                      set("nameEn", e.target.value);
                      if (!slugTouched) set("slug", slugify(e.target.value));
                    }}
                    required
                    maxLength={160}
                  />
                </label>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4 @2xl:grid-cols-[1.3fr_1.1fr_.8fr_1.7fr]">
                <label className={labelCls}>
                  {tr("القسم", "Category")}
                  <Select className={input} value={p.categoryId} onChange={(e) => set("categoryId", e.target.value)} required>
                    <option value="">{tr("اختر…", "Choose…")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className={labelCls}>
                  {tr("الماركة", "Brand")}
                  <Select className={input} value={p.brandId} onChange={(e) => set("brandId", e.target.value)} required>
                    <option value="">{tr("اختر…", "Choose…")}</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className={`${labelCls} max-@2xl:col-span-2`}>
                  {tr("الضمان (شهر)", "Warranty (months)")}
                  <input className={input} type="number" min={0} max={120} title={tr("0 = بلا ضمان", "0 = none")} value={String(p.warrantyMonths)} onChange={(e) => set("warrantyMonths", e.target.value)} />
                </label>
                <label className={`${labelCls} max-@2xl:col-span-2`}>
                  {tr("الرابط (slug)", "Link (slug)")}
                  <input
                    className={input}
                    dir="ltr"
                    value={p.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      set("slug", slugify(e.target.value));
                    }}
                    required
                  />
                </label>
              </div>
              <p className="mt-1 truncate text-end text-xs text-warm-600" dir="ltr">
                /products/{p.slug || "…"}
              </p>
              <div className="mt-3 grid gap-4 @xl:grid-cols-2">
                <label className={labelCls}>
                  {tr("الوصف بالعربية", "Description in Arabic")}
                  <textarea className={`${input} !min-h-44 py-2.5 leading-6 font-normal`} value={p.descriptionAr} onChange={(e) => set("descriptionAr", e.target.value)} maxLength={5000} />
                </label>
                <label className={labelCls}>
                  {tr("الوصف بالإنجليزية", "Description in English")}
                  <textarea className={`${input} !min-h-44 py-2.5 leading-6 font-normal`} dir="ltr" value={p.descriptionEn} onChange={(e) => set("descriptionEn", e.target.value)} maxLength={5000} />
                </label>
              </div>
            </div>

            <div {...panel("colours")} className="p-4 md:p-5">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <label className={labelCls}>
                  {tr("سعر الشراء (للمنتج)", "Purchase price (product)")}
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <input className={`${input} !w-36`} type="number" min={0} inputMode="numeric" placeholder={tr("بالدرهم", "In MAD")} value={String(p.costPrice ?? "")} onChange={(e) => set("costPrice", e.target.value)} />
                    <span className="font-normal">{tr("لا يظهر أبداً في المتجر.", "Never shown in the shop.")}</span>
                  </span>
                </label>
                <button type="button" className={buttonClass({ variant: "outline", className: "md:!min-h-10 !px-4 !text-sm" })} onClick={() => set("variants", [...p.variants, emptyVariant(p.variants[0]?.price ?? "")])}>
                  <Plus className="size-4" aria-hidden="true" />
                  {tr("إضافة لون", "Add colour")}
                </button>
              </div>

              <div className="@3xl:overflow-hidden @3xl:rounded-2xl @3xl:bg-white @3xl:ring-1 @3xl:ring-warm-200">
                {/* Column names once, above the rows; narrow screens read each field's own label. */}
                <div aria-hidden="true" className={`hidden border-b border-warm-200 bg-warm-100 px-3 py-2 text-xs font-semibold text-warm-600 @3xl:grid ${variantCols}`}>
                  <span>{tr("اللون", "Colour")}</span>
                  <span>{tr("الكمية", "Quantity")}</span>
                  <span>{tr("تنبيه عند", "Alert at")}</span>
                  <span>SKU</span>
                  <span>{tr("سعر البيع", "Sale price")}</span>
                  <span className="whitespace-nowrap">{tr("قبل التخفيض", "Before")}</span>
                  <span>{tr("شراء خاص", "Own cost")}</span>
                  <span>{tr("السعة", "Storage")}</span>
                </div>
                <ul className="flex flex-col gap-3 @3xl:gap-0 @3xl:divide-y @3xl:divide-warm-200">
                  {p.variants.map((v, i) => {
                    const low = num(v.stock) <= num(v.lowStockAt);
                    const changed = v.id ? num(v.stock) - v.stockBase : num(v.stock);
                    const field = `${input} @3xl:!px-2`;
                    return (
                      <li key={v.id ?? `new-${i}`} className="relative rounded-2xl bg-white p-3 ring-1 ring-warm-200 @3xl:rounded-none @3xl:ring-0">
                        <div className={`grid grid-cols-2 items-start gap-3 @lg:grid-cols-4 ${variantCols}`}>
                          {/* Only the swatch: its name (Arabic and English) is given by the server from the colour. */}
                          <div className="col-span-full flex min-w-0 items-center gap-2.5 pe-10 @3xl:col-span-1 @3xl:pe-0">
                            <label className="relative size-10 shrink-0 cursor-pointer overflow-hidden rounded-full border border-warm-300 bg-white focus-within:ring-3 focus-within:ring-yellow-300" title={tr("اختر اللون", "Pick the colour")}>
                              <span className="sr-only">{tr("اختر اللون", "Pick the colour")}</span>
                              <input type="color" className="absolute inset-0 size-full cursor-pointer opacity-0" value={v.colorHex || DEFAULT_SWATCH} onChange={(e) => setVariant(i, { colorHex: e.target.value })} />
                              <span className="pointer-events-none absolute inset-0 rounded-full" style={{ backgroundColor: v.colorHex || "transparent" }} aria-hidden="true" />
                              {!v.colorHex ? <Plus className="pointer-events-none absolute inset-0 m-auto size-4 text-warm-500" aria-hidden="true" /> : null}
                            </label>
                            <div className="min-w-0 text-xs text-warm-600">
                              <p className="text-sm font-bold text-ink">
                                {v.colorHex ? colorName(v.colorHex)[lang] : (lang === "en" ? v.colorEn : v.colorAr) || (p.variants.length === 1 ? tr("بدون لون", "No colour") : tr(`لون ${i + 1}`, `Colour ${i + 1}`))}
                              </p>
                              {i === 0 && p.variants.length > 1 ? <p>{tr("الافتراضي", "Default")}</p> : null}
                              {v.colorHex ? (
                                <button type="button" className="cursor-pointer underline hover:text-ink" onClick={() => setVariant(i, { colorHex: "" })}>
                                  {tr("بلا لون", "No colour")}
                                </button>
                              ) : v.colorAr ? (
                                <p>{tr("اسم قديم: اختر دائرة باش يتبدل.", "Old name: pick a swatch to replace it.")}</p>
                              ) : null}
                            </div>
                          </div>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("الكمية", "Quantity")}</span>
                            <input className={field} type="number" min={0} inputMode="numeric" value={String(v.stock)} onChange={(e) => setVariant(i, { stock: e.target.value })} />
                            <span className="flex flex-wrap gap-1">
                              {changed ? (
                                <span className={`text-xs font-semibold ${changed > 0 ? "text-success" : "text-danger"}`} dir="ltr">
                                  {changed > 0 ? `+${changed}` : changed}
                                </span>
                              ) : null}
                              {low ? (
                                <span className="rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning-text" title={tr("مخزون منخفض", "Low stock")}>
                                  {tr("قليل", "Low")}
                                </span>
                              ) : null}
                            </span>
                          </label>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("تنبيه عند", "Alert at")}</span>
                            <input className={field} type="number" min={0} inputMode="numeric" value={String(v.lowStockAt)} onChange={(e) => setVariant(i, { lowStockAt: e.target.value })} />
                          </label>
                          <label className={`${labelCls} col-span-2 @3xl:col-span-1`}>
                            <span className={variantLabel}>SKU</span>
                            <input className={field} dir="ltr" value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value })} />
                          </label>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("سعر البيع", "Sale price")}</span>
                            <input className={field} type="number" min={1} inputMode="numeric" value={String(v.price)} onChange={(e) => setVariant(i, { price: e.target.value })} />
                          </label>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("قبل التخفيض", "Before discount")}</span>
                            <input className={field} type="number" min={0} inputMode="numeric" placeholder="—" value={String(v.compareAtPrice ?? "")} onChange={(e) => setVariant(i, { compareAtPrice: e.target.value })} />
                          </label>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("سعر شراء خاص", "Own purchase price")}</span>
                            <input
                              className={field}
                              type="number"
                              min={0}
                              inputMode="numeric"
                              placeholder={p.costPrice !== "" ? String(p.costPrice) : "—"}
                              title={tr("فارغ = سعر الشراء ديال المنتج", "Empty = the product's purchase price")}
                              value={String(v.costPrice ?? "")}
                              onChange={(e) => setVariant(i, { costPrice: e.target.value })}
                            />
                          </label>
                          <label className={labelCls}>
                            <span className={variantLabel}>{tr("السعة (اختياري)", "Storage (optional)")}</span>
                            <input className={field} dir="ltr" placeholder="128GB" value={v.storage ?? ""} onChange={(e) => setVariant(i, { storage: e.target.value })} />
                          </label>
                          <button
                            type="button"
                            className={`${iconBtn} absolute end-2 top-3 @3xl:static @3xl:!w-8`}
                            disabled={p.variants.length === 1}
                            onClick={() => set("variants", p.variants.filter((_, j) => j !== i))}
                            aria-label={tr(`حذف ${v.colorAr || `اللون ${i + 1}`}`, `Delete ${v.colorEn || `colour ${i + 1}`}`)}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                        {/* A real loss lowers the profit; a mistaken entry only cancels units that never existed. */}
                        {v.id && changed < 0 ? (
                          <fieldset className="mt-3 rounded-xl bg-warm-50 p-3 ring-1 ring-warm-200">
                            <legend className="sr-only">{tr("علاش نقص المخزون؟", "Why is the stock going down?")}</legend>
                            <p className="mb-2 text-sm font-semibold text-ink">{tr(`علاش نقصتي ${-changed} قطعة؟`, `Why remove ${-changed} units?`)}</p>
                            <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
                              <label className="flex cursor-pointer items-start gap-2 text-sm text-warm-800">
                                <input type="radio" name={`stock-why-${i}`} checked={!v.stockMistake} onChange={() => setVariant(i, { stockMistake: false })} className="mt-1 size-4 accent-ink" />
                                <span>
                                  {tr("تخسرات، تهرسات ولا ضاعت", "Lost, broken or gone")}
                                  <span className="block text-xs text-warm-600">{tr("خسارة حقيقية: كتنقص من صافي الربح.", "A real loss: comes off the net profit.")}</span>
                                </span>
                              </label>
                              <label className="flex cursor-pointer items-start gap-2 text-sm text-warm-800">
                                <input type="radio" name={`stock-why-${i}`} checked={!!v.stockMistake} onChange={() => setVariant(i, { stockMistake: true })} className="mt-1 size-4 accent-ink" />
                                <span>
                                  {tr("غلطة فالإدخال، ماشي حقيقية", "Entered by mistake, never real")}
                                  <span className="block text-xs text-warm-600">{tr("ماشي خسارة: كتلغي السلعة الغالطة من رأس المال.", "Not a loss: cancels the wrong stock from the capital.")}</span>
                                </span>
                              </label>
                            </div>
                          </fieldset>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <dl className="mt-4 grid gap-3 @md:grid-cols-3">
                {summary.map((s) => (
                  <div key={s.label} className={`${box} flex items-baseline justify-between gap-2 px-4 py-3 @md:block`}>
                    <dt className="text-xs text-warm-600">{s.label}</dt>
                    <dd className="text-lg font-extrabold text-ink @md:mt-1">{s.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-warm-600">
                {tr(
                  "الكمية الكلية = مجموع كميات الألوان. منتج بدون ألوان: احتفظ بسطر واحد بلا لون. كل تغيير في الكمية يُسجَّل في سجل الحركات. الأسعار بالدرهم.",
                  "Total quantity = the sum of the colours. A product without colours keeps one line with no colour. Every quantity change is logged in the stock history. Prices in MAD.",
                )}
              </p>
            </div>

            <div {...panel("specs")} className="p-4 md:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-xs text-warm-600">{tr("الذاكرة والتخزين والشاشة والمعالج كيبانو كفلاتر فصفحات الأقسام: عمّر ليهم رقم الفلتر (8، 256، 6.1…).", "RAM, storage, screen and CPU show as filters on category pages: give them a filter number (8, 256, 6.1…).")}</p>
                <button type="button" className={buttonClass({ variant: "outline", className: "md:!min-h-10 !px-4 !text-sm" })} onClick={() => set("specs", [...p.specs, { key: "", valueAr: "", valueEn: "", numericValue: "" }])}>
                  <Plus className="size-4" aria-hidden="true" />
                  {tr("مواصفة جديدة", "New spec")}
                </button>
              </div>
              {p.specs.length ? (
                <>
                  {/* Column names once, above the rows (wide screens; phones read the placeholders). */}
                  <div aria-hidden="true" className="mb-1.5 hidden gap-2 px-1 text-xs font-semibold text-warm-600 @2xl:grid @2xl:grid-cols-[12rem_1fr_1fr_6rem_2.5rem]">
                    <span>{tr("المواصفة", "Spec")}</span>
                    <span>{tr("القيمة بالعربية", "Value in Arabic")}</span>
                    <span>{tr("القيمة بالإنجليزية", "Value in English")}</span>
                    <span>{tr("رقم الفلتر", "Filter number")}</span>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {p.specs.map((s, i) => {
                      const custom = customSpecs.has(i) || (s.key !== "" && !KNOWN_SPECS.has(s.key));
                      const filter = FILTER_SPECS.has(s.key);
                      return (
                        <li key={i} className="grid grid-cols-[1fr_1fr_2.5rem] gap-2 rounded-xl border border-warm-200 bg-white p-2 @2xl:grid-cols-[12rem_1fr_1fr_6rem_2.5rem] @2xl:items-start @2xl:border-0 @2xl:bg-transparent @2xl:p-0">
                          <div className="col-span-2 flex min-w-0 flex-col gap-1.5 @2xl:col-span-1">
                            <SpecPicker
                              value={s.key}
                              custom={custom}
                              onPick={(key) => {
                                setCustomSpecs((all) => new Set([...all].filter((j) => j !== i)));
                                setSpec(i, { key });
                              }}
                              onOther={() => {
                                setCustomSpecs((all) => new Set(all).add(i));
                                if (KNOWN_SPECS.has(s.key)) setSpec(i, { key: "" });
                              }}
                            />
                            {custom ? (
                              <input
                                className={input}
                                dir="ltr"
                                autoFocus={s.key === ""}
                                placeholder="weight"
                                value={s.key}
                                onChange={(e) => setSpec(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })}
                                aria-label={tr("اسم المواصفة بالإنجليزية (حروف صغيرة)", "Spec name in English (lower case)")}
                              />
                            ) : null}
                          </div>
                          <input className={`${input} order-2 md:!min-h-11 @2xl:order-none`} placeholder="8 جيجابايت" value={s.valueAr} onChange={(e) => setSpec(i, { valueAr: e.target.value })} aria-label={tr("القيمة بالعربية", "Value in Arabic")} />
                          <input className={`${input} order-2 col-span-2 md:!min-h-11 @2xl:order-none @2xl:col-span-1`} dir="ltr" placeholder="8 GB" value={s.valueEn} onChange={(e) => setSpec(i, { valueEn: e.target.value })} aria-label={tr("القيمة بالإنجليزية", "Value in English")} />
                          {/* Only the filter keys use a number; for the rest the field steps back (and leaves the narrow card). */}
                          <input
                            className={`${input} order-2 col-span-3 md:!min-h-11 @2xl:order-none @2xl:col-span-1 ${filter ? "" : `opacity-50 ${s.numericValue ? "" : "@max-2xl:hidden"}`}`}
                            type="number"
                            step="any"
                            placeholder={filter ? tr("رقم الفلتر", "Filter number") : "—"}
                            value={String(s.numericValue ?? "")}
                            onChange={(e) => setSpec(i, { numericValue: e.target.value })}
                            aria-label={tr("قيمة رقمية للفلاتر", "Number for the filters")}
                          />
                          <button
                            type="button"
                            className={iconBtn}
                            onClick={() => {
                              set("specs", p.specs.filter((_, j) => j !== i));
                              // Rows after this one move up by one: so do their "other spec" marks.
                              setCustomSpecs((all) => new Set([...all].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j))));
                            }}
                            aria-label={tr("حذف المواصفة", "Delete spec")}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p className="rounded-xl border border-dashed border-warm-300 p-6 text-center text-sm text-warm-600">{tr("ما كاين حتى مواصفة. زيد وحدة بالزر فوق.", "No specs yet. Add one with the button above.")}</p>
              )}
            </div>
          </form>

          {/* Outside the form: these panels carry their own forms. */}
          <div {...panel("seo")} className="p-4 md:p-5">
            {seo ?? <p className="rounded-xl border border-dashed border-warm-300 p-6 text-center text-sm text-warm-600">{tr("نقطة السيو وشنو ناقص كيبانو هنا من بعد ما تحفظ المنتج.", "The SEO score and what is missing show here once the product is saved.")}</p>}
          </div>
        </div>

        {stock ? <div hidden={tab !== "colours"}>{stock}</div> : null}
        {notes ? <div hidden={tab !== "specs"}>{notes}</div> : null}
        {initial.id ? (
          <section hidden={tab !== "info"} className={`${SEO_CARD} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-64">
                <h2 className="text-sm text-danger">{tr("حذف المنتج", "Delete product")}</h2>
                <p className="mt-1 text-xs text-warm-600">{tr("الطلبات السابقة تحتفظ بنسخة من الاسم والسعر. لإخفائه فقط، ألغِ خيار «ظاهر في المتجر».", "Past orders keep a copy of the name and price. To only hide it, switch off “Visible in the shop”.")}</p>
              </div>
              <ActionForm action={deleteProduct} submitLabel={tr("حذف نهائياً", "Delete for good")} variant="outline" confirm={tr("حذف هذا المنتج نهائياً؟ لا يمكن التراجع.", "Delete this product for good? This cannot be undone.")}>
                <input type="hidden" name="id" value={initial.id} />
              </ActionForm>
            </div>
          </section>
        ) : null}
      </div>

      {/* The product as the shop shows it. Stays in view beside the tabs on computers. */}
      <aside aria-label={tr("الصور والظهور", "Pictures and visibility")} className={`${SEO_CARD} min-w-0 p-4 lg:sticky lg:top-36`}>
        <div className="relative h-52 overflow-hidden rounded-2xl border border-warm-200 bg-white">
          {image && shown(image.url) ? (
            <Image src={image.url} alt="" fill sizes="300px" unoptimized className="object-contain p-2" />
          ) : (
            <span className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-sm text-warm-600">
              <ImageOff className="size-7 text-warm-400" aria-hidden="true" />
              {image ? tr("زيد رابط الصورة", "Add the picture's link") : tr("ما كاين حتى صورة", "No pictures yet")}
            </span>
          )}
          {at === 0 ? <span className="absolute start-2 top-2 rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-white">{tr("الرئيسية", "Main")}</span> : null}
        </div>

        <div className="mt-2 grid grid-cols-4 gap-2">
          {p.images.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPicked(i)}
              aria-pressed={i === at}
              aria-label={tr(`الصورة ${i + 1}`, `Picture ${i + 1}`)}
              className={`relative aspect-square cursor-pointer overflow-hidden rounded-xl bg-white ${i === at ? "ring-2 ring-[var(--color-ink)]" : "ring-1 ring-warm-200 hover:ring-warm-400"}`}
            >
              {shown(img.url) ? <Image src={img.url} alt="" fill sizes="70px" unoptimized className="object-contain p-1" /> : <Link2 className="absolute inset-0 m-auto size-5 text-warm-500" aria-hidden="true" />}
            </button>
          ))}
          {uploadsEnabled ? (
            <label title={tr("رفع صور", "Upload images")} className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-warm-400 text-warm-600 focus-within:ring-3 focus-within:ring-yellow-300 hover:border-[var(--color-ink)] hover:text-ink">
              {uploading ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-5" aria-hidden="true" />}
              <span className="sr-only">{tr("رفع صور", "Upload images")}</span>
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => upload(e.target.files)} disabled={uploading} />
            </label>
          ) : null}
          <button
            type="button"
            title={tr("إضافة رابط صورة", "Add image link")}
            aria-label={tr("إضافة رابط صورة", "Add image link")}
            onClick={() => {
              set("images", [...p.images, { url: "", altAr: p.nameAr, altEn: p.nameEn }]);
              setPicked(p.images.length);
              setEditImage(true);
            }}
            className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-warm-400 text-warm-600 hover:border-[var(--color-ink)] hover:text-ink"
          >
            <Link2 className="size-5" aria-hidden="true" />
          </button>
        </div>
        {!uploadsEnabled ? <p className="mt-2 text-xs text-warm-600">{tr("رفع الصور يتفعل عند إضافة مفاتيح Cloudinary في ملف .env. حالياً أضف روابط الصور.", "Uploads turn on once the Cloudinary keys are in the .env file. For now, add image links.")}</p> : null}
        {uploadError ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {uploadError}
          </p>
        ) : null}

        {image ? (
          <>
            <div className="mt-1 flex items-center">
              <button type="button" onClick={() => setEditImage((o) => !o)} aria-expanded={editImage} className="min-h-10 flex-1 cursor-pointer rounded-lg text-start text-xs font-semibold text-warm-600 underline underline-offset-4 hover:text-ink">
                {tr("وصف الصورة والرابط", "Picture text and link")}
              </button>
              <button
                type="button"
                className={iconBtn}
                disabled={at === 0}
                onClick={() => {
                  set("images", move(p.images, at, -1));
                  setPicked(at - 1);
                }}
                aria-label={tr("تقديم الصورة", "Move image earlier")}
                title={tr("تقديم الصورة", "Move image earlier")}
              >
                <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={iconBtn}
                disabled={at === p.images.length - 1}
                onClick={() => {
                  set("images", move(p.images, at, 1));
                  setPicked(at + 1);
                }}
                aria-label={tr("تأخير الصورة", "Move image later")}
                title={tr("تأخير الصورة", "Move image later")}
              >
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={iconBtn}
                onClick={() => {
                  set("images", p.images.filter((_, j) => j !== at));
                  setPicked(Math.max(0, at - 1));
                }}
                aria-label={tr("حذف الصورة", "Delete image")}
                title={tr("حذف الصورة", "Delete image")}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
            {editImage ? (
              <div className="mb-1 flex flex-col gap-2">
                <label className={labelCls}>
                  {tr("الوصف بالعربية", "Alt text in Arabic")}
                  <input className={input} value={image.altAr} maxLength={200} onChange={(e) => setImage(at, { altAr: e.target.value })} />
                </label>
                <label className={labelCls}>
                  {tr("الوصف بالإنجليزية", "Alt text in English")}
                  <input className={input} dir="ltr" value={image.altEn} maxLength={200} onChange={(e) => setImage(at, { altEn: e.target.value })} />
                </label>
                <label className={labelCls}>
                  {tr("رابط الصورة", "Picture link")}
                  <input className={input} dir="ltr" placeholder="https://res.cloudinary.com/…" value={image.url} maxLength={500} onChange={(e) => setImage(at, { url: e.target.value })} />
                </label>
              </div>
            ) : null}
          </>
        ) : null}

        <p className="mt-2 text-base font-bold break-words text-ink">{name || tr("اسم المنتج", "Product name")}</p>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-xl font-extrabold text-ink">{price ? formatMAD(price, lang) : "—"}</b>
          {before > price ? <s className="text-sm text-warm-500">{formatMAD(before, lang)}</s> : null}
        </p>

        <div className="my-3 border-y border-warm-200 py-2">
          <Toggle label={tr("ظاهر في المتجر", "Visible in the shop")} checked={p.isActive} onChange={(on) => set("isActive", on)} />
          <Toggle label={tr("منتج مميز (الواجهة)", "Featured (home page)")} checked={p.isFeatured} onChange={(on) => set("isFeatured", on)} />
          <Toggle label={tr("الأكثر مبيعاً", "Best seller")} checked={p.isBestSeller} onChange={(on) => set("isBestSeller", on)} />
          <label className={`${labelCls} mt-1 pb-1`} title={tr("يظهر عداد تنازلي في الصفحة الرئيسية حتى هذا التاريخ.", "A countdown shows on the home page until this date.")}>
            {tr("نهاية العرض المحدود (اختياري)", "Limited deal ends (optional)")}
            <DateField className={input} time lang={lang} value={p.dealEndsAt ?? ""} onChange={(e) => set("dealEndsAt", e.target.value)} />
          </label>
        </div>

        {/* On a short screen the button holds to the bottom edge while the card is taller than the window. */}
        <div className="z-10 bg-warm-50 max-lg:hidden lg:sticky lg:bottom-3">{saveButton("w-full !px-4")}</div>
        {initial.id ? (
          <a href={`/products/${initial.slug}`} target="_blank" className={buttonClass({ variant: "ghost", className: "mt-1 w-full !text-sm" })}>
            <ExternalLink className="size-4" aria-hidden="true" />
            {tr("عرض في المتجر", "View in shop")}
          </a>
        ) : null}
      </aside>

      {/* Phones: the save button stays in reach, above the panel's own bottom bar. */}
      <div className="admin-card sticky bottom-24 z-10 p-2 shadow-xl shadow-ink/30 lg:hidden">{saveButton("w-full")}</div>
    </div>
  );
}
