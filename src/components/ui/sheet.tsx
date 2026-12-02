"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Bottom sheet on phones, centred dialog on larger screens. Built on <dialog> so focus
 * trapping, Escape-to-close and inert background come from the platform.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="sheet-title"
      className={cn(
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-soft border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-black/70",
        "sm:m-auto sm:rounded-soft",
        size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg",
        "open:animate-[var(--animate-rise)]",
      )}
    >
      {open ? (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="mx-auto mt-2.5 h-[3px] w-10 rounded-bar sm:hidden" aria-hidden style={{ backgroundColor: "var(--line-strong)" }} />
          <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4">
            <div className="min-w-0">
              <h2 id="sheet-title" className="text-display text-[28px]">
                {title}
              </h2>
              {description ? <p className="mt-2 text-sm text-ink-2">{description}</p> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
          {footer ? <div className="border-t border-line px-5 py-4 pb-safe">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
