"use client";

import { Check, CircleHelp, Gift, LoaderCircle, MessageCircle, Star } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { setOrderStatus, setPrepaid, type ActionState } from "@/app/actions/admin-orders";
import { sendOrderMessage } from "@/app/actions/admin-order-messages";
import { messageSlot, shortDateTime, type MessageKind, type SentAt } from "@/lib/order-messages";
import { allowedNext, canSetPrepaid, deliveredByHand, holdsStock, ORDER_STATUSES, paymentState, undoesDelivery, type OrderStatus } from "@/lib/order-rules";
import { useConfirm } from "./ConfirmDialog";
import { PillMenu, type PillOption } from "./PillMenu";
import { statusLabel } from "./ui";
import { useAdminTr } from "./AdminLang";
import type { Tr } from "@/lib/admin-tr";
import { agentMayMove } from "@/lib/staff-rules";

// Same soft background + strong text pairs as the badges (all ≥4.5:1); the dot repeats it in the menu.
export const STATUS_STYLE: Record<OrderStatus, { tone: string; dot: string }> = {
  // New: a hollow ink dot, no yellow (yellow is kept for actions).
  NEW: { tone: "bg-warm-100 text-ink", dot: "border-2 border-ink" },
  CONFIRMED: { tone: "bg-warm-100 text-warm-800", dot: "bg-warm-600" },
  CANCELLED: { tone: "bg-danger-soft text-danger", dot: "bg-danger" },
  SHIPPING: { tone: "bg-ink text-white", dot: "bg-ink" },
  DELIVERED: { tone: "bg-success-soft text-success", dot: "bg-success" },
  RETURNING: { tone: "bg-warning-soft text-warning-text", dot: "bg-warning" },
  RETURNED: { tone: "bg-warm-200 text-warm-800", dot: "bg-warm-500" },
};
// Steps that undo a sale: asked twice.
const ASK_FIRST: OrderStatus[] = ["CANCELLED", "RETURNING", "RETURNED"];
// A new order whose confirmation message went out on WhatsApp: still NEW, waiting for the reply.
const WAITING = { label: ["فانتظار الرد", "Awaiting reply"], tone: "bg-warning-soft text-warning-text", dot: "bg-warning" } as const;

const PAYMENT = {
  // The normal state of a cash-on-delivery order until it is collected: grey, not a warning.
  PENDING: { label: ["في الانتظار", "Pending"], tone: "bg-warm-100 text-warm-700", dot: "bg-warm-400" },
  PREPAID: { label: ["مدفوع مسبقاً", "Prepaid"], tone: "bg-success-soft text-success", dot: "bg-success" },
  PAID: { label: ["مدفوع", "Paid"], tone: "bg-success-soft text-success", dot: "bg-success" },
  NONE: { label: ["غير مدفوع", "Unpaid"], tone: "bg-warm-100 text-warm-600", dot: "bg-warm-400" },
} as const;

/** What a hand-picked change does, told before it is done. */
function changeEffects(from: OrderStatus, to: OrderStatus, tr: Tr) {
  const out: string[] = [];
  if (deliveredByHand(from, to)) out.push(tr("سلّمتها بيدك: بلا رسوم توصيل، والفلوس كتتحسب عندك.", "Delivered by hand: no delivery fee, and the money counts as yours."));
  if (undoesDelivery(from, to)) out.push(tr("التسليم والفلوس ديالو كيتمسحو من المالية.", "The delivery and its money are removed from finance."));
  if (holdsStock(from) && !holdsStock(to)) out.push(tr("السلعة كترجع للمخزون.", "The goods go back to stock."));
  if (!holdsStock(from) && holdsStock(to)) out.push(tr("السلعة كتنقص من المخزون.", "The goods come off the stock."));
  return out;
}

function Message({ state }: { state: ActionState }) {
  return state.ok === false && state.message ? (
    <p role="alert" className="mt-1 max-w-48 text-xs font-semibold text-danger">
      {state.message}
    </p>
  ) : null;
}

/**
 * Moves an order to another status, asking first (with what will happen) when it undoes a sale or leaves the
 * usual path. Shared by the status menu and the board's drag and drop.
 */
export function useStatusMove() {
  const [state, action, pending] = useActionState<ActionState, FormData>(setOrderStatus, {});
  const [, start] = useTransition();
  const [confirm, dialog] = useConfirm();
  const { tr } = useAdminTr();
  const move = async (order: { orderId: string; number: string; status: OrderStatus }, to: OrderStatus) => {
    const { orderId, number, status } = order;
    if (to === status) return;
    if (ASK_FIRST.includes(to) || !allowedNext(status).includes(to)) {
      const effects = changeEffects(status, to, tr);
      const ok = await confirm({
        title: tr(`${statusLabel(status)} ← ${statusLabel(to)}`, `${statusLabel(status, "en")} → ${statusLabel(to, "en")}`),
        yes: tr(`نعم، ${statusLabel(to)}`, `Yes, ${statusLabel(to, "en")}`),
        detail: (
          <>
            <p>{tr(`الطلب ${number}.`, `Order ${number}.`)}</p>
            {effects.length ? (
              <ul className="mt-2 list-disc ps-5">
                {effects.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : null}
          </>
        ),
      });
      if (!ok) return;
    }
    const fd = new FormData();
    fd.set("orderId", orderId);
    fd.set("to", to);
    start(() => action(fd));
  };
  return { move, dialog, state, pending };
}

/** Change the status right from the list; cancelling or a return asks first. */
export function StatusMenu({
  orderId,
  status,
  number,
  waiting = false,
  agent = false,
  compact = false,
  wide = false,
}: {
  orderId: string;
  status: OrderStatus;
  number: string;
  waiting?: boolean;
  agent?: boolean;
  /** A small round "move to…" button, for a board card whose column already names the status. */
  compact?: boolean;
  /** Fills the width it is given (a phone card), instead of the list's fixed width. */
  wide?: boolean;
}) {
  const { move, dialog, state, pending } = useStatusMove();
  const { tr, lang } = useAdminTr();
  const label = waiting && status === "NEW" ? { ...WAITING, label: tr(...WAITING.label) } : { label: statusLabel(status, lang), ...STATUS_STYLE[status] };
  // An agent answers new orders only; past that the status is just shown.
  if (agent && status !== "NEW") {
    return compact ? null : (
      <span className={`inline-flex ${wide ? "min-h-10 w-full" : "min-h-8 w-28"} items-center gap-1.5 rounded-full px-2.5 text-xs font-bold ${label.tone}`}>
        <span className={`size-2 shrink-0 rounded-full ${label.dot}`} aria-hidden="true" />
        {label.label}
      </span>
    );
  }
  // Every status in its usual order, all open: by hand the owner may jump anywhere (he sometimes
  // delivers an order himself). Stock follows on its own. An agent gets confirm or cancel.
  const options: PillOption[] = ORDER_STATUSES.filter((s) => !agent || s === status || agentMayMove(status, s)).map((s) => ({
    value: s,
    label: s === status ? label.label : statusLabel(s, lang),
    dot: STATUS_STYLE[s].dot,
    danger: s === "CANCELLED",
  }));

  return (
    <div className={wide ? "min-w-0 flex-1" : undefined}>
      <PillMenu
        label={compact ? tr(`نقل الطلب ${number}`, `Move order ${number}`) : tr(`حالة الطلب ${number}`, `Status of order ${number}`)}
        current={{ value: status, label: label.label, dot: label.dot }}
        tone={compact ? "bg-warm-100 text-warm-800" : label.tone}
        compact={compact}
        // One width for every status, so the WhatsApp buttons next to them line up in the list.
        className={compact ? "" : wide ? "min-h-10! w-full justify-between px-3.5! text-sm!" : "w-28 justify-between"}
        options={options}
        pending={pending}
        onPick={(to) => move({ orderId, number, status }, to as OrderStatus)}
      />
      {dialog}
      <Message state={state} />
    </div>
  );
}

/**
 * Payment follows the status (delivered = paid). By hand only "paid before shipping", which tells the
 * carrier to collect 0 MAD, while the parcel has not left for good.
 */
export function PaymentMenu({ orderId, status, prepaid, collected, number }: { orderId: string; status: OrderStatus; prepaid: boolean; collected: boolean; number: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setPrepaid, {});
  const [, start] = useTransition();
  const { tr } = useAdminTr();
  const p = PAYMENT[paymentState(status, prepaid)];
  const pLabel = tr(p.label[0], p.label[1]);
  const note = status === "DELIVERED" && !prepaid ? (collected ? tr("تحصّل", "Collected") : tr("عند شركة التوصيل", "With the carrier")) : prepaid ? tr("التوصيل يجمع 0 د.م.", "Carrier collects MAD 0") : null;
  const choices: PillOption[] = [
    { value: "0", label: tr(...PAYMENT.PENDING.label), dot: PAYMENT.PENDING.dot },
    { value: "1", label: tr(...PAYMENT.PREPAID.label), dot: PAYMENT.PREPAID.dot },
  ];
  const current = prepaid ? "1" : "0";

  return (
    <div>
      {canSetPrepaid(status) ? (
        <PillMenu
          label={tr(`الدفع ديال الطلب ${number}`, `Payment of order ${number}`)}
          current={{ value: current, label: pLabel, dot: p.dot }}
          tone={p.tone}
          options={choices}
          pending={pending}
          onPick={(paid) => {
            const fd = new FormData();
            fd.set("orderId", orderId);
            fd.set("paid", paid);
            start(() => action(fd));
          }}
        />
      ) : (
        <span className={`inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-bold ${p.tone}`}>{pLabel}</span>
      )}
      {note ? <span className="mt-1 block text-xs text-warm-600">{note}</span> : null}
      <Message state={state} />
    </div>
  );
}

const MESSAGE_UI: Record<MessageKind, { icon: typeof Star; button: [string, string]; short: [string, string]; sent: [string, string] }> = {
  CONFIRM: { icon: MessageCircle, button: ["تأكيد عبر واتساب", "Confirm on WhatsApp"], short: ["واتساب", "WhatsApp"], sent: ["تأكيد تصيفط", "Confirmation sent"] },
  REVIEW: { icon: Star, button: ["طلب التقييم فواتساب", "Ask for a review"], short: ["التقييم", "Review"], sent: ["تقييم تصيفط", "Review sent"] },
  OFFER: { icon: Gift, button: ["صيفط العرض فواتساب", "Send the offer"], short: ["العرض", "Offer"], sent: ["عرض تصيفط", "Offer sent"] },
  CANCEL: { icon: CircleHelp, button: ["سول على سبب الإلغاء", "Ask why"], short: ["علاش؟", "Why?"], sent: ["سؤال الإلغاء تصيفط", "Ask-why sent"] },
};

/**
 * The order's one WhatsApp action, which follows its status (lib/order-messages.ts messageSlot): confirm, then once
 * delivered the review request, then the offer; a cancelled order asks why. A click builds the message on the server
 * (a template at random), records the send and opens the WhatsApp app; sending itself stays by hand. Already sent:
 * a green check of the same size (the date and time only on hover; WhatsApp shows its own), and sending again asks first. `kind` pins one message (the order page's review panel).
 */
export function WhatsAppAction({
  orderId,
  status,
  sent,
  kind,
  agent = false,
  compact = false,
  panel = false,
}: {
  orderId: string;
  status: OrderStatus;
  sent: SentAt;
  kind?: MessageKind;
  agent?: boolean;
  compact?: boolean;
  /** The big button revealed by swiping a phone card aside. */
  panel?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, dialog] = useConfirm();
  const { tr } = useAdminTr();
  let slot = kind ? { kind, sentAt: sent[kind] } : messageSlot(status, sent);
  // Offers are the owner's: an agent sees that the review request went out, and nothing to click.
  const readOnly = agent && slot.kind === "OFFER";
  if (readOnly) slot = { kind: "REVIEW", sentAt: sent.REVIEW };
  const ui = MESSAGE_UI[slot.kind];
  const date = slot.sentAt ? shortDateTime(new Date(slot.sentAt)) : null;
  // Shown text has no date; the tooltip and screen readers get it.
  const label = date ? tr(...ui.sent) : tr(...ui.button);
  const title = date ? `${label} ${date}` : label;

  const send = async () => {
    if (readOnly) return;
    setError(null);
    if (date) {
      const ok = await confirm({
        title: tr("تصيفطات من قبل", "Already sent"),
        detail: tr(`هاد الرسالة تصيفطات ${date}. نعاود نصيفطها؟`, `This message went out on ${date}. Send it again?`),
        yes: tr("نعم، عاود صيفط", "Yes, send again"),
      });
      if (!ok) return;
    }
    start(async () => {
      const res = await sendOrderMessage(orderId, slot.kind);
      if (res.ok) window.location.href = res.link;
      else setError(res.message);
    });
  };

  const Icon = date ? Check : ui.icon;
  const tone = date ? "bg-success-soft text-success hover:opacity-85" : "bg-whatsapp text-ink hover:opacity-90";
  return (
    <div className={panel ? "flex shrink-0 snap-end" : "relative"}>
      <button
        type="button"
        onClick={send}
        disabled={pending || readOnly}
        aria-label={compact || panel || date ? title : undefined}
        title={title}
        className={`${tone} disabled:cursor-default ${pending ? "opacity-60" : ""} ${
          panel
            ? "flex w-28 flex-col items-center justify-center gap-1.5 rounded-[1.75rem] px-2 text-center text-sm font-bold"
            : compact
              ? "inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-300"
              : "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 font-semibold"
        }`}
      >
        {pending ? <LoaderCircle className={`${panel ? "size-6" : "size-4"} animate-spin`} aria-hidden="true" /> : <Icon className={panel ? "size-6" : "size-4"} aria-hidden="true" />}
        {panel ? (date ? <span className="text-xs">{label}</span> : tr(...ui.short)) : compact ? null : label}
      </button>
      {error ? (
        <p role="alert" className={`${compact ? "absolute end-0 top-full z-10 w-48 rounded-lg bg-white p-2 shadow-lg" : "mt-1 max-w-64"} text-xs font-semibold text-danger`}>
          {error}
        </p>
      ) : null}
      {dialog}
    </div>
  );
}
