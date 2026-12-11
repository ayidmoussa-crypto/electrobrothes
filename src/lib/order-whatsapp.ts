// WhatsApp links: the shop's buttons for shoppers, and the admin's, which open the WhatsApp app. The admin's order
// messages themselves come from templates (lib/order-messages.ts).
import { whatsappDigits } from "./phone";

/** What a shopper sends the shop from a "واتساب" order button (home hero, landing pages). Price in whole dirhams. */
export const orderRequestText = (productName: string, price: number) => `السلام عليكم، بغيت نطلب: ${productName} - ${price} درهم`;

/** For shoppers: a web link that works with or without the app installed. */
export const whatsappLink = (phone: string, text: string) => `https://wa.me/${phone.replace("+", "")}?text=${encodeURIComponent(text)}`;

/**
 * For the admin's buttons: opens the WhatsApp app directly (desktop or phone), skipping WhatsApp's "Open app" page,
 * which also broke emojis. The phone in international digits (0619037539 -> 212619037539), the text
 * encoded once with encodeURIComponent and nothing else.
 */
export function whatsappAppLink(phone: string, text?: string) {
  const digits = whatsappDigits(phone) ?? phone.replace(/\D/g, "");
  return `whatsapp://send?phone=${digits}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
}
