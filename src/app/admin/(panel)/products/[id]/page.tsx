import { notFound } from "next/navigation";
import { saveSupportGuide } from "@/app/actions/admin-support";
import { ActionForm } from "@/components/admin/ActionForm";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { SUPPORT_GUIDE_MAX } from "@/lib/support/rules";
import { ExternalRatings } from "@/components/admin/ExternalRatings";
import { SeoPanel } from "@/components/admin/SeoPanel";
import { StockHistory } from "@/components/admin/StockHistory";
import { SEO_CARD } from "@/components/admin/seo-style";
import { requireAdmin } from "@/lib/admin";
import { adminTr } from "@/lib/admin-lang";
import { adminLocale } from "@/lib/admin-tr";
import { editorOptions, productForEditor, stockHistory } from "@/lib/admin-products";
import { db } from "@/lib/db";
import { editorTab } from "@/lib/product-tabs";
import { isStaleRating } from "@/lib/reviews/rules";
import { seoProductDetail } from "@/lib/seo-content/service";
import { TIME_ZONE } from "@/lib/time";
import { adminTitle } from "@/lib/admin-title";

export const generateMetadata = () => adminTitle("تعديل المنتج", "Edit product");


export default async function EditProduct({ params, searchParams }: PageProps<"/admin/products/[id]">) {
  const [, { tr, lang }] = await Promise.all([requireAdmin(), adminTr()]);
  const checkedDate = new Intl.DateTimeFormat(adminLocale(lang), { dateStyle: "medium", timeZone: TIME_ZONE });
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [product, options, history, seo, external, guide] = await Promise.all([
    productForEditor(id),
    editorOptions(lang),
    stockHistory(id),
    seoProductDetail(id, lang),
    db.externalRating.findMany({ where: { productId: id }, orderBy: [{ status: "asc" }, { source: "asc" }] }),
    db.product.findUnique({ where: { id }, select: { supportGuide: true } }),
  ]);
  if (!product || !seo) notFound();
  const missing = [
    ...seo.checks.ar.filter((c) => c.status !== "good").map((c) => ({ label: `${c.label} (${tr("العربية", "Arabic")}): ${c.hint}`, points: c.weight })),
    ...seo.checks.en.filter((c) => c.status !== "good").map((c) => ({ label: `${c.label} (English): ${c.hint}`, points: c.weight })),
  ];

  return (
    <ProductEditor
      initial={product}
      {...options}
      startTab={editorTab(sp.tab)}
      created={!!sp.created}
      seoScore={seo.score}
      seo={
        <div className="flex flex-col gap-4">
          <SeoPanel productId={id} score={seo.score} missing={missing} changes={seo.changes} />
          <ExternalRatings
            productId={id}
            rows={external.map((r) => ({
              id: r.id,
              source: r.source,
              url: r.url,
              rating: r.rating,
              ratingMax: r.ratingMax,
              ratingCount: r.ratingCount,
              summaryAr: r.summaryAr,
              summaryEn: r.summaryEn,
              status: r.status,
              lastChecked: checkedDate.format(r.lastCheckedAt),
              stale: isStaleRating(r.lastCheckedAt),
              suggestedByAi: r.suggestedByAi,
            }))}
          />
        </div>
      }
      stock={<StockHistory rows={history} lang={lang} />}
      notes={
        <section id="support-guide" className={`${SEO_CARD} scroll-mt-40 p-4 md:p-5`}>
          <h2 className="text-base">{tr("ملاحظات الدعم التقني (اختياري)", "Technical support notes (optional)")}</h2>
          <p className="mt-1 mb-3 text-sm text-warm-600">
            {tr(
              "ماشي ضروري: المساعد كيفهم المشكل وكيعطي الحلول بالمعرفة التقنية ديالو. إلا عندك تجربة خاصة مع هاد المنتوج (طريقة الفورمات ديالو، مشكل كيتعاود بزاف)، كتبها هنا وهو غادي يقدمها. ما كتبانش فالمتجر.",
              "Not required: the assistant understands the problem and suggests fixes from its own technical knowledge. If you have your own experience with this product (its reset method, a problem that keeps coming back), write it here and it will come first. Never shown in the shop.",
            )}
          </p>
          <ActionForm action={saveSupportGuide} submitLabel={tr("حفظ الملاحظات", "Save notes")} variant="dark">
            <input type="hidden" name="productId" value={id} />
            <label htmlFor="supportGuide" className="sr-only">
              {tr("دليل الأعطاب", "Troubleshooting notes")}
            </label>
            <textarea id="supportGuide" name="supportGuide" rows={6} maxLength={SUPPORT_GUIDE_MAX} defaultValue={guide?.supportGuide ?? ""} className="admin-field w-full rounded-lg px-3 py-2.5 text-base text-warm-800" />
          </ActionForm>
        </section>
      }
    />
  );
}
