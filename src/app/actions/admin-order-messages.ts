"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/admin";
import { adminTr } from "@/lib/admin-lang";
import { db } from "@/lib/db";
import { CANCEL_REASONS, isMessageKind, MESSAGE_KINDS, unknownVars } from "@/lib/order-messages";
import { prepareOrderMessage } from "@/lib/order-messages-server";

export type SendResult = { ok: true; link: string } | { ok: false; message: string };

/**
 * A WhatsApp button of an order was clicked: the message is built from a template, the send is recorded, and the
 * whatsapp:// link comes back for the browser to open. Offers make a discount code: the owner's only.
 */
export async function sendOrderMessage(orderId: string, kind: string): Promise<SendResult> {
  const user = await requireStaff();
  const { tr } = await adminTr();
  const id = z.string().min(1).max(40).safeParse(orderId);
  if (!id.success || !isMessageKind(kind)) return { ok: false, message: tr("طلب غير صالح.", "Invalid request.") };
  if (user.role === "AGENT" && kind === "OFFER") return { ok: false, message: tr("العروض عند المسؤول.", "Offers are the owner's.") };

  const res = await prepareOrderMessage(id.data, kind, user.email);
  if (!res.ok) {
    const message = {
      not_found: tr("الطلب غير موجود.", "Order not found."),
      not_allowed: tr("هاد الرسالة ما كتناسبش الحالة ديال الطلب دابا.", "This message does not fit the order's status now."),
      no_offer: tr("ما لقيناش منتج متوفر نقترحوه (خاص يكون فالمخزون وماشي نفس المنتج).", "No product to suggest (it must be in stock and not the same product)."),
    }[res.reason];
    return { ok: false, message };
  }
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${id.data}`);
  return { ok: true, link: res.link };
}

type State = { ok?: boolean; message?: string };

const reasonInput = z.object({
  orderId: z.string().min(1).max(40),
  reason: z.union([z.literal(""), z.enum(CANCEL_REASONS)]),
  note: z.string().trim().max(300),
});

/** Why a cancelled order was cancelled, noted by hand after talking to the customer. */
export async function saveCancelReason(_: State, fd: FormData): Promise<State> {
  await requireStaff();
  const { tr } = await adminTr();
  const parsed = reasonInput.safeParse({ orderId: fd.get("orderId"), reason: fd.get("reason") ?? "", note: fd.get("note") ?? "" });
  if (!parsed.success) return { ok: false, message: tr("تحقق من الحقول.", "Check the fields.") };
  const { orderId, reason, note } = parsed.data;
  const updated = await db.order.updateMany({ where: { id: orderId, status: "CANCELLED" }, data: { cancelReason: reason || null, cancelReasonNote: note || null } });
  if (!updated.count) return { ok: false, message: tr("هاد الطلب ماشي ملغى.", "This order is not cancelled.") };
  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: true, message: tr("تحفظ السبب.", "Reason saved.") };
}

const templateInput = z.object({
  id: z.string().max(40).optional(),
  kind: z.enum(MESSAGE_KINDS),
  body: z.string().trim().min(10).max(1000),
  isActive: z.boolean(),
});

/** Adds a template (no id) or changes one. A misspelt variable ({nom}) is refused rather than sent to a customer. */
export async function saveTemplate(_: State, fd: FormData): Promise<State> {
  await requireAdmin();
  const { tr } = await adminTr();
  const parsed = templateInput.safeParse({ id: String(fd.get("id") ?? "") || undefined, kind: fd.get("kind"), body: String(fd.get("body") ?? ""), isActive: fd.get("isActive") === "on" });
  if (!parsed.success) return { ok: false, message: tr("الرسالة خاصها بين 10 و 1000 حرف.", "The message must be 10 to 1000 characters.") };
  const bad = unknownVars(parsed.data.body);
  if (bad.length) return { ok: false, message: tr(`متغير ما كاينش: ${bad.map((b) => `{${b}}`).join("، ")}`, `Unknown variable: ${bad.map((b) => `{${b}}`).join(", ")}`) };
  const { id, ...data } = parsed.data;
  if (id) await db.messageTemplate.update({ where: { id }, data });
  else await db.messageTemplate.create({ data });
  revalidatePath("/admin/settings");
  return { ok: true, message: id ? tr("تحفظت.", "Saved.") : tr("تزادت.", "Added.") };
}

export async function deleteTemplate(_: State, fd: FormData): Promise<State> {
  await requireAdmin();
  const { tr } = await adminTr();
  await db.messageTemplate.deleteMany({ where: { id: String(fd.get("id") ?? "") } });
  revalidatePath("/admin/settings");
  return { ok: true, message: tr("تحذفات.", "Deleted.") };
}
