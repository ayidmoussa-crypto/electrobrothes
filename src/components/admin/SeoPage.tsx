import { ArrowRight, ChevronDown, Search, X } from "lucide-react";
import Link from "next/link";
import { runSeoJobNow } from "@/app/actions/admin-seo";
import { buttonClass } from "@/components/ui/button";
import { db } from "@/lib/db";
import { contentChecks, dailyHistory, ensureScored, seoOverview, seoProductPage, type SeoColorFilter, type TechCheck } from "@/lib/seo-content/score";
import type { SeoDetail } from "@/lib/seo-content/service";
import { TIME_ZONE } from "@/lib/time";
import { adminTr } from "@/lib/admin-lang";
import { adminLocale } from "@/lib/admin-tr";
import { Suspense } from "react";
import { ActionForm } from "./ActionForm";
import { GoogleSearchCard } from "./GoogleSearchCard";
import { AreaChart } from "./AreaChart";
import { ScoreRing, SeoTable, TechChecksCard } from "./SeoDashboard";
import { SEO_CARD } from "./seo-style";
import { inputClass } from "./ui";

const STOPPED: Record<string, [ar: string, en: string]> = {
  budget: ["وصلنا للسقف الشهري", "monthly cap reached"],
  deadline: ["سالا الوقت", "out of time"],
  api_key: ["مفتاح Claude API ما خدامش", "Claude API key not working"],
};

/** The products list: everyone (by name), those with suggestions waiting, or the weakest first. */
export type SeoTab = "all" | "suggestions" | "weakest";
/** `all`: the whole list with search and pages (?all=1); otherwise the overview shows the first few. */
export type SeoQuery = { q: string; color: SeoColorFilter; tab: SeoTab; page: number; all: boolean };

/** Products shown on the overview before "see all". */
const PREVIEW = 7;

export function parseSeoQuery(sp: Record<string, string | string[] | undefined>): SeoQuery {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const color = one("color");
  const tab = one("tab");
  const page = Number(one("page"));
  return {
    q: one("q").trim().slice(0, 80),
    color: color === "green" || color === "orange" || color === "red" ? color : "all",
    tab: tab === "suggestions" || tab === "weakest" ? tab : "all",
    page: Number.isInteger(page) && page > 0 ? page : 1,
    all: one("all") === "1",
  };
}

const href = (query: SeoQuery, change: Partial<SeoQuery>) => {
  const next = { ...query, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.all) params.set("all", "1");
  if (next.q) params.set("q", next.q);
  if (next.color !== "all") params.set("color", next.color);
  if (next.tab !== "all") params.set("tab", next.tab);
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return `/admin/seo${text ? `?${text}` : ""}`;
};

/** One of the three counts beside the score: ink, or red when weak products exist. */
function CountBox({ label, value, link, alert = false }: { label: string; value: number; link: string; alert?: boolean }) {
  const red = alert && value > 0;
  return (
    <Link href={link} className={`flex min-h-24 flex-col justify-between rounded-2xl p-4 transition-colors ${red ? "bg-danger-soft hover:bg-danger-soft/70" : "bg-white ring-1 ring-warm-200 hover:bg-warm-100"}`}>
      <span className={`text-xs font-semibold ${red ? "text-danger" : "text-warm-600"}`}>{label}</span>
      <span className={`text-3xl leading-none font-extrabold tabular-nums ${red ? "text-danger" : "text-ink"}`}>{value}</span>
    </Link>
  );
}

export async function SeoPage({ query, openId, initialDetail, initialSiteChecks }: { query: SeoQuery; openId?: string; initialDetail?: SeoDetail; initialSiteChecks?: TechCheck[] }) {
  const { tr, lang } = await adminTr();
  const time = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
  const dayLabel = new Intl.DateTimeFormat(adminLocale(lang), { day: "numeric", month: "long", timeZone: "UTC" });
  await ensureScored();
  const list = {
    q: query.all ? query.q : "",
    color: query.all ? query.color : ("all" as const),
    sort: query.tab === "all" ? ("name" as const) : ("asc" as const),
    suggestions: query.tab === "suggestions",
    page: query.all ? query.page : 1,
    ...(query.all ? {} : { size: PREVIEW }),
  };
  const [overview, content, grid, lastRun, settings, pending] = await Promise.all([
    seoOverview(),
    contentChecks(lang),
    seoProductPage(list, lang),
    db.seoRun.findFirst({ orderBy: { startedAt: "desc" } }),
    db.settings.findUnique({ where: { id: 1 }, select: { seoAutoApply: true } }),
    db.seoSuggestion.count({ where: { status: "PENDING", product: { isActive: true } } }),
  ]);
  const history = await dailyHistory(overview);
  const verdict = overview.score >= 90 ? tr("ممتاز", "Excellent") : overview.score >= 80 ? tr("مزيان", "Good") : overview.score >= 50 ? tr("خاصو تحسين", "Needs work") : tr("ضعيف", "Weak");
  const tabs: { id: SeoTab; text: string }[] = [
    { id: "all", text: tr("الكل", "All") },
    { id: "suggestions", text: tr("فيهم اقتراحات", "With suggestions") },
    { id: "weakest", text: tr("الأضعف أولاً", "Weakest first") },
  ];
  const colorName: Record<Exclude<SeoColorFilter, "all">, string> = { green: tr("مزيانين", "Good"), orange: tr("خاصهم تحسين", "Need work"), red: tr("ضعاف", "Weak") };
  const on = settings?.seoAutoApply;

  const products = (
    <section aria-labelledby="seo-products" className={`${SEO_CARD} min-w-0 p-5 md:p-6 ${query.all ? "lg:col-span-2" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="seo-products" className="text-base font-extrabold text-ink">
          {tr("المنتجات", "Products")}
          {query.all ? <span className="font-semibold text-warm-600 tabular-nums"> · {grid.total}</span> : null}
        </h2>
        <nav aria-label={tr("ترتيب المنتجات", "Sort the products")} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-warm-100 p-1">
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={href(query, { tab: t.id })}
              aria-current={query.tab === t.id ? "page" : undefined}
              className={`inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${query.tab === t.id ? "bg-white text-ink shadow-sm" : "text-warm-700 hover:text-ink"}`}
            >
              {t.text}
            </Link>
          ))}
        </nav>
      </div>

      {query.all ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <form method="get" action="/admin/seo" className="flex min-w-0 flex-1 basis-64 items-center gap-2">
            <input type="hidden" name="all" value="1" />
            {query.color !== "all" ? <input type="hidden" name="color" value={query.color} /> : null}
            {query.tab !== "all" ? <input type="hidden" name="tab" value={query.tab} /> : null}
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">{tr("بحث فالمنتجات", "Search products")}</span>
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-warm-600" aria-hidden="true" />
              <input name="q" type="search" defaultValue={query.q} placeholder={tr("بحث بالاسم ولا الماركة", "Search by name or brand")} className={`${inputClass} ps-9`} />
            </label>
            <button type="submit" className={buttonClass({ variant: "dark" })}>
              {tr("بحث", "Search")}
            </button>
          </form>
          {query.color !== "all" ? (
            <Link href={href(query, { color: "all" })} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-3 text-xs font-semibold text-white">
              {colorName[query.color]}
              <X className="size-3.5" aria-label={tr("حيّد", "Remove")} />
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3">
        <SeoTable products={grid.products} openId={openId} initialDetail={initialDetail} />
      </div>

      {query.all ? (
        grid.pages > 1 ? (
          <nav aria-label={tr("الصفحات", "Pages")} className="mt-4 flex items-center justify-center gap-2 text-sm">
            {query.page > 1 ? (
              <Link href={href(query, { page: query.page - 1 })} className={buttonClass({ variant: "outline" })}>
                {tr("السابقة", "Previous")}
              </Link>
            ) : null}
            <span className="px-2 text-warm-600 tabular-nums">{tr(`${query.page} من ${grid.pages}`, `${query.page} of ${grid.pages}`)}</span>
            {query.page < grid.pages ? (
              <Link href={href(query, { page: query.page + 1 })} className={buttonClass({ variant: "outline" })}>
                {tr("التالية", "Next")}
              </Link>
            ) : null}
          </nav>
        ) : null
      ) : grid.total > grid.products.length ? (
        <Link href={href(query, { all: true })} className="mt-3 inline-flex min-h-10 items-center gap-1 rounded-lg text-sm font-semibold text-ink underline-offset-4 hover:underline">
          {tr(`شوف ${grid.total} منتج`, `See ${grid.total} products`)}
          <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Title, how the nightly run went, and the one yellow button. */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl md:text-4xl">{tr("السيو", "SEO")}</h1>
          <p className="mt-1 text-sm text-warm-600 tabular-nums">
            <span className={on ? undefined : "font-semibold text-danger"}>{on ? tr("التحسين الليلي خدام", "Nightly optimisation is on") : tr("التحسين الليلي مطفي", "Nightly optimisation is off")}</span>
            {lastRun ? (
              <>
                {" · "}
                {tr("آخر تشغيل", "Last run")} {time.format(lastRun.startedAt)}
                {lastRun.trigger === "nightly" ? "" : ` (${tr("يدوي", "by hand")})`}
                {" · "}
                {tr(`${lastRun.autoApplied} تبدلو`, `${lastRun.autoApplied} changed`)}
                {" · "}
                <span className={lastRun.failed ? "font-semibold text-danger" : undefined}>{tr(`${lastRun.failed} فشلو`, `${lastRun.failed} failed`)}</span>
                {lastRun.stoppedBy ? <span className="text-danger"> · {STOPPED[lastRun.stoppedBy] ? tr(...STOPPED[lastRun.stoppedBy]) : lastRun.stoppedBy}</span> : null}
              </>
            ) : (
              ` · ${tr("مازال ما تشغل", "Not run yet")}`
            )}
          </p>
        </div>
        <ActionForm action={runSeoJobNow} submitLabel={tr("شغّل التحسين دابا", "Run the optimisation now")} className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-warm-600">
            {tr("منتجات", "Products")}
            <input name="limit" type="number" min={1} max={20} defaultValue={2} required dir="ltr" className={`${inputClass} !w-16 text-center tabular-nums`} />
          </label>
        </ActionForm>
      </header>

      {/* 2. The shop's score, then the three counts; the score's history is one click away. */}
      <section aria-labelledby="seo-score" className={`${SEO_CARD} p-5 md:p-6`}>
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex items-center gap-5">
            <ScoreRing score={overview.score} size={112} label={tr("نقطة المتجر", "Shop score")} />
            <div className="min-w-0">
              <p id="seo-score" className="text-2xl font-extrabold text-ink">
                {verdict}
              </p>
              <p className="mt-1 text-sm text-warm-600 tabular-nums">{tr(`${overview.products} منتج ظاهر · ${pending} اقتراح باقي`, `${overview.products} visible products · ${pending} suggestions left`)}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <CountBox label={tr("مزيانين", "Good")} value={overview.green} link={href(query, { all: true, color: "green" })} />
            <CountBox label={tr("خاصهم تحسين", "Need work")} value={overview.orange} link={href(query, { all: true, color: "orange" })} />
            <CountBox label={tr("ضعاف", "Weak")} value={overview.red} link={href(query, { all: true, color: "red" })} alert />
          </div>
        </div>
        <details className="group mt-5 border-t border-warm-200 pt-4">
          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-lg text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {tr("شوف التفاصيل", "See the details")}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <p className="mt-2 text-sm text-warm-600 tabular-nums">{tr(`مجموع المشاكل فالمنتجات: ${overview.problems}`, `Problems across the products: ${overview.problems}`)}</p>
          {history.length >= 2 ? (
            <AreaChart plain className="mt-3" lang={lang} title={tr("تطور نقطة المتجر", "Shop score over time")} unit={tr("نقطة", "points")} data={history.map((d) => ({ key: d.day, label: dayLabel.format(new Date(`${d.day}T00:00:00Z`)), value: d.score }))} />
          ) : (
            <p className="mt-2 text-sm text-warm-600">{tr(`تطور النقطة بدا يتسجل اليوم بـ ${overview.score}. المخطط كيبان من اليوم الثاني.`, `Score tracking started today at ${overview.score}. The chart shows from the second day.`)}</p>
          )}
        </details>
      </section>

      {/* 3. Search Console: a red band while it is not connected, its figures once it is. Never holds up the page. */}
      <Suspense fallback={null}>
        <GoogleSearchCard />
      </Suspense>

      {/* 4. The checks and the products, side by side. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
        {query.all ? null : <TechChecksCard content={content} initial={initialSiteChecks} className={`${SEO_CARD} min-w-0 p-5 md:p-6`} />}
        {products}
      </div>
    </div>
  );
}
