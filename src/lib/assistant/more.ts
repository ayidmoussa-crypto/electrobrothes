import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatMAD } from "@/lib/money";
import { ORDER_STATUSES } from "@/lib/order-rules";
import { changeOrderStatus, OrderTransitionError } from "@/lib/orders";
import { slugify } from "@/lib/product-input";
import { colorLabel, moveStock } from "@/lib/stock";
import { moroccanDate } from "@/lib/time";
import type { AssistantCard } from "./rules";
import { copyNames, couponProblem, ORDER_STATUS_AR } from "./rules";

// The assistant's wider reach: copying a product, a product's settings, removing a colour, an order's status and
// coupons. Same contract as actions.ts: propose* only files a PENDING row; apply* runs after the admin's "تأكيد".

export class MoreActionError extends Error {}

type Card = Pick<AssistantCard, "title" | "image" | "rows" | "warning" | "noUndo">;
type Ctx = { actor: string; model: string };
type Kind = "PRODUCT_COPY" | "PRODUCT_SETTINGS" | "COLOR_REMOVE" | "ORDER_STATUS" | "COUPON";

const id = z.string().min(1).max(40);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");
const NOTE = "عبر المساعد الذكي";

export const copyProposal = z.object({
  product_id: id,
  name_ar: z.string().trim().min(2).max(160).nullable(),
  name_en: z.string().trim().min(2).max(160).nullable(),
});

export const settingsProposal = z.object({
  product_id: id,
  visible: z.boolean().nullable(),
  featured: z.boolean().nullable(),
  best_seller: z.boolean().nullable(),
  category_id: id.nullable(),
  brand_id: id.nullable(),
  warranty_months: z.number().int().min(0).max(60).nullable(),
  deal_ends_on: day.nullable(),
  remove_deal: z.boolean(),
});

export const colorRemoveProposal = z.object({ variant_id: id, mistake: z.boolean() });

export const orderStatusProposal = z.object({ order_id: id, to: z.enum(ORDER_STATUSES), note: z.string().trim().max(300).nullable() });

export const couponProposal = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "letters, digits, - and _ only")
    .transform((s) => s.toUpperCase()),
  type: z.enum(["PERCENT", "FIXED"]),
  value: z.number().int().min(1).max(100_000),
  min_subtotal_mad: z.number().int().min(1).max(1_000_000).nullable(),
  max_uses: z.number().int().min(1).max(100_000).nullable(),
  starts_on: day.nullable(),
  expires_on: day.nullable(),
});

async function file(kind: Kind, summary: string, payload: object, card: Card, ctx: Ctx) {
  const row = await db.assistantAction.create({
    data: { kind, summary, payload: { ...payload, card } as unknown as Prisma.InputJsonValue, model: ctx.model, requestedBy: ctx.actor },
  });
  return { id: row.id, kind: row.kind, status: row.status, summary: row.summary, ...card } as AssistantCard;
}

const yesNo = (b: boolean) => (b ? "إيه" : "لا");
const endOfDay = (d: string) => moroccanDate(`${d}T23:59:00`);

// ───────── Proposals ─────────

export async function proposeCopy(input: z.infer<typeof copyProposal>, ctx: Ctx) {
  const p = await db.product.findUnique({
    where: { id: input.product_id },
    select: { nameAr: true, nameEn: true, images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } }, variants: { select: { colorAr: true, storage: true } } },
  });
  if (!p) throw new MoreActionError("product_id not found: search again");
  const names = copyNames(p, input);
  const colors = p.variants.map((v) => colorLabel(v)).filter(Boolean).join("، ");
  return file(
    "PRODUCT_COPY",
    `نسخة · ${names.nameAr}`,
    input,
    {
      title: "نسخة من منتج (مخفية)",
      image: p.images[0]?.url ?? null,
      rows: [
        { label: "من المنتج", value: p.nameAr },
        { label: "الاسم الجديد", value: names.nameAr },
        ...(colors ? [{ label: "الألوان", value: colors }] : []),
        { label: "المخزون", value: "0 فكل لون" },
        { label: "كيتنسخ", value: "الصور، الوصف، المواصفات، الأثمنة وسعر الشراء" },
        { label: "من بعد", value: "كيبقى مخفي حتى تعدلو وتظهرو" },
      ],
    },
    ctx,
  );
}

export async function proposeSettings(input: z.infer<typeof settingsProposal>, ctx: Ctx) {
  const p = await db.product.findUnique({
    where: { id: input.product_id },
    select: {
      nameAr: true,
      isActive: true,
      isFeatured: true,
      isBestSeller: true,
      warrantyMonths: true,
      dealEndsAt: true,
      category: { select: { nameAr: true } },
      brand: { select: { name: true } },
      images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      variants: { select: { price: true } },
    },
  });
  if (!p) throw new MoreActionError("product_id not found: search again");
  const [category, brand] = await Promise.all([
    input.category_id ? db.category.findUnique({ where: { id: input.category_id }, select: { nameAr: true } }) : null,
    input.brand_id ? db.brand.findUnique({ where: { id: input.brand_id }, select: { name: true } }) : null,
  ]);
  if (input.category_id && !category) throw new MoreActionError("category_id not found: call list_taxonomy");
  if (input.brand_id && !brand) throw new MoreActionError("brand_id not found: call list_taxonomy");
  if (input.visible && p.variants.some((v) => v.price <= 0)) throw new MoreActionError("this product has a colour with no selling price: set the price first with propose_product_update");
  if (input.deal_ends_on && endOfDay(input.deal_ends_on).getTime() < Date.now()) throw new MoreActionError("deal_ends_on is in the past");
  if (input.deal_ends_on && input.remove_deal) throw new MoreActionError("give deal_ends_on or remove_deal, not both");

  const rows: Card["rows"] = [{ label: "المنتج", value: p.nameAr }];
  if (input.visible !== null && input.visible !== p.isActive) rows.push({ label: "فالمتجر", value: input.visible ? "يبان للزبناء" : "يتخبى" });
  if (input.featured !== null && input.featured !== p.isFeatured) rows.push({ label: "مميز فالرئيسية", value: yesNo(input.featured) });
  if (input.best_seller !== null && input.best_seller !== p.isBestSeller) rows.push({ label: "الأكثر مبيعاً", value: yesNo(input.best_seller) });
  if (category) rows.push({ label: "القسم", value: `من ${p.category.nameAr} إلى ${category.nameAr}` });
  if (brand) rows.push({ label: "الماركة", value: `من ${p.brand.name} إلى ${brand.name}` });
  if (input.warranty_months !== null && input.warranty_months !== p.warrantyMonths) rows.push({ label: "الضمان", value: `من ${p.warrantyMonths} إلى ${input.warranty_months} شهر` });
  if (input.deal_ends_on) rows.push({ label: "عرض محدود حتى", value: input.deal_ends_on });
  if (input.remove_deal && p.dealEndsAt) rows.push({ label: "العرض المحدود", value: "يتحيد" });
  if (rows.length === 1) throw new MoreActionError("nothing to change: every value is already like that");
  return file("PRODUCT_SETTINGS", `إعدادات · ${p.nameAr}`, input, { title: "إعدادات منتج", image: p.images[0]?.url ?? null, rows }, ctx);
}

export async function proposeColorRemove(input: z.infer<typeof colorRemoveProposal>, ctx: Ctx) {
  const v = await db.variant.findUnique({
    where: { id: input.variant_id },
    select: { colorAr: true, storage: true, stock: true, product: { select: { nameAr: true, _count: { select: { variants: true } }, images: { take: 1, select: { url: true } } } } },
  });
  if (!v) throw new MoreActionError("variant_id not found: search again");
  if (v.product._count.variants < 2) throw new MoreActionError("this is the product's only option: a product needs at least one; hide the product instead");
  return file(
    "COLOR_REMOVE",
    `حذف لون · ${v.product.nameAr} · ${colorLabel(v) || "بدون لون"}`,
    input,
    {
      title: "حذف لون",
      image: v.product.images[0]?.url ?? null,
      noUndo: true,
      rows: [
        { label: "المنتج", value: v.product.nameAr },
        { label: "اللون", value: colorLabel(v) || "بدون لون" },
        ...(v.stock > 0 ? [{ label: "المخزون اللي غادي يتحيد", value: `${v.stock} · ${input.mistake ? "غلطة فالإدخال: ماشي خسارة" : "خسارة كتنقص من الربح"}` }] : []),
        { label: "انتباه", value: "ما كاينش تراجع: الطلبيات القديمة كتبقى كيف ما هي" },
      ],
    },
    ctx,
  );
}

export async function proposeOrderStatus(input: z.infer<typeof orderStatusProposal>, ctx: Ctx) {
  const o = await db.order.findUnique({ where: { id: input.order_id }, select: { number: true, status: true, customerName: true, cityName: true, total: true } });
  if (!o) throw new MoreActionError("order_id not found: call find_orders");
  if (o.status === input.to) throw new MoreActionError(`the order is already ${o.status}`);
  return file(
    "ORDER_STATUS",
    `طلبية ${o.number} · ${ORDER_STATUS_AR[o.status]} ← ${ORDER_STATUS_AR[input.to]}`,
    input,
    {
      title: "تبديل حالة طلبية",
      image: null,
      noUndo: true,
      rows: [
        { label: "الطلبية", value: o.number },
        { label: "الزبون", value: `${o.customerName} · ${o.cityName}` },
        { label: "المبلغ", value: formatMAD(o.total, "ar") },
        { label: "الحالة", value: `من ${ORDER_STATUS_AR[o.status]} إلى ${ORDER_STATUS_AR[input.to]}` },
        ...(input.note ? [{ label: "ملاحظة", value: input.note }] : []),
        { label: "المخزون", value: "كيتبدل بوحدو بحال فصفحة الطلبيات" },
      ],
    },
    ctx,
  );
}

export async function proposeCoupon(input: z.infer<typeof couponProposal>, ctx: Ctx) {
  const problem = couponProblem(input);
  if (problem) throw new MoreActionError(problem);
  if (await db.coupon.findUnique({ where: { code: input.code }, select: { id: true } })) throw new MoreActionError(`the code ${input.code} already exists: pick another`);
  return file(
    "COUPON",
    `كوبون ${input.code}`,
    input,
    {
      title: "كوبون جديد",
      image: null,
      rows: [
        { label: "الكود", value: input.code },
        { label: "التخفيض", value: input.type === "PERCENT" ? `${input.value}%` : formatMAD(input.value, "ar") },
        ...(input.min_subtotal_mad ? [{ label: "أقل مبلغ للطلبية", value: formatMAD(input.min_subtotal_mad, "ar") }] : []),
        ...(input.max_uses ? [{ label: "عدد المرات", value: String(input.max_uses) }] : []),
        ...(input.starts_on ? [{ label: "كيبدا", value: input.starts_on }] : []),
        { label: "كيسالي", value: input.expires_on ?? "بلا تاريخ" },
      ],
    },
    ctx,
  );
}

// ───────── Apply / undo ─────────

type Claim = (tx: Prisma.TransactionClient) => Promise<void>;
type Undo = Prisma.InputJsonValue;

/** Applies a confirmed proposal of one of the kinds above; returns the storefront slugs to refresh. */
export async function applyMore(kind: Kind, id: string, admin: string, payload: unknown, claim: Claim, release: () => Promise<void>): Promise<string[]> {
  if (kind === "ORDER_STATUS") {
    const p = orderStatusProposal.parse(payload);
    // changeOrderStatus has its own locked transaction: claim first, give the row back if the order refuses.
    await db.$transaction(claim);
    try {
      await changeOrderStatus(p.order_id, p.to, admin, p.note ?? NOTE, { manual: true });
    } catch (e) {
      await release();
      if (e instanceof OrderTransitionError) {
        throw new MoreActionError(
          { not_found: "هاد الطلبية تمسحات.", not_allowed: "هاد الطلبية ما تقدرش تمشي لهاد الحالة دابا.", insufficient_stock: "المخزون ما كافيش باش تتأكد هاد الطلبية." }[e.reason] + (e.sku ? ` (${e.sku})` : ""),
        );
      }
      throw e;
    }
    const items = await db.orderItem.findMany({ where: { order: { id: p.order_id } }, select: { variant: { select: { product: { select: { slug: true } } } } } });
    return [...new Set(items.flatMap((i) => (i.variant ? [i.variant.product.slug] : [])))];
  }

  return db.$transaction(async (tx) => {
    await claim(tx);
    const save = (undo: Undo) => tx.assistantAction.update({ where: { id }, data: { undo } });

    if (kind === "COUPON") {
      const p = couponProposal.parse(payload);
      const coupon = await tx.coupon.create({
        data: {
          code: p.code,
          type: p.type,
          value: p.value,
          minSubtotal: p.min_subtotal_mad,
          maxUses: p.max_uses,
          startsAt: p.starts_on ? moroccanDate(p.starts_on) : null,
          expiresAt: p.expires_on ? endOfDay(p.expires_on) : null,
        },
      });
      await save({ couponId: coupon.id });
      return [];
    }

    if (kind === "COLOR_REMOVE") {
      const p = colorRemoveProposal.parse(payload);
      const v = await tx.variant.findUnique({ where: { id: p.variant_id }, select: { stock: true, isDefault: true, productId: true, product: { select: { slug: true, _count: { select: { variants: true } } } } } });
      if (!v) throw new MoreActionError("هاد اللون تمسح من قبل.");
      if (v.product._count.variants < 2) throw new MoreActionError("هادا اللون الوحيد اللي بقا فالمنتج.");
      if (v.stock > 0) await moveStock(tx, { variantId: p.variant_id, delta: -v.stock, reason: p.mistake ? "CORRECTION" : "ADJUSTMENT", actor: admin, note: `حذف اللون ${NOTE}` });
      await tx.variant.delete({ where: { id: p.variant_id } });
      // The default colour went: the first one left takes its place.
      if (v.isDefault) {
        const first = await tx.variant.findFirst({ where: { productId: v.productId }, orderBy: { sortOrder: "asc" }, select: { id: true } });
        if (first) await tx.variant.update({ where: { id: first.id }, data: { isDefault: true } });
      }
      return [v.product.slug];
    }

    if (kind === "PRODUCT_SETTINGS") {
      const p = settingsProposal.parse(payload);
      const before = await tx.product.findUnique({
        where: { id: p.product_id },
        select: { slug: true, isActive: true, isFeatured: true, isBestSeller: true, categoryId: true, brandId: true, warrantyMonths: true, dealEndsAt: true, variants: { select: { price: true } } },
      });
      if (!before) throw new MoreActionError("هاد المنتج تمسح.");
      if (p.visible && before.variants.some((v) => v.price <= 0)) throw new MoreActionError("كاين لون بلا ثمن: حطو الثمن قبل ما تظهرو.");
      const updated = await tx.product.update({
        where: { id: p.product_id },
        data: {
          ...(p.visible !== null ? { isActive: p.visible } : {}),
          ...(p.featured !== null ? { isFeatured: p.featured } : {}),
          ...(p.best_seller !== null ? { isBestSeller: p.best_seller } : {}),
          ...(p.category_id ? { categoryId: p.category_id } : {}),
          ...(p.brand_id ? { brandId: p.brand_id } : {}),
          ...(p.warranty_months !== null ? { warrantyMonths: p.warranty_months } : {}),
          ...(p.deal_ends_on ? { dealEndsAt: endOfDay(p.deal_ends_on) } : p.remove_deal ? { dealEndsAt: null } : {}),
          updatedAt: new Date(),
        },
        select: { updatedAt: true },
      });
      const { slug, variants: _, ...fields } = before;
      await save({ productId: p.product_id, slug, updatedAt: updated.updatedAt.toISOString(), before: { ...fields, dealEndsAt: fields.dealEndsAt?.toISOString() ?? null } });
      return [slug];
    }

    // PRODUCT_COPY: a hidden twin with everything but stock, reviews and search texts (they would read as duplicates).
    const p = copyProposal.parse(payload);
    const src = await tx.product.findUnique({
      where: { id: p.product_id },
      include: { images: { orderBy: { sortOrder: "asc" } }, specs: { orderBy: { sortOrder: "asc" } }, variants: { orderBy: { sortOrder: "asc" } } },
    });
    if (!src) throw new MoreActionError("المنتج الأصلي تمسح.");
    const names = copyNames(src, p);
    const suffix = randomBytes(3).toString("hex");
    const slug = `${slugify(names.nameEn) || "copy"}-${suffix}`;
    const product = await tx.product.create({
      data: {
        slug,
        nameAr: names.nameAr,
        nameEn: names.nameEn,
        descriptionAr: src.descriptionAr,
        descriptionEn: src.descriptionEn,
        categoryId: src.categoryId,
        brandId: src.brandId,
        warrantyMonths: src.warrantyMonths,
        supportGuide: src.supportGuide,
        isActive: false,
        costPrice: src.costPrice,
        highlightsAr: src.highlightsAr,
        highlightsEn: src.highlightsEn,
        images: { create: src.images.map((i) => ({ url: i.url, altAr: names.nameAr, altEn: names.nameEn, sortOrder: i.sortOrder })) },
        specs: { create: src.specs.map((s) => ({ key: s.key, valueAr: s.valueAr, valueEn: s.valueEn, numericValue: s.numericValue, sortOrder: s.sortOrder })) },
        variants: {
          create: src.variants.map((v, i) => ({
            sku: `${v.sku.slice(0, 50)}-${suffix.toUpperCase()}${i}`,
            colorAr: v.colorAr,
            colorEn: v.colorEn,
            colorHex: v.colorHex,
            storage: v.storage,
            price: v.price,
            compareAtPrice: v.compareAtPrice,
            costPrice: v.costPrice,
            lowStockAt: v.lowStockAt,
            isDefault: v.isDefault,
            sortOrder: v.sortOrder,
          })),
        },
      },
      select: { id: true, updatedAt: true },
    });
    await save({ productId: product.id, slug, updatedAt: product.updatedAt.toISOString() });
    return [slug];
  });
}

/** Reverses an applied proposal of the kinds above, refusing when it was changed or used since. */
export async function undoMore(kind: Kind, undo: unknown, claim: Claim): Promise<string[]> {
  if (kind === "ORDER_STATUS" || kind === "COLOR_REMOVE") throw new MoreActionError("هادي ما يمكنش التراجع عليها: بدلها من الصفحة ديالها.");
  return db.$transaction(async (tx) => {
    await claim(tx);
    if (kind === "COUPON") {
      const u = undo as { couponId: string };
      const c = await tx.coupon.findUnique({ where: { id: u.couponId }, select: { usedCount: true } });
      if (!c) throw new MoreActionError("هاد الكوبون تمسح من قبل.");
      if (c.usedCount > 0) throw new MoreActionError("هاد الكوبون تستعمل ديجا، فما غاديش نمسحو. وقفو من صفحة الكوبونات.");
      await tx.coupon.delete({ where: { id: u.couponId } });
      return [];
    }

    const u = undo as { productId: string; slug: string; updatedAt: string; before?: Record<string, unknown> & { dealEndsAt: string | null } };
    const product = await tx.product.findUnique({
      where: { id: u.productId },
      select: { isActive: true, updatedAt: true, variants: { select: { stock: true, _count: { select: { orderItems: true } } } } },
    });
    if (!product) throw new MoreActionError("هاد المنتج تمسح من قبل.");
    if (product.updatedAt.toISOString() !== u.updatedAt) throw new MoreActionError("هاد المنتج تبدل من بعد، فما غاديش نرجعو باش ما تضيعش تعديلاتك. بدلو من صفحة المنتج.");

    if (kind === "PRODUCT_SETTINGS") {
      const { dealEndsAt, ...rest } = u.before!;
      await tx.product.update({ where: { id: u.productId }, data: { ...rest, dealEndsAt: dealEndsAt ? new Date(dealEndsAt) : null } });
      return [u.slug];
    }
    // PRODUCT_COPY
    if (product.isActive || product.variants.some((v) => v.stock > 0 || v._count.orderItems)) {
      throw new MoreActionError("هاد النسخة تظهرات ولا دخل ليها مخزون ولا تباعت، فما غاديش نمسحوها. مسحها من صفحة المنتجات إلا بغيتي.");
    }
    await tx.product.delete({ where: { id: u.productId } });
    return [u.slug];
  });
}

export const MORE_KINDS: Kind[] = ["PRODUCT_COPY", "PRODUCT_SETTINGS", "COLOR_REMOVE", "ORDER_STATUS", "COUPON"];
export const isMoreKind = (k: string): k is Kind => (MORE_KINDS as string[]).includes(k);
