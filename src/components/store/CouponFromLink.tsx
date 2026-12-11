"use client";

import { useEffect } from "react";

const KEY = "eb_coupon";
/** A remembered code is offered for 8 days: the WhatsApp offers last 7. */
const KEEP_MS = 8 * 86_400_000;

/** The code a link brought (?coupon=EB-XXXXXX), still fresh, or null. */
export function storedCoupon(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { code?: string; at?: number } | null;
    return saved?.code && saved.at && Date.now() - saved.at < KEEP_MS ? saved.code : null;
  } catch {
    return null;
  }
}

export function forgetCoupon() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

/**
 * A personal offer arrives as a product link with ?coupon=CODE. The shopper may browse and add to the cart first,
 * so the code is kept on this device, and the order form fills it in and applies it on its own.
 */
export function CouponFromLink() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("coupon")?.trim().toUpperCase();
    if (!code || !/^[A-Z0-9-]{3,30}$/.test(code)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
    } catch {}
  }, []);
  return null;
}
