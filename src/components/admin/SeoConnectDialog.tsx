"use client";

import { X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { useAdminTr } from "./AdminLang";

/** "Connect it now": a small window with the Search Console steps (a native dialog: focus, Escape and backdrop for free). */
export function SeoConnectDialog({ label, title, children, className = "" }: { label: string; title: string; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { tr } = useAdminTr();
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={buttonClass({ variant: "dark", className: `shrink-0 ${className}` })}>
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="gsc-steps"
        // A press on the dim backdrop (the dialog itself, outside its box) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-[20px] bg-white p-0 text-warm-800 backdrop:bg-ink/40"
      >
        <div className="p-5 md:p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 id="gsc-steps" className="text-lg font-extrabold text-ink">
              {title}
            </h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label={tr("سد", "Close")} className="-m-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-warm-700 hover:bg-warm-100">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-3">{children}</div>
        </div>
      </dialog>
    </>
  );
}
