// The WhatsApp messages the admin sends by hand from an order: which one an order needs now, the templates, the
// offer that follows a review request. Pure (no imports): the admin's client buttons and the tests use it too.

export const MESSAGE_KINDS = ["CONFIRM", "REVIEW", "OFFER", "CANCEL"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export const isMessageKind = (v: unknown): v is MessageKind => MESSAGE_KINDS.includes(v as MessageKind);

/** What each kind's template may use. Anything else in braces is refused when a template is saved. */
export const TEMPLATE_VARS = ["name", "product", "city", "amount", "link", "offer_product", "discount", "code", "expiry"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARS)[number], string>>;

/** When each message went out last (ISO strings on the client, dates on the server). */
export type SentAt<D = string> = { CONFIRM: D | null; REVIEW: D | null; OFFER: D | null; CANCEL: D | null };

type SentColumns = { confirmSentAt: Date | null; reviewAskedAt: Date | null; offerSentAt: Date | null; cancelMsgSentAt: Date | null };

/** The order's send dates as the client buttons take them. */
export const sentAtOf = (o: SentColumns): SentAt => ({
  CONFIRM: o.confirmSentAt?.toISOString() ?? null,
  REVIEW: o.reviewAskedAt?.toISOString() ?? null,
  OFFER: o.offerSentAt?.toISOString() ?? null,
  CANCEL: o.cancelMsgSentAt?.toISOString() ?? null,
});

/**
 * The one WhatsApp action an order shows, by status: cancelled → ask why; delivered → the review request, then once
 * it went out, the offer; anything else → the confirmation (as before). `sentAt` set: already sent (a grey badge).
 */
export function messageSlot<D>(status: string, sent: SentAt<D>): { kind: MessageKind; sentAt: D | null } {
  if (status === "CANCELLED") return { kind: "CANCEL", sentAt: sent.CANCEL };
  if (status === "DELIVERED") return sent.REVIEW ? { kind: "OFFER", sentAt: sent.OFFER } : { kind: "REVIEW", sentAt: null };
  return { kind: "CONFIRM", sentAt: sent.CONFIRM };
}

/** Whether a kind may be sent for an order in this state (the server checks it on every click). */
export function kindAllowed(kind: MessageKind, status: string, reviewSent: boolean) {
  if (kind === "CANCEL") return status === "CANCELLED";
  if (kind === "REVIEW") return status === "DELIVERED";
  if (kind === "OFFER") return status === "DELIVERED" && reviewSent;
  return status !== "CANCELLED";
}

/** "{name}" → its value; a variable with no value for this message is left out, never shown in braces. */
export const renderTemplate = (body: string, vars: TemplateVars) =>
  body
    .replace(/\{([a-z_]+)\}/g, (_, k: string) => vars[k as keyof TemplateVars] ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

/** The variables a template uses that do not exist (typos such as {nom}). */
export const unknownVars = (body: string) => [...new Set([...body.matchAll(/\{([^{}\s]+)\}/g)].map((m) => m[1]))].filter((k) => !TEMPLATE_VARS.includes(k as never));

/**
 * One template at random, never the one sent last of its kind (unless it is the only one).
 * `random()` returns a number in [0, 1).
 */
export function pickTemplate<T extends { id: string }>(templates: T[], lastId: string | null, random: () => number): T | null {
  const pool = templates.length > 1 ? templates.filter((t) => t.id !== lastId) : templates;
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] : null;
}

/** The customer's first name, as a person would write it. */
export const firstName = (customerName: string) => customerName.trim().split(/\s+/)[0] || customerName.trim();

/** What was bought, in one short phrase. */
export function productPhrase(names: string[]) {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  return clean.length === 0 ? "الطلبية ديالك" : clean.length === 1 ? clean[0] : `${clean[0]} وباقي المنتجات`;
}

// ───────── The offer ─────────

export const OFFER_DAYS = 7;

type Candidate = { id: string; categoryId: string; inStock: boolean; boughtWith: number; bestSeller: boolean };

/**
 * The product to offer after a purchase: in stock, never one already bought; first what was most often bought
 * together with it, then something from the same category, then a best seller. Null when nothing fits.
 */
export function chooseOfferProduct(bought: { productIds: string[]; categoryIds: string[] }, candidates: Candidate[]): string | null {
  const pool = candidates.filter((c) => c.inStock && !bought.productIds.includes(c.id));
  const score = (c: Candidate) => [c.boughtWith, bought.categoryIds.includes(c.categoryId) ? 1 : 0, c.bestSeller ? 1 : 0];
  const best = pool.sort((a, b) => {
    const [x, y] = [score(a), score(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || a.id.localeCompare(b.id);
  })[0];
  return best?.id ?? null;
}

// No 0/O or 1/I: the customer may type it by hand.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** "EB-XXXXXX": the personal offer code. `pick(n)` returns a random integer in [0, n). */
export const offerCode = (pick: (n: number) => number) => `EB-${Array.from({ length: 6 }, () => CODE_ALPHABET[pick(CODE_ALPHABET.length)]).join("")}`;

/** The offer's last valid moment: the end of the 7th day, Morocco time (UTC+1, no summer time since 2018). */
export function offerExpiry(now: Date, days = OFFER_DAYS) {
  const end = new Date(now.getTime() + days * 86_400_000 + 3_600_000);
  end.setUTCHours(23, 59, 59, 0);
  return new Date(end.getTime() - 3_600_000);
}

/** "18/12": the expiry as the customer reads it, in Morocco. */
export const shortDate = (d: Date) => {
  const m = new Date(d.getTime() + 3_600_000);
  return `${String(m.getUTCDate()).padStart(2, "0")}/${String(m.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** "10/12 14:30": when a message went out, Morocco time (only shown on hover in the admin). */
export const shortDateTime = (d: Date) => {
  const m = new Date(d.getTime() + 3_600_000);
  return `${shortDate(d)} ${String(m.getUTCHours()).padStart(2, "0")}:${String(m.getUTCMinutes()).padStart(2, "0")}`;
};

// ───────── Cancelled orders ─────────

export const CANCEL_REASONS = ["PRICE", "DELAY", "CHANGED_MIND", "ELSEWHERE", "OTHER"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];
export const CANCEL_REASON_LABEL: Record<CancelReason, [string, string]> = {
  PRICE: ["الثمن", "Price"],
  DELAY: ["التأخير فالتوصيل", "Delivery delay"],
  CHANGED_MIND: ["بدّل رأيو", "Changed their mind"],
  ELSEWHERE: ["شرا من بلاصة أخرى", "Ordered elsewhere"],
  OTHER: ["سبب آخر", "Other"],
};

// ───────── Starting templates ─────────

/**
 * The templates the shop starts with (written to the database by the migration, editable in Settings). Also used
 * if every template of a kind was switched off, so a button never opens WhatsApp with nothing in it.
 */
export const DEFAULT_TEMPLATES: Record<MessageKind, string[]> = {
  CONFIRM: [
    "السلام عليكم {name}، معاك ElectroBrothers 👋 وصلاتنا الطلبية ديالك ({product} - {amount} درهم). واش نأكدوها ونصيفطوها لـ {city}؟",
    "مرحبا {name} 😊 بغينا نأكدو معاك الطلبية ديال {product} بـ {amount} درهم، التوصيل لـ {city}. واش كلشي مزيان؟",
    "سلام {name}، هنا ElectroBrothers. شكراً على الطلبية ديالك! {product} واجد، والمبلغ {amount} درهم. نصيفطوه لـ {city}؟",
    "السلام {name} 🙏 غير باش نتأكدو: طلبتي {product} بـ {amount} درهم والتوصيل لـ {city}. واش نكملو؟",
    "أهلاً {name}، معاك ElectroBrothers. الطلبية ديال {product} ({amount} درهم) جاهزة تمشي لـ {city}. غير أكد لينا وصافي ✅",
    "مرحبا {name}! وصلنا الطلب ديالك: {product}، المجموع {amount} درهم. واش العنوان فـ {city} صحيح ونصيفطوه ليك؟",
  ],
  REVIEW: [
    "السلام عليكم {name} 👋 معاك ElectroBrothers. نتمناو يكون عجبك {product}. إلا عندك دقيقة، رأيك كيعاونا بزاف: {link}",
    "مرحبا {name}، كيف داير مع {product}؟ 😊 إلا بغيتي تعطينا رأيك، ها الرابط: {link} شكراً بزاف",
    "سلام {name}، شكراً على الثقة ديالك فـ ElectroBrothers. شنو بان ليك فـ {product}؟ رأيك كيهمنا: {link}",
    "{name}، نتمناو {product} خدام معاك مزيان ⭐ إلا عندك شوية د الوقت، قول لينا رأيك هنا: {link}",
    "السلام {name}، هنا ElectroBrothers. دابا ملي جربتي {product}، واش تقدر تكتب لينا رأيك؟ ما غاياخدش ليك أكثر من دقيقة: {link} 🙏",
    "أهلاً {name}! رأيك فـ {product} كيعاون زبناء آخرين يختارو مزيان. ها الرابط إلا بغيتي: {link}",
  ],
  OFFER: [
    "سلام {name} 🎁 بما أنك خديتي {product}، عندنا ليك {offer_product} بتخفيض {discount}% غير ليك، بالكود {code} حتى {expiry}: {link}",
    "السلام عليكم {name}، معاك ElectroBrothers. شكراً على الثقة ديالك! حضرنا ليك تخفيض {discount}% على {offer_product}، كيمشي مزيان مع {product}. الكود: {code} (صالح حتى {expiry}) {link}",
    "مرحبا {name} 😊 عرض خاص بيك: {offer_product} بـ -{discount}% بالكود {code}. صالح مرة وحدة حتى {expiry}. ها هو: {link}",
    "{name}، كاين واحد المنتج كيكمل {product} ديالك: {offer_product}. درنا ليك {discount}% بالكود {code} حتى {expiry} 👉 {link}",
    "السلام {name}، هنا ElectroBrothers. بما أنك من الزبناء ديالنا، عندك {discount}% على {offer_product} بالكود {code}. العرض كيسالي {expiry}: {link}",
    "أهلاً {name}! إلا عجبك {product}، غادي يعجبك حتى {offer_product}. خصم {discount}% غير ليك بالكود {code}، حتى {expiry}. {link}",
  ],
  CANCEL: [
    "السلام عليكم {name}، شفنا بلي الطلبية تلغات. واش كان شي مشكل نقدرو نعاونوك فيه؟ 🙏",
    "مرحبا {name}، معاك ElectroBrothers. لاحظنا بلي الطلبية ديال {product} تلغات. إلا كان المشكل فالثمن ولا فمدة التوصيل، قول لينا ونشوفو شنو نقدرو نديرو.",
    "سلام {name}، ماشي مشكل على الإلغاء 😊 غير بغينا نعرفو السبب باش نتحسنو. كان الثمن، التوصيل ولا المنتج راسو؟",
    "السلام {name}، هنا ElectroBrothers. الطلبية ديالك تلغات. إلا كان عندك شي سؤال على {product} ولا على التوصيل، حنا هنا نعاونوك.",
    "{name}، شكراً حيت فكرتي فينا. واش ممكن تقول لينا علاش لغيتي الطلبية؟ إلا كانت شي حاجة نقدرو نحلّوها، غادي نديروها بكل فرح 🙏",
    "أهلاً {name}، الطلب ديال {product} تلغى. إلا كان الثمن ولا الوقت ديال التوصيل هو السبب، خبرنا، يمكن نلقاو ليك حل.",
  ],
};
