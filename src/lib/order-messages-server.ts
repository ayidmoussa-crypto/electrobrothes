import "server-only";
import { randomInt } from "node:crypto";
import type { OrderStatus } from "@/generated/prisma/client";
import { db } from "./db";
import {
  chooseOfferProduct,
  DEFAULT_TEMPLATES,
  firstName,
  kindAllowed,
  offerCode,
  offerExpiry,
  productPhrase,
  renderTemplate,
  pickTemplate,
  shortDate,
  type MessageKind,
  type TemplateVars,
} from "./order-messages";
import { whatsappAppLink } from "./order-whatsapp";
import { reviewLink } from "./reviews/customer";
import { absoluteUrl } from "./seo";

/** Which order column records each kind's latest send. */
const SENT_FIELD = { CONFIRM: "confirmSentAt", REVIEW: "reviewAskedAt", OFFER: "offerSentAt", CANCEL: "cancelMsgSentAt" } as const;

const LOG_NOTE: Record<MessageKind, string> = {
  CONFIRM: "تصيفطات رسالة التأكيد فواتساب",
  REVIEW: "تصيفطات رسالة طلب التقييم فواتساب",
  OFFER: "تصيفط العرض فواتساب",
  CANCEL: "تصيفط السؤال على سبب الإلغاء فواتساب",
};

export type PreparedMessage = { ok: true; link: string; text: string } | { ok: false; reason: "not_found" | "not_allowed" | "no_offer" };

/**
 * The offer of an order: kept from an earlier send when its product and code still exist, otherwise a complementary
 * product is chosen and a personal one-use code made, both saved on the order.
 */
async function ensureOffer(order: { id: string; offerProductId: string | null; offerCouponCode: string | null; productIds: string[] }, now: Date) {
  const products = await db.product.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, nameAr: true, categoryId: true, isBestSeller: true, variants: { select: { stock: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  if (order.offerProductId && order.offerCouponCode) {
    const [product, coupon] = [byId.get(order.offerProductId), await db.coupon.findUnique({ where: { code: order.offerCouponCode } })];
    if (product && coupon) return { product, coupon };
  }

  // How many orders had each product together with one of these (cancelled ones do not count).
  const together = await db.orderItem.findMany({
    where: { order: { id: { not: order.id }, status: { not: "CANCELLED" }, items: { some: { variant: { productId: { in: order.productIds } } } } } },
    select: { orderId: true, variant: { select: { productId: true } } },
    take: 5000,
  });
  const pairs = new Map<string, Set<string>>();
  for (const t of together) {
    const pid = t.variant?.productId;
    if (pid) pairs.set(pid, (pairs.get(pid) ?? new Set()).add(t.orderId));
  }
  const categoryIds = order.productIds.flatMap((id) => (byId.get(id) ? [byId.get(id)!.categoryId] : []));
  const chosen = chooseOfferProduct(
    { productIds: order.productIds, categoryIds },
    products.map((p) => ({ id: p.id, categoryId: p.categoryId, inStock: p.variants.some((v) => v.stock > 0), boughtWith: pairs.get(p.id)?.size ?? 0, bestSeller: p.isBestSeller })),
  );
  const product = chosen ? byId.get(chosen) : undefined;
  if (!product) return null;

  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { offerDiscountPercent: true } });
  const percent = settings?.offerDiscountPercent ?? 10;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = offerCode(randomInt);
    if (await db.coupon.findUnique({ where: { code }, select: { id: true } })) continue;
    const coupon = await db.coupon.create({ data: { code, type: "PERCENT", value: percent, maxUses: 1, expiresAt: offerExpiry(now) } });
    await db.order.update({ where: { id: order.id }, data: { offerProductId: product.id, offerCouponCode: code } });
    return { product, coupon };
  }
  return null;
}

/**
 * Builds the message an order needs (a template picked at random, never the last one sent of its kind), records the
 * send, and returns the whatsapp:// link that opens it in the WhatsApp app. Sending itself stays by hand.
 */
export async function prepareOrderMessage(orderId: string, kind: MessageKind, actor: string, now = new Date()): Promise<PreparedMessage> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      phone: true,
      customerName: true,
      cityName: true,
      total: true,
      reviewAskedAt: true,
      offerProductId: true,
      offerCouponCode: true,
      items: { select: { nameAr: true, variant: { select: { productId: true } } } },
    },
  });
  if (!order) return { ok: false, reason: "not_found" };
  if (!kindAllowed(kind, order.status, order.reviewAskedAt !== null)) return { ok: false, reason: "not_allowed" };

  const vars: TemplateVars = {
    name: firstName(order.customerName),
    product: productPhrase(order.items.map((i) => i.nameAr)),
    city: order.cityName,
    amount: String(order.total),
    link: kind === "REVIEW" ? reviewLink(order.id) : absoluteUrl("ar", kind === "CONFIRM" ? "/track" : "/"),
  };
  if (kind === "OFFER") {
    const productIds = [...new Set(order.items.flatMap((i) => (i.variant ? [i.variant.productId] : [])))];
    const offer = await ensureOffer({ ...order, productIds }, now);
    if (!offer) return { ok: false, reason: "no_offer" };
    Object.assign(vars, {
      offer_product: offer.product.nameAr,
      discount: String(offer.coupon.value),
      code: offer.coupon.code,
      expiry: offer.coupon.expiresAt ? shortDate(offer.coupon.expiresAt) : "",
      link: absoluteUrl("ar", `/products/${offer.product.slug}?coupon=${encodeURIComponent(offer.coupon.code)}`),
    });
  }

  const [active, last] = await Promise.all([
    db.messageTemplate.findMany({ where: { kind, isActive: true }, select: { id: true, body: true }, orderBy: { createdAt: "asc" } }),
    db.messageTemplate.findFirst({ where: { kind, lastUsedAt: { not: null } }, orderBy: { lastUsedAt: "desc" }, select: { id: true } }),
  ]);
  // Every template of this kind switched off: the starting ones, so the button still opens a message.
  const pool = active.length ? active : DEFAULT_TEMPLATES[kind].map((body, i) => ({ id: `default:${i}`, body }));
  const template = pickTemplate(pool, last?.id ?? null, Math.random)!;
  const text = renderTemplate(template.body, vars);

  await db.$transaction([
    ...(template.id.startsWith("default:") ? [] : [db.messageTemplate.update({ where: { id: template.id }, data: { lastUsedAt: now } })]),
    db.order.update({ where: { id: order.id }, data: { [SENT_FIELD[kind]]: now } }),
    db.orderStatusLog.create({
      data: { orderId: order.id, fromStatus: order.status as OrderStatus, toStatus: order.status as OrderStatus, actor, note: kind === "CONFIRM" && order.status === "NEW" ? `${LOG_NOTE.CONFIRM}: فانتظار الرد` : LOG_NOTE[kind] },
    }),
  ]);
  return { ok: true, link: whatsappAppLink(order.phone, text), text };
}
