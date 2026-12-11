"use client";

import type { AnchorHTMLAttributes } from "react";

/**
 * A link that opens the WhatsApp app itself (a whatsapp:// link from whatsappAppLink), with no browser page in
 * between and no empty tab left behind. The href stays on the link, so it can still be copied.
 */
export function WhatsAppAppLink({ href, onOpen, children, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "target" | "onClick"> & { href: string; onOpen?: () => void }) {
  return (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onOpen?.();
        window.location.href = href;
      }}
    >
      {children}
    </a>
  );
}
