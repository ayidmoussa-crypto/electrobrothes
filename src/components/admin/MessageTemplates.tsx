import { deleteTemplate, saveTemplate } from "@/app/actions/admin-order-messages";
import type { Tr } from "@/lib/admin-tr";
import { MESSAGE_KINDS, TEMPLATE_VARS, type MessageKind } from "@/lib/order-messages";
import { ActionForm } from "./ActionForm";
import { inputClass } from "./ui";

const KIND: Record<MessageKind, { title: [string, string]; hint: [string, string] }> = {
  CONFIRM: { title: ["تأكيد الطلب", "Order confirmation"], hint: ["للطلبات الجديدة.", "For new orders."] },
  REVIEW: { title: ["طلب التقييم", "Review request"], hint: ["من بعد التوصيل. {link} هو الرابط الخاص بالتقييم.", "After delivery. {link} is the order's review link."] },
  OFFER: { title: ["العرض", "Offer"], hint: ["من بعد طلب التقييم. {link} كيحل المنتج المقترح والكود ديجا محطوط.", "After the review request. {link} opens the suggested product with the code already in."] },
  CANCEL: { title: ["سؤال الإلغاء", "Ask why (cancelled)"], hint: ["للطلبات الملغية.", "For cancelled orders."] },
};

type Template = { id: string; kind: string; body: string; isActive: boolean };

/**
 * Settings → WhatsApp messages: the templates of each kind. Every click on an order's WhatsApp button picks an
 * active one at random, never the last one sent, so customers do not all receive the same words.
 */
export function MessageTemplates({ templates, tr }: { templates: Template[]; tr: Tr }) {
  return (
    <section id="messages" className="admin-card mt-6 max-w-3xl scroll-mt-28 p-4 md:p-5">
      <h2 className="text-base">{tr("رسائل واتساب", "WhatsApp messages")}</h2>
      <p className="mt-1 text-sm text-warm-600">
        {tr("كل ضغطة على زر واتساب ديال طلب كتختار وحدة من الرسائل المفعّلة بلا ترتيب، وعمرها ما كتعاود اللي تصيفطات آخر مرة. المتغيرات:", "Each click on an order's WhatsApp button picks one active message at random, never the one sent last. Variables:")}{" "}
        <span dir="ltr" className="font-mono text-xs">
          {TEMPLATE_VARS.map((v) => `{${v}}`).join(" ")}
        </span>
      </p>
      <div className="mt-4 flex flex-col gap-3">
        {MESSAGE_KINDS.map((kind) => {
          const list = templates.filter((t) => t.kind === kind);
          const active = list.filter((t) => t.isActive).length;
          return (
            <details key={kind} className="rounded-xl border border-warm-200 bg-white">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 font-semibold text-ink">
                {tr(...KIND[kind].title)}
                <span className="text-xs font-normal text-warm-600">{tr(`${active} مفعّلة من ${list.length}`, `${active} of ${list.length} active`)}</span>
              </summary>
              <div className="flex flex-col gap-4 border-t border-warm-200 p-4">
                <p className="text-xs text-warm-600">{tr(...KIND[kind].hint)}</p>
                {list.map((t) => (
                  <div key={t.id} className={`rounded-lg border border-warm-200 p-3 ${t.isActive ? "" : "bg-warm-50"}`}>
                    <ActionForm action={saveTemplate} submitLabel={tr("حفظ", "Save")} variant="dark">
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="kind" value={kind} />
                      <textarea name="body" rows={3} required minLength={10} maxLength={1000} defaultValue={t.body} aria-label={tr("نص الرسالة", "Message text")} className={`${inputClass} py-2`} />
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-warm-800">
                        <input type="checkbox" name="isActive" defaultChecked={t.isActive} className="size-5 accent-ink" />
                        {tr("مفعّلة", "Active")}
                      </label>
                    </ActionForm>
                    <div className="mt-2">
                      <ActionForm action={deleteTemplate} submitLabel={tr("حذف", "Delete")} variant="outline" confirm={tr("نحذفو هاد الرسالة؟", "Delete this message?")}>
                        <input type="hidden" name="id" value={t.id} />
                      </ActionForm>
                    </div>
                  </div>
                ))}
                <ActionForm action={saveTemplate} submitLabel={tr("زيد رسالة", "Add message")}>
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="isActive" value="on" />
                  <textarea name="body" rows={3} required minLength={10} maxLength={1000} placeholder={tr("رسالة جديدة…", "New message…")} aria-label={tr("رسالة جديدة", "New message")} className={`${inputClass} py-2`} />
                </ActionForm>
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
