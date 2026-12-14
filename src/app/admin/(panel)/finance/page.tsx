import { DateField } from "@/components/ui/DateField";
import { Select } from "@/components/ui/Select";
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { addCapital, addExpense, deleteCapital, deleteExpense, markCodReceived } from "@/app/actions/admin-finance";
import { ActionForm } from "@/components/admin/ActionForm";
import { AdminDialog } from "@/components/admin/AdminDialog";
import { PeriodPicker } from "@/components/admin/PeriodPicker";
import { TrendChart } from "@/components/admin/finance/TrendChart";
import { SEO_CARD } from "@/components/admin/seo-style";
import { requireAdmin } from "@/lib/admin";
import { BUSINESS_CATEGORIES, BUSINESS_CATEGORIES_EN, categoryLabel, changePct, expectedFromCarrier, PERSONAL_CATEGORIES, PERSONAL_CATEGORIES_EN } from "@/lib/finance";
import { toFeeOrder } from "@/lib/finance-data";
import { financeMonths, financeTransfers } from "@/lib/finance-months";
import { carrierWatch, shares } from "@/lib/finance-overview";
import { financeCapital, financeLists, financePeriod } from "@/lib/finance-stats";
import { channelLabel } from "@/lib/attribution";
import { formatMAD } from "@/lib/money";
import { periodLabel, resolveAdminPeriod } from "@/lib/period";
import { adminTr, type AdminLang, type Tr } from "@/lib/admin-lang";
import { adminLocale } from "@/lib/admin-tr";
import { TIME_ZONE, toMoroccanInput } from "@/lib/time";
import { adminTitle } from "@/lib/admin-title";

export const generateMetadata = () => adminTitle("المالية", "Finance");

const shortFmt = new Intl.DateTimeFormat("fr-MA", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TIME_ZONE });
const dayMonth = new Intl.DateTimeFormat("fr-MA", { day: "2-digit", month: "2-digit", timeZone: TIME_ZONE });
/** The page's language helpers, handed to the small components below. */
type L = { tr: Tr; lang: AdminLang; mad: (v: number) => string; num: (v: number) => string };

// Same look as the SEO page: warm cards with a hairline on the white panel, white boxes inside them.
const card = `${SEO_CARD} min-w-0 p-5 md:p-6`;
const box = "rounded-2xl bg-white p-4 ring-1 ring-warm-200";
const field = "min-h-11 w-full rounded-lg border border-warm-200 bg-white px-3 text-base text-warm-800 placeholder:text-warm-400";
const th = "px-3 py-2.5 text-start text-xs font-semibold text-warm-600";
const td = "px-3 py-2.5 align-middle text-sm text-warm-800";
const label = "text-sm text-warm-600";
// A data mark in ink: drawn through the variable so the night theme's lighter "black chip" rule leaves it white.
const inkMark = "bg-[var(--color-ink)]";
/** "31%" kept in one piece inside Arabic text (otherwise it reads "%31"). */
const pct = (v: number) => `\u2066${v}%\u2069`;
// Slices of the sources ring, by rank: ink and warm greys (yellow stays for actions on this page).
const SLICES = [
  { stroke: "stroke-ink", dot: "bg-ink" },
  { stroke: "stroke-warm-400", dot: "bg-warm-400" },
  { stroke: "stroke-warm-700", dot: "bg-warm-700" },
  { stroke: "stroke-warm-200", dot: "bg-warm-200" },
  { stroke: "stroke-warm-500", dot: "bg-warm-500" },
];

/** "1. شحال ربحت؟" with the small yellow dot. */
function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2.5 text-xl font-extrabold text-ink md:text-2xl">
      <span className="size-2.5 shrink-0 rounded-full bg-yellow-500" aria-hidden="true" />
      {children}
    </h2>
  );
}

/** A whole-dirham figure on its own (the currency set beside it), with a true minus sign. */
const Figure = ({ v, l, className = "" }: { v: number; l: L; className?: string }) => (
  <span dir="ltr" className={`tabular-nums ${className}`}>
    {v < 0 ? "−" : ""}
    {l.num(Math.abs(v))}
  </span>
);

/** The big number with its currency: red when it is below zero. */
function Big({ v, l, size = "text-4xl md:text-5xl", unit = true }: { v: number; l: L; size?: string; unit?: boolean }) {
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${v < 0 ? "text-danger" : "text-ink"}`}>
      <Figure v={v} l={l} className={`${size} leading-none font-extrabold tracking-tight`} />
      {unit ? <span className="text-base font-semibold text-warm-600">{l.tr("د.م.", "MAD")}</span> : null}
    </p>
  );
}

/** Up in ink, down in red: "↓ 35% على الفترة اللي قبل". */
function Change({ pct: change, text }: { pct: number; text: string }) {
  const down = change < 0;
  const Icon = down ? ArrowDown : ArrowUp;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${down ? "bg-danger-soft text-danger" : "bg-warm-100 text-ink"}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {pct(Math.abs(change))} {text}
    </span>
  );
}

/** A small labelled value inside a card. */
function Cell({ name, children, className = "" }: { name: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-xs text-warm-600">{name}</p>
      <div className="mt-1 text-lg font-extrabold text-ink tabular-nums">{children}</div>
    </div>
  );
}

/** Four months of one figure, the last one marked in yellow, each month named with its value under the line. */
function Sparkline({ points, l }: { points: { key: number; name: string; value: number | null }[]; l: L }) {
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Points sit at the middle of their month's column, so each label is right under its point.
  const t = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (v: number) => (max === min ? 50 : 15 + ((max - v) / (max - min)) * 70);
  const drawn = points.flatMap((p, i) => (p.value === null ? [] : [[t(i), y(p.value)] as const]));
  const last = points.at(-1);
  return (
    <div className="mt-4">
      {drawn.length >= 2 ? (
        <div className="relative h-14" aria-hidden="true">
          {/* Drawn left to right, then turned around in Arabic so time runs the way the page reads. */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full rtl:-scale-x-100">
            <polyline points={drawn.map(([a, b]) => `${a},${b}`).join(" ")} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {last?.value != null ? (
            <span className="absolute size-3 -translate-y-1/2 rounded-full bg-yellow-500 ring-2 ring-ink ltr:-translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${t(points.length - 1)}%`, top: `${y(last.value)}%` }} />
          ) : null}
        </div>
      ) : null}
      <ol className="mt-2 grid text-center text-xs" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
        {points.map((p, i) => (
          <li key={p.key} className={i === points.length - 1 ? "font-bold text-ink" : "text-warm-600"}>
            {p.name} <span className="tabular-nums">{p.value === null ? "—" : l.num(p.value)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One line of a full account under "see the details". */
function Line({ l, name, value, minus, total, hint }: { l: L; name: string; value: number; minus?: boolean; total?: boolean; hint?: string }) {
  // Nothing to say about an empty line; the totals always stay.
  if (!value && !total) return null;
  return (
    <div className={`flex items-baseline justify-between gap-3 ${total ? "my-2 rounded-xl bg-warm-100 px-4 py-3 text-base font-extrabold" : "border-t border-warm-200 py-2.5"}`}>
      <dt className={total ? "text-ink" : "text-warm-600"}>
        {name}
        {hint ? <span className="block text-xs font-normal text-warm-600">{hint}</span> : null}
      </dt>
      <dd className={`shrink-0 tabular-nums ${value < 0 ? "text-danger" : "text-ink"}`}>
        {minus && value ? "− " : ""}
        {l.mad(value)}
      </dd>
    </div>
  );
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-warm-600">
      {name}
      {children}
    </label>
  );
}

function DeleteButton({ action, id, name }: { action: (fd: FormData) => Promise<void>; id: string; name: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" aria-label={name} className="grid size-11 cursor-pointer place-items-center rounded-lg text-warm-600 transition-colors hover:bg-warm-100 hover:text-danger">
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}

/** Revenue share of each channel the buyers came from, as a ring. */
function SourcesRing({ sources, l }: { sources: { channel: string; revenue: number; orders: number }[]; l: L }) {
  const { tr, lang } = l;
  const total = sources.reduce((s, x) => s + x.revenue, 0);
  if (!total) return <p className="py-10 text-center text-sm text-warm-600">{tr("ما تسلم حتى طلب فهاد الفترة.", "No order was delivered in this period.")}</p>;
  const R = 52;
  const C = 2 * Math.PI * R;
  // Five slices at most: the rest is grouped.
  const rest = sources.slice(4);
  const shown = rest.length > 1 ? [...sources.slice(0, 4), { channel: "REST", revenue: rest.reduce((s, x) => s + x.revenue, 0), orders: rest.reduce((s, x) => s + x.orders, 0) }] : sources;
  const name = (c: string) => (c === "REST" ? tr("الباقي", "Rest") : channelLabel(c || null, lang));
  const lens = shown.map((s) => (s.revenue / total) * C);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  const pct = (v: number) => Math.round((v / total) * 100);
  return (
    <div>
      <div className="relative mx-auto size-44">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="70" cy="70" r={R} fill="none" className="stroke-warm-100" strokeWidth="20" />
          {shown.map((s, i) => (
            <circle key={s.channel} cx="70" cy="70" r={R} fill="none" className={SLICES[i].stroke} strokeWidth="20" strokeDasharray={`${lens[i]} ${C - lens[i]}`} strokeDashoffset={-starts[i]} />
          ))}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <p className="text-3xl font-extrabold text-ink tabular-nums">{pct(shown[0].revenue)}%</p>
          <p className="max-w-24 text-xs text-warm-600">{name(shown[0].channel)}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        {shown.map((s, i) => (
          <li key={s.channel} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-warm-700">
              <span className={`size-2.5 shrink-0 rounded-full ${SLICES[i].dot}`} aria-hidden="true" />
              {name(s.channel)}
              <span className="text-xs text-warm-600 tabular-nums">({s.orders})</span>
            </span>
            <span className="font-bold text-ink tabular-nums">{pct(s.revenue)}%</span>
          </li>
        ))}
      </ul>
      <Link href="/admin/settings#tracking" className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink underline-offset-4 hover:underline">
        {tr("روابط التتبع لإنستغرام وتيك توك", "Tracking links for Instagram and TikTok")}
        <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      </Link>
    </div>
  );
}

export default async function FinancePage({ searchParams }: PageProps<"/admin/finance">) {
  const [, { tr, lang }, sp] = await Promise.all([requireAdmin(), adminTr(), searchParams]);
  const numFmt = new Intl.NumberFormat(lang === "ar" ? "fr-FR" : "en-US", { maximumFractionDigits: 0 });
  const l: L = { tr, lang, mad: (v: number) => formatMAD(v, lang), num: (v: number) => numFmt.format(v) };
  const { mad } = l;
  const dayFmt = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "medium", timeZone: TIME_ZONE });
  const monthFmt = new Intl.DateTimeFormat(lang === "ar" ? "ar-MA" : "en-GB", { month: "long", timeZone: "UTC" });
  const period = resolveAdminPeriod(sp);
  const span = periodLabel(period, lang);
  // "See the details" opens by itself when a link here points into it (?details=1#...).
  const openDetails = sp.details === "1";
  const detailsHref = (anchor: string) => `/admin/finance?${period.query}&details=1#${anchor}`;

  // Cached for two minutes and expired by any order, stock or money change (lib/finance-stats.ts, lib/finance-months.ts).
  const [{ profit: p, trend, sources, before }, c, { uncollected, expenses, capitalEntries, received }, months, transfers] = await Promise.all([
    financePeriod(period.from.getTime(), period.until.getTime(), period.days, period.prevFrom.getTime()),
    financeCapital(),
    financeLists(),
    financeMonths(period.until.getTime()),
    financeTransfers(),
  ]);

  const now = new Date();
  const today = toMoroccanInput(now, 10);
  const gaps = [
    p.gaps.unitsWithoutCost ? tr(`${p.gaps.unitsWithoutCost} قطعة مبيوعة بلا ثمن شراء: الربح الحقيقي أقل من الرقم اللي هنا. زيد ثمن الشراء فصفحة المنتج.`, `${p.gaps.unitsWithoutCost} sold units have no purchase price: the real profit is lower than shown. Add the purchase price on the product page.`) : null,
    p.gaps.deliveredWithoutFee ? tr(`${p.gaps.deliveredWithoutFee} طلب مسلَّم بلا رسوم توصيل. حدد ثمن التوصيل ديال المدينة فـ«المدن والتوصيل» ولا الرسوم فالطلب.`, `${p.gaps.deliveredWithoutFee} delivered orders have no delivery fee. Set the city's delivery price in “Cities & delivery” or the fee on the order.`) : null,
    c.gaps.unitsWithoutCost ? tr(`${c.gaps.unitsWithoutCost} قطعة فالمخزون بلا ثمن شراء: قيمة المخزون ناقصة.`, `${c.gaps.unitsWithoutCost} units in stock have no purchase price: the stock value is short.`) : null,
    c.gaps.movesWithoutCost ? tr(`${c.gaps.movesWithoutCost} قطعة دخلات للمخزون بلا ثمن شراء: الكاش ورأس المال ما كيحسبوش ثمنها.`, `${c.gaps.movesWithoutCost} units came into stock without a purchase price: cash and capital leave out their cost.`) : null,
    c.hiddenUnits ? tr(`${c.hiddenUnits} قطعة ديال منتجات مخبية من المتجر ما داخلاش فالحساب. إلا كان شي منتج مخبي وشريتيه بصح، ظهّرو باش يتحسب.`, `${c.hiddenUnits} units of products hidden from the shop are not counted. If you really bought a hidden product, show it so it counts.`) : null,
  ].filter((g): g is string => Boolean(g));

  // Every movement of money, newest first: carrier transfers, expenses, money put in or taken out.
  const moves = [
    ...received.map((o) => ({ id: `o${o.id}`, in: true, kind: tr("تحويل التوصيل", "Carrier transfer"), amount: o.codReceivedAmount ?? 0, at: o.codReceivedAt!, note: o.number, href: `/admin/orders/${o.id}` })),
    ...expenses.map((e) => ({ id: `e${e.id}`, in: false, kind: e.scope === "PERSONAL" ? tr("مصروف شخصي", "Personal expense") : tr("مصروف المشروع", "Business expense"), amount: e.amount, at: e.spentOn, note: [categoryLabel(e.scope, e.category, lang), e.note].filter(Boolean).join(" · "), href: undefined })),
    ...capitalEntries.map((e) => ({ id: `c${e.id}`, in: e.type === "INJECTION", kind: e.type === "INJECTION" ? tr("دخلت فلوس", "Money in") : tr("سحبت فلوس", "Money out"), amount: e.amount, at: e.occurredOn, note: e.note ?? "", href: undefined })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 6);

  const revenueChange = changePct(p.revenue, before.revenue);
  const netChange = before.netProfit > 0 ? changePct(p.netProfit, before.netProfit) : null;
  const insight = !p.deliveredCount
    ? tr(`ما تسلم حتى طلب فـ ${span}.`, `No order was delivered in ${span}.`)
    : revenueChange === null
      ? tr(`المبيعات المسلَّمة فـ ${span} هي ${mad(p.revenue)}، وما كاين حتى بيع فالفترة اللي قبلها باش نقارنو.`, `Delivered sales in ${span} are ${mad(p.revenue)}, with no sales in the period before to compare with.`)
      : tr(
          `المبيعات المسلَّمة فـ ${span} هي ${mad(p.revenue)}، ${revenueChange >= 0 ? "زايدة" : "ناقصة"} ب ${Math.abs(revenueChange)}% على نفس المدة اللي قبلها.`,
          `Delivered sales in ${span} are ${mad(p.revenue)}, ${revenueChange >= 0 ? "up" : "down"} ${Math.abs(revenueChange)}% on the same length of time before.`,
        );

  // The month cards: the month the period ends in, against the month before it.
  const [, , prev, cur] = months;
  const monthName = (from: number) => monthFmt.format(new Date(from));
  const thisMonth = new Date(cur.from).getUTCMonth() === now.getUTCMonth() && new Date(cur.from).getUTCFullYear() === now.getUTCFullYear();
  const curName = thisMonth ? tr("هاد الشهر", "this month") : monthName(cur.from);
  const prevIn = tr(`ف${monthName(prev.from)}`, `in ${monthName(prev.from)}`);
  const basketChange = cur.basket !== null && prev.basket !== null ? changePct(cur.basket, prev.basket) : null;
  const TARGET = 30;
  const SCALE = 40;
  const lowMargin = cur.margin !== null && cur.margin < 25;

  // Where the money sits: the bar's three parts, and whether the carrier's share needs following up.
  const [stockShare, transitShare, carrierShare] = shares([c.inventoryValue, c.goodsInTransit, c.owedByCarrier]);
  const watch = carrierWatch(c.owedByCarrier, c.inventoryValue, uncollected.map((o) => o.deliveredAt), now.getTime());
  const carrierFlag = watch.overStock
    ? tr("أكثر من المخزون كامل · تبّعها", "More than all your stock · follow it up")
    : watch.late
      ? tr(`${watch.late} تحويلات فاتو 7 أيام · تبّعها`, `${watch.late} transfers over 7 days late · follow them up`)
      : null;

  const expenseForms = [
    { scope: "BUSINESS", title: tr("مصروف ديال المشروع", "Business expense"), categories: lang === "en" ? BUSINESS_CATEGORIES_EN : BUSINESS_CATEGORIES, note: undefined },
    {
      scope: "PERSONAL",
      title: tr("مصروف ولا خسارة شخصية", "Personal expense or loss"),
      categories: lang === "en" ? PERSONAL_CATEGORIES_EN : PERSONAL_CATEGORIES,
      note: tr("ما كيدخلش فربح المشروع، ولكن كينقص من الكاش ومن نتيجة رأس المال.", "Not counted in business profit, but it lowers cash and the capital result."),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* 0. Title, the three questions, and the period. */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl md:text-4xl">{tr("المالية", "Finance")}</h1>
          <p className="mt-1 text-sm text-warm-600">{tr("ثلاث أسئلة: شحال ربحت، فين كاينين فلوسك، وفين مشات المصاريف.", "Three questions: how much you made, where your money is, and where the spending went.")}</p>
        </div>
        {/* Keyed by the period, so its panel starts closed after every choice. */}
        <PeriodPicker key={period.query} basePath="/admin/finance" preset={period.preset} firstDay={period.firstDay} lastDay={period.lastDay} today={today} lang={lang} label={tr("الفترة", "Period")} />
      </header>

      {gaps.length ? (
        <details className="group rounded-2xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm">
          <summary className="flex min-h-8 cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-1 text-danger [&::-webkit-details-marker]:hidden">
            <span>
              <b className="tabular-nums">{tr(`${gaps.length} ديال الأرقام ناقصة`, `${gaps.length} figures are missing`)}</b>
              {tr(" · الحساب تقريبي حتى تكملهم", " · the numbers are approximate until you fill them in")}
            </span>
            <span className="inline-flex items-center gap-1 font-bold">
              {tr("كمّلهم", "Fill them in")}
              <ArrowRight className="size-4 transition-transform group-open:rotate-90 rtl:-scale-x-100" aria-hidden="true" />
            </span>
          </summary>
          <ul className="mt-2 flex list-inside list-disc flex-col gap-1 text-warm-800">
            {gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* 1. How much did I make? */}
      <section aria-labelledby="q-profit" className="flex flex-col gap-4">
        <SectionTitle id="q-profit">{tr("1. شحال ربحت؟", "1. How much did I make?")}</SectionTitle>

        <div className={card}>
          <p className={label}>{tr(`صافي الربح · ${span}`, `Net profit · ${span}`)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Big v={p.netProfit} l={l} size="text-5xl md:text-[56px]" />
            {netChange !== null ? <Change pct={netChange} text={tr("على الفترة اللي قبل", "on the period before")} /> : null}
          </div>
          <dl className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl bg-white ring-1 ring-warm-200 md:grid-cols-4">
            {[
              { name: tr("المبيعات المسلّمة", "Delivered sales"), v: p.revenue, sign: "" },
              { name: tr("ثمن السلعة", "Cost of goods"), v: p.cogs, sign: "−" },
              // Whatever else stands between the sales and the net profit, so the four cells always add up.
              { name: tr("التوصيل والمصاريف", "Delivery and expenses"), v: p.revenue - p.cogs - p.netProfit, sign: "−" },
              { name: tr("= صافي الربح", "= Net profit"), v: p.netProfit, sign: "=" },
            ].map((x, i) => (
              <div key={x.name} className={`min-w-0 p-4 ${i % 2 ? "border-s border-warm-200" : ""} ${i > 1 ? "max-md:border-t" : ""} md:border-warm-200 ${i ? "md:border-s" : ""} ${x.sign === "=" ? "bg-warm-100" : ""} border-warm-200`}>
                <dt className="text-xs text-warm-600">{x.name}</dt>
                <dd className={`mt-1 text-lg font-extrabold md:text-xl ${x.sign === "−" ? "text-warm-600" : x.v < 0 ? "text-danger" : "text-ink"}`}>
                  {x.sign === "−" ? <span dir="ltr" className="tabular-nums">−{l.num(x.v)}</span> : <Figure v={x.v} l={l} />}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-3">
          {/* Average basket: this month against the one before, and the last four months. */}
          <div className={card}>
            <p className={label}>{tr(`متوسط السلة · ${curName}`, `Average basket · ${curName}`)}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {cur.basket === null ? <p className="text-4xl font-extrabold text-warm-400">—</p> : <Big v={cur.basket} l={l} />}
              {basketChange !== null ? <Change pct={basketChange} text={tr(`على ${monthName(prev.from)}`, `on ${monthName(prev.from)}`)} /> : null}
            </div>
            <Sparkline l={l} points={months.map((m) => ({ key: m.from, name: monthName(m.from), value: m.basket }))} />
          </div>

          {/* Margin after goods and delivery, on a 0–40% bar with the 30% target. */}
          <div className={card}>
            <p className={label}>{tr("هامش الربح · بعد السلعة والتوصيل", "Margin · after goods and delivery")}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {cur.margin === null ? (
                <p className="text-4xl leading-none font-extrabold text-warm-400">—</p>
              ) : (
                <p dir="ltr" className={`text-4xl leading-none font-extrabold tracking-tight tabular-nums md:text-5xl ${lowMargin ? "text-danger" : "text-ink"}`}>
                  {cur.margin}%
                </p>
              )}
              {cur.margin !== null && prev.margin !== null ? (
                <span className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${cur.margin < prev.margin ? "text-danger" : "text-ink"}`}>
                  {cur.margin < prev.margin ? <ArrowDown className="size-3.5" aria-hidden="true" /> : <ArrowUp className="size-3.5" aria-hidden="true" />}
                  {tr(`من ${pct(prev.margin)} ${prevIn}`, `from ${prev.margin}% ${prevIn}`)}
                </span>
              ) : prev.missing ? (
                <span className="text-xs font-semibold text-danger">{tr(`${monthName(prev.from)}: ناقص`, `${monthName(prev.from)}: missing`)}</span>
              ) : null}
            </div>
            {cur.missing ? <p className="mt-2 text-xs font-semibold text-danger">{tr("ناقص: كاينين قطع مبيوعة بلا ثمن الشرا", "Missing: units sold without a purchase price")}</p> : null}
            <div className="relative mt-5 h-2 rounded-full bg-warm-200" role="img" aria-label={tr(`الهامش ${cur.margin ?? "—"}% والهدف ${TARGET}%`, `Margin ${cur.margin ?? "—"}%, target ${TARGET}%`)}>
              <div className={`h-full rounded-full ${lowMargin ? "bg-danger" : inkMark}`} style={{ width: `${(Math.min(Math.max(cur.margin ?? 0, 0), SCALE) / SCALE) * 100}%` }} />
              <span className="absolute top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-full bg-yellow-500 ring-2 ring-warm-50 ltr:-translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${(TARGET / SCALE) * 100}%` }} />
            </div>
            <div className="relative mt-1.5 h-4 text-xs text-warm-600 tabular-nums" aria-hidden="true">
              <span className="absolute start-0">0%</span>
              <span className="absolute font-semibold text-ink ltr:-translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${(TARGET / SCALE) * 100}%` }}>
                {tr(`الهدف ${pct(TARGET)}`, `Target ${TARGET}%`)}
              </span>
              <span className="absolute end-0">{SCALE}%</span>
            </div>
            <p className="mt-4 text-sm text-warm-600">
              {tr("من بعد كل المصاريف: ", "After every expense: ")}
              <b className={`tabular-nums ${cur.netMargin !== null && cur.netMargin < 0 ? "text-danger" : "text-ink"}`}>{cur.netMargin === null ? tr("ناقص", "missing") : pct(cur.netMargin)}</b>
            </p>
          </div>

          {/* Each delivered order, over the chosen period. */}
          <div className={card}>
            <p className={label}>{tr("كل طلبية مسلّمة", "Each delivered order")}</p>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
              {p.perOrder === null ? <p className="text-4xl font-extrabold text-warm-400">—</p> : <Big v={p.perOrder} l={l} />}
              <span className="text-sm text-warm-600">{tr("ربح صافي", "net profit")}</span>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white p-3 ring-1 ring-warm-200">
                <Cell name={tr("مسلّمة", "Delivered")}>{p.deliveredCount}</Cell>
              </div>
              <div className={`rounded-xl p-3 ring-1 ${p.returnedCount ? "bg-danger-soft ring-danger/20" : "bg-white ring-warm-200"}`}>
                <Cell name={tr("راجعة", "Returned")}>
                  <span className={p.returnedCount ? "text-danger" : undefined}>{p.returnedCount}</span>
                </Cell>
              </div>
              <div className="rounded-xl bg-white p-3 ring-1 ring-warm-200">
                <Cell name={tr("إعلان/طلب", "Ads/order")}>{p.costPerDelivered === null ? "—" : <span className="whitespace-nowrap">{mad(p.costPerDelivered)}</span>}</Cell>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Where is my money? */}
      <section aria-labelledby="q-money" className="flex flex-col gap-4">
        <SectionTitle id="q-money">{tr("2. فين كاينين فلوسي؟", "2. Where is my money?")}</SectionTitle>
        <div className={card}>
          <p className={label}>{tr("رأس المال ديالك اليوم", "Your capital today")}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Big v={c.position} l={l} size="text-5xl md:text-[56px]" />
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${c.result < 0 ? "bg-danger-soft text-danger" : "bg-warm-100 text-ink"}`}>
              <span dir="ltr">
                {c.result < 0 ? "−" : "+"}
                {l.num(Math.abs(c.result))}
              </span>
              {c.result < 0 ? tr(" خسارة من البداية", " loss since the start") : tr(" ربح من البداية", " profit since the start")}
              {c.resultPct === null ? "" : ` · ${pct(Math.abs(c.resultPct))}`}
            </span>
          </div>

          {/* Stock, goods on the road and the carrier's money, each by its share; 2px of card between the parts. */}
          <div className="mt-6 flex h-3 gap-0.5 overflow-hidden rounded-full bg-warm-200" aria-hidden="true">
            <span className={`h-full ${inkMark}`} style={{ width: `${stockShare}%` }} />
            <span className="h-full bg-warm-400" style={{ width: `${transitShare}%` }} />
            <span className="h-full bg-yellow-500" style={{ width: `${carrierShare}%` }} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={box}>
              <p className="flex items-center gap-2 text-xs text-warm-600">
                <span className={`size-2.5 shrink-0 rounded-sm ${inkMark}`} aria-hidden="true" />
                {tr("السلعة فالمخزون", "Goods in stock")}
              </p>
              <p className="mt-1.5 text-xl font-extrabold text-ink">
                <Figure v={c.inventoryValue} l={l} />
              </p>
              <p className="mt-1 text-xs text-warm-600">{tr("بثمن الشرا", "At purchase price")}</p>
            </div>
            <div className={box}>
              <p className="flex items-center gap-2 text-xs text-warm-600">
                <span className="size-2.5 shrink-0 rounded-sm bg-warm-400" aria-hidden="true" />
                {tr("السلعة فالطريق", "Goods on the way")}
              </p>
              <p className="mt-1.5 text-xl font-extrabold text-ink">
                <Figure v={c.goodsInTransit} l={l} />
              </p>
              <p className="mt-1 text-xs text-warm-600 tabular-nums">
                {tr(`${l.num(c.goodsInTransit - c.goodsReturning)} خارجة · ${l.num(c.goodsReturning)} راجعة`, `${l.num(c.goodsInTransit - c.goodsReturning)} going out · ${l.num(c.goodsReturning)} coming back`)}
              </p>
            </div>
            <div className={carrierFlag ? "rounded-2xl bg-danger-soft/50 p-4 ring-1 ring-danger/30" : box}>
              <p className="flex items-center gap-2 text-xs text-warm-600">
                <span className="size-2.5 shrink-0 rounded-sm bg-yellow-500" aria-hidden="true" />
                {tr("عند شركة التوصيل", "Held by the carrier")}
              </p>
              <p className="mt-1.5 text-xl font-extrabold text-ink">
                <Figure v={c.owedByCarrier} l={l} />
              </p>
              {carrierFlag ? (
                <Link href={detailsHref("cod")} className="mt-1 block text-xs font-semibold text-danger underline-offset-4 hover:underline">
                  {carrierFlag}
                </Link>
              ) : (
                <p className="mt-1 text-xs text-warm-600">{tr(`${uncollected.length} طلب كيتسنى التحويل`, `${uncollected.length} orders awaiting transfer`)}</p>
              )}
            </div>
            <div className={box}>
              <p className="text-xs text-warm-600">{tr("الكاش", "Cash")}</p>
              <p className={`mt-1.5 text-xl font-extrabold ${c.cash < 0 ? "text-danger" : "text-ink"}`}>
                <Figure v={c.cash} l={l} />
              </p>
              <p className={`mt-1 text-xs ${c.cash < 0 ? "text-danger" : "text-warm-600"}`}>{c.cash < 0 ? tr("خرجو فلوس أكثر من اللي دخلو", "More money went out than came in") : tr("اللي دخل ناقص اللي خرج", "Money in less money out")}</p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Where did the spending go? */}
      <section aria-labelledby="q-spend" className="flex flex-col gap-4">
        <SectionTitle id="q-spend">{tr("3. فين مشات المصاريف؟", "3. Where did the spending go?")}</SectionTitle>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-ink">{tr("آخر المصاريف", "Latest expenses")}</h3>
              <AdminDialog
                variant="primary"
                className="min-h-10 px-4 text-sm"
                title={tr("زيد مصروف", "Add an expense")}
                label={
                  <>
                    <Plus className="size-4" aria-hidden="true" />
                    {tr("زيد مصروف", "Add an expense")}
                  </>
                }
              >
                <div className="flex flex-col gap-6">
                  {expenseForms.map((f) => (
                    <section key={f.scope}>
                      <h3 className="mb-3 text-sm font-extrabold text-ink">{f.title}</h3>
                      <ActionForm action={addExpense} submitLabel={tr("إضافة", "Add")}>
                        <input type="hidden" name="scope" value={f.scope} />
                        <div className="grid grid-cols-2 gap-3">
                          <Field name={tr("النوع", "Type")}>
                            <Select name="category" className={field}>
                              {Object.entries(f.categories).map(([k, name]) => (
                                <option key={k} value={k}>
                                  {name}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field name={tr("المبلغ (درهم)", "Amount (MAD)")}>
                            <input name="amount" type="number" min={1} required className={field} />
                          </Field>
                          <Field name={tr("التاريخ", "Date")}>
                            <DateField name="spentOn" required defaultValue={today} className={`${field} max-md:px-2! max-md:text-sm!`} lang={lang} />
                          </Field>
                          <Field name={tr("ملاحظة", "Note")}>
                            <input name="note" maxLength={200} className={field} />
                          </Field>
                        </div>
                      </ActionForm>
                      {f.note ? <p className="mt-2 text-xs text-warm-600">{f.note}</p> : null}
                    </section>
                  ))}
                </div>
              </AdminDialog>
            </div>
            {expenses.length ? (
              <ul className="mt-3 flex flex-col divide-y divide-warm-200 text-sm">
                {expenses.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{[categoryLabel(e.scope, e.category, lang), e.note].filter(Boolean).join(" · ")}</span>
                      <span className="mt-0.5 block text-xs text-warm-600 tabular-nums">
                        {dayMonth.format(e.spentOn)} · {e.scope === "PERSONAL" ? tr("شخصي", "Personal") : tr("المشروع", "Business")}
                      </span>
                    </span>
                    <span dir="ltr" className="shrink-0 font-bold text-ink tabular-nums">
                      −{l.num(e.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-warm-600">{tr("مازال ما تسجل حتى مصروف.", "No expense recorded yet.")}</p>
            )}
          </div>

          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-ink">{tr("آخر التحويلات من شركة التوصيل", "Latest carrier transfers")}</h3>
              <Link href={detailsHref("transfers")} className="inline-flex min-h-10 items-center text-sm font-semibold text-ink underline-offset-4 hover:underline">
                {tr("الكل", "All")}
              </Link>
            </div>
            {received.length ? (
              <ul className="mt-3 flex flex-col divide-y divide-warm-200 text-sm">
                {received.slice(0, 5).map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <Link href={`/admin/orders/${o.id}`} dir="ltr" className="block font-mono font-bold text-ink underline-offset-4 hover:underline">
                        {o.number}
                      </Link>
                      <span className="mt-0.5 block text-xs text-warm-600 tabular-nums">{o.codReceivedAt ? dayMonth.format(o.codReceivedAt) : "—"}</span>
                    </span>
                    <span dir="ltr" className="shrink-0 font-bold text-ink tabular-nums">
                      +{l.num(o.codReceivedAmount ?? 0)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-warm-600">{tr("مازال ما توصلتي بحتى تحويل.", "No transfer received yet.")}</p>
            )}
          </div>
        </div>
      </section>

      {/* 4. Everything else, one tap away: the charts, the full accounts, the carrier's list and the records. */}
      <details id="details" open={openDetails} className={`group scroll-mt-28 ${card}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-base font-extrabold text-ink [&::-webkit-details-marker]:hidden">
          {tr("شوف التفاصيل", "See the details")}
          <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>

        <div className="mt-4 flex flex-col gap-6">
          <p className="leading-relaxed text-warm-700">{insight}</p>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <section className={box} aria-labelledby="trend-sales-title">
              <h3 id="trend-sales-title" className="mb-3 text-base font-extrabold text-ink">
                {tr(`تطور المبيعات المسلَّمة · ${span}`, `Delivered sales · ${span}`)}
              </h3>
              <TrendChart data={trend} metric="revenue" label={tr("المبيعات المسلَّمة", "Delivered sales")} total={p.revenue} />
            </section>
            <section className={box} aria-labelledby="trend-net-title">
              <h3 id="trend-net-title" className="mb-3 text-base font-extrabold text-ink">
                {tr(`تطور صافي الربح · ${span}`, `Net profit · ${span}`)}
              </h3>
              <TrendChart data={trend} metric="net" label={tr("صافي الربح", "Net profit")} total={p.netProfit} />
            </section>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <section className={box} aria-labelledby="period-title">
              <h3 id="period-title" className="mb-2 text-base font-extrabold text-ink">
                {tr("أداء الفترة الحالية", "This period")}
              </h3>
              <dl className="flex flex-col divide-y divide-warm-200 text-sm">
                {[
                  { name: tr("المبيعات المسلَّمة", "Delivered sales"), value: mad(p.revenue) },
                  { name: tr("الربح الخام", "Gross profit"), value: mad(p.grossProfit) },
                  { name: tr("متوسط الصافي لكل طلب", "Average net per order"), value: p.perOrder === null ? "—" : mad(p.perOrder) },
                  { name: tr("الطلبات المسلَّمة", "Delivered orders"), value: String(p.deliveredCount) },
                  { name: tr("الطلبات الراجعة", "Returned orders"), value: String(p.returnedCount) },
                  { name: tr("الإعلان لكل طلب مسلَّم", "Ad cost per delivered order"), value: p.costPerDelivered === null ? "—" : mad(p.costPerDelivered) },
                ].map((r) => (
                  <div key={r.name} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-warm-700">{r.name}</dt>
                    <dd className="font-bold text-ink tabular-nums">{r.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className={box} aria-labelledby="sources-title">
              <h3 id="sources-title" className="mb-3 text-base font-extrabold text-ink">
                {tr("مصادر المبيعات", "Sales sources")}
              </h3>
              <SourcesRing sources={sources} l={l} />
            </section>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
            <section className={box} aria-labelledby="net-title">
              <h3 id="net-title" className="text-base font-extrabold text-ink">
                {tr(`حساب صافي الربح · ${span}`, `Net profit account · ${span}`)}
              </h3>
              <dl className="mt-2 text-sm">
                <Line l={l} name={tr("المبيعات المسلَّمة", "Delivered sales")} value={p.revenue} />
                <Line l={l} name={tr("تكلفة السلعة", "Cost of goods")} value={p.cogs} minus />
                <Line l={l} name={tr("رسوم التوصيل", "Delivery fees")} value={p.deliveryCost} minus hint={tr("ثمن المدينة على الطلبات اللي التوصيل فيها مجاني ولا خلصو الزبون.", "The city price on orders with free delivery or paid by the customer.")} />
                <Line l={l} name={tr("الربح الخام", "Gross profit")} value={p.grossProfit} total />
                <Line l={l} name={tr("رسوم الطرود الراجعة", "Returned parcel fees")} value={p.returnsCost} minus hint={tr("الطرد الراجع ما كتخلص عليه والو، والسلعة كترجع للمخزون. غير إلا كتبتي رسوم فالطلب.", "A returned parcel costs nothing and its goods go back to stock, unless you typed a fee on the order.")} />
                <Line l={l} name={tr("مصاريف المشروع", "Business expenses")} value={p.businessExpenses} minus />
                <Line l={l} name={tr("نقص فالمخزون", "Stock loss")} value={p.stockLoss} minus hint={tr("التعديلات بالناقص من صفحة المنتج.", "Downward corrections from the product page.")} />
                <Line l={l} name={tr("صافي الربح", "Net profit")} value={p.netProfit} total hint={p.margin === null ? undefined : tr(`الهامش ${p.margin}%`, `Margin ${p.margin}%`)} />
                <Line l={l} name={tr("مصاريفك الشخصية", "Your personal spending")} value={p.personalExpenses} minus />
                {p.personalExpenses ? <Line l={l} name={tr("اللي بقا بعد مصاريفك", "Left after your spending")} value={p.afterPersonal} total /> : null}
              </dl>
            </section>
            <section className={box} aria-labelledby="capital-title">
              <h3 id="capital-title" className="text-base font-extrabold text-ink">
                {tr("حساب رأس المال", "Capital account")}
              </h3>
              <dl className="mt-2 text-sm">
                <Line l={l} name={tr("الكاش", "Cash")} value={c.cash} hint={tr("اللي دخلتي + تحويلات التوصيل − المشتريات − كل المصاريف", "Money put in + carrier transfers − purchases − all expenses")} />
                <Line l={l} name={tr("السلعة فالمخزون", "Goods in stock")} value={c.inventoryValue} hint={tr("بثمن الشراء", "At purchase price")} />
                <Line l={l} name={tr("سلعة فالطريق", "Goods on the way")} value={c.goodsInTransit} hint={tr(`طلبات مأكدة ولا فالشحن، والسلعة المرفوضة اللي راجعة ليك (${mad(c.goodsReturning)}). بثمن الشراء.`, `Confirmed or shipping orders, and refused goods coming back to you (${mad(c.goodsReturning)}). At purchase price.`)} />
                <Line l={l} name={tr("فلوس عند شركة التوصيل", "Money held by the carrier")} value={c.owedByCarrier} hint={tr("طلبات تسلمات للزبون، والفلوس مازال ما حولتهاش ليك الشركة. بثمن البيع ناقص الرسوم.", "Orders delivered to the customer that the carrier has not paid you yet. Sale price minus fees.")} />
                <Line l={l} name={tr("المجموع اليوم", "Total today")} value={c.position} total />
                <Line l={l} name={tr("اللي استثمرتي", "Invested")} value={c.invested} hint={tr(`دخلتي ${mad(c.injections)} + سلعة البداية ${mad(c.openingStockValue)} − سحبتي ${mad(c.withdrawals)}`, `Put in ${mad(c.injections)} + opening stock ${mad(c.openingStockValue)} − taken out ${mad(c.withdrawals)}`)} />
                <Line l={l} name={c.result < 0 ? tr("الخسارة منذ البداية", "Loss since the start") : tr("الربح منذ البداية", "Profit since the start")} value={c.result} total hint={c.resultPct === null ? undefined : tr(`${c.resultPct}% من اللي استثمرتي، والمصاريف الشخصية محسوبة`, `${c.resultPct}% of what you invested, personal spending included`)} />
              </dl>
            </section>
          </div>

          <section id="cod" className={`${box} scroll-mt-28`} aria-labelledby="cod-title">
            <h3 id="cod-title" className="mb-3 text-base font-extrabold text-ink">
              {tr(`عند شركة التوصيل (${uncollected.length})`, `Held by the carrier (${uncollected.length})`)}
            </h3>
            {uncollected.length ? (
              <ActionForm action={markCodReceived} submitLabel={tr("توصلت بالطلبات المحددة", "Mark selected as received")} className="flex flex-col gap-3">
                <div className="overflow-x-auto rounded-2xl ring-1 ring-warm-200">
                  <table className="w-full min-w-[36rem]">
                    <thead className="bg-warm-100">
                      <tr>
                        <th className={th}>
                          <span className="sr-only">{tr("اختيار", "Select")}</span>
                        </th>
                        <th className={th}>{tr("الطلب", "Order")}</th>
                        <th className={th}>{tr("الزبون", "Customer")}</th>
                        <th className={th}>{tr("تسلّم", "Delivered")}</th>
                        <th className={th}>{tr("المنتظر", "Expected")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {uncollected.map((o) => (
                        <tr key={o.id} className="border-t border-warm-200 bg-white">
                          <td className={td}>
                            <input type="checkbox" name="orderId" value={o.id} aria-label={tr(`اختيار ${o.number}`, `Select ${o.number}`)} className="size-5 accent-ink" />
                          </td>
                          <td className={td}>
                            <Link href={`/admin/orders/${o.id}`} className="font-mono font-bold text-ink underline-offset-4 hover:underline" dir="ltr">
                              {o.number}
                            </Link>
                          </td>
                          <td className={td}>{o.customerName}</td>
                          <td className={`${td} text-warm-600`}>{o.deliveredAt ? dayFmt.format(o.deliveredAt) : "—"}</td>
                          <td className={`${td} font-bold tabular-nums`}>{mad(expectedFromCarrier(toFeeOrder(o)))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-warm-600">{tr("المنتظر هو المبلغ ناقص رسوم التوصيل. إلا توصلتي بمبلغ آخر، سجلو من صفحة الطلب.", "Expected is the amount minus the delivery fee. If you received another amount, record it on the order page.")}</p>
              </ActionForm>
            ) : (
              <p className="text-sm text-warm-600">{tr("ما كاين حتى طلب مسلَّم كيتسنى التحويل.", "No delivered order is waiting for a transfer.")}</p>
            )}
          </section>

          <section className={box} aria-labelledby="moves-title">
            <h3 id="moves-title" className="mb-3 text-base font-extrabold text-ink">
              {tr("أحدث المعاملات", "Latest transactions")}
            </h3>
            {moves.length ? (
              <div className="overflow-x-auto rounded-2xl ring-1 ring-warm-200">
                <table className="w-full min-w-[34rem]">
                  <thead className="bg-warm-100">
                    <tr>
                      <th className={th}>{tr("النوع", "Type")}</th>
                      <th className={th}>{tr("المبلغ", "Amount")}</th>
                      <th className={th}>{tr("التاريخ", "Date")}</th>
                      <th className={th}>{tr("ملاحظات", "Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moves.map((m) => (
                      <tr key={m.id} className="border-t border-warm-200 bg-white">
                        <td className={td}>
                          <span className="flex items-center gap-2">
                            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${m.in ? "bg-warm-100 text-ink" : "bg-danger-soft text-danger"}`}>
                              {m.in ? <ArrowUp className="size-3.5" aria-label={tr("داخل", "In")} /> : <ArrowDown className="size-3.5" aria-label={tr("خارج", "Out")} />}
                            </span>
                            {m.kind}
                          </span>
                        </td>
                        <td className={`${td} font-bold tabular-nums`}>
                          <span dir="ltr">{m.in ? "+" : "−"}</span>
                          {mad(m.amount)}
                        </td>
                        <td className={`${td} text-warm-600 tabular-nums`} dir="ltr">
                          {shortFmt.format(m.at)}
                        </td>
                        <td className={`${td} max-w-56 truncate text-warm-600`}>
                          {m.href ? (
                            <Link href={m.href} className="font-mono text-ink underline-offset-4 hover:underline" dir="ltr">
                              {m.note}
                            </Link>
                          ) : (
                            m.note || "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-warm-600">{tr("مازال ما كاين حتى معاملة: تحويلات التوصيل، المصاريف وحركات رأس المال كيبانو هنا.", "No transactions yet: carrier transfers, expenses and capital moves show here.")}</p>
            )}
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
            <section id="transfers" className={`${box} scroll-mt-28`} aria-labelledby="transfers-title">
              <h3 id="transfers-title" className="mb-2 text-base font-extrabold text-ink">
                {tr("التحويلات من شركة التوصيل", "Carrier transfers")}
              </h3>
              {transfers.length ? (
                <ul className="flex max-h-[28rem] flex-col divide-y divide-warm-200 overflow-y-auto text-sm">
                  {transfers.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="flex min-w-0 items-baseline gap-3">
                        <Link href={`/admin/orders/${o.id}`} dir="ltr" className="font-mono font-bold text-ink underline-offset-4 hover:underline">
                          {o.number}
                        </Link>
                        <span className="text-xs text-warm-600 tabular-nums">{o.codReceivedAt ? shortFmt.format(o.codReceivedAt) : "—"}</span>
                      </span>
                      <span dir="ltr" className="shrink-0 font-bold text-ink tabular-nums">
                        +{l.num(o.codReceivedAmount ?? 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-warm-600">{tr("مازال ما توصلتي بحتى تحويل.", "No transfer received yet.")}</p>
              )}
            </section>

            <section className={box} aria-labelledby="capital-form-title">
              <h3 id="capital-form-title" className="mb-3 text-base font-extrabold text-ink">
                {tr("حركة رأس المال", "Capital move")}
              </h3>
              <ActionForm action={addCapital} submitLabel={tr("إضافة", "Add")}>
                <Field name={tr("النوع", "Type")}>
                  <Select name="type" className={field}>
                    <option value="INJECTION">{tr("دخلت فلوس للمشروع", "Money put into the business")}</option>
                    <option value="WITHDRAWAL">{tr("سحبت فلوس من المشروع", "Money taken out of the business")}</option>
                  </Select>
                </Field>
                <Field name={tr("المبلغ (درهم)", "Amount (MAD)")}>
                  <input name="amount" type="number" min={1} required className={field} />
                </Field>
                <Field name={tr("التاريخ", "Date")}>
                  <DateField name="occurredOn" required defaultValue={today} className={field} lang={lang} />
                </Field>
                <Field name={tr("ملاحظة", "Note")}>
                  <input name="note" maxLength={200} className={field} />
                </Field>
              </ActionForm>
            </section>
          </div>

          <div id="records" className="grid scroll-mt-28 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
            <section className={box} aria-labelledby="expenses-title">
              <h3 id="expenses-title" className="mb-2 text-base font-extrabold text-ink">
                {tr("كل المصاريف", "All expenses")}
              </h3>
              {expenses.length ? (
                <ul className="flex flex-col divide-y divide-warm-200 text-sm">
                  {expenses.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">
                          {categoryLabel(e.scope, e.category, lang)}
                          <span className="ms-2 rounded-md bg-warm-100 px-1.5 py-0.5 text-xs font-normal text-warm-700">{e.scope === "PERSONAL" ? tr("شخصي", "Personal") : tr("المشروع", "Business")}</span>
                        </span>
                        <span className="block truncate text-xs text-warm-600">
                          {dayFmt.format(e.spentOn)}
                          {e.note ? ` · ${e.note}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <b className="text-ink tabular-nums">{mad(e.amount)}</b>
                        <DeleteButton action={deleteExpense} id={e.id} name={tr("حذف المصروف", "Delete expense")} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-warm-600">{tr("مازال ما تسجل حتى مصروف.", "No expense recorded yet.")}</p>
              )}
            </section>

            <section className={box} aria-labelledby="capital-moves-title">
              <h3 id="capital-moves-title" className="mb-2 text-base font-extrabold text-ink">
                {tr("حركات رأس المال", "Capital moves")}
              </h3>
              {capitalEntries.length ? (
                <ul className="flex flex-col divide-y divide-warm-200 text-sm">
                  {capitalEntries.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">{e.type === "INJECTION" ? tr("دخلت فلوس", "Money in") : tr("سحبت فلوس", "Money out")}</span>
                        <span className="block truncate text-xs text-warm-600">
                          {dayFmt.format(e.occurredOn)}
                          {e.note ? ` · ${e.note}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <b className="text-ink tabular-nums">
                          <span dir="ltr">{e.type === "INJECTION" ? "+" : "−"}</span>
                          {mad(e.amount)}
                        </b>
                        <DeleteButton action={deleteCapital} id={e.id} name={tr("حذف الحركة", "Delete move")} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-warm-600">{tr("سجل شحال دخلتي فالمشروع باش يتحسب رأس المال بالصح.", "Record how much you put into the business so capital is counted right.")}</p>
              )}
            </section>
          </div>
        </div>
      </details>
    </div>
  );
}
