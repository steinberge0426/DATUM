"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button, IconButton, type ButtonVariant } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";

export type ActionResult = { error?: string } | void;

/**
 * A destructive action behind a confirmation sheet. `action` is a Server Action already
 * bound to its target (e.g. `deleteWorkoutAction.bind(null, id)`); it may redirect.
 */
export function ConfirmAction({
  action,
  title,
  body,
  confirmLabel,
  triggerLabel,
  triggerIcon,
  iconOnly = false,
  triggerVariant = "danger",
  doneMessage,
}: {
  action: () => Promise<ActionResult>;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  triggerLabel: string;
  triggerIcon?: ReactNode;
  iconOnly?: boolean;
  triggerVariant?: ButtonVariant;
  doneMessage?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  function confirm() {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res && res.error) {
          setError(res.error);
          return;
        }
        setOpen(false);
        if (doneMessage) toast.push({ tone: "ok", title: doneMessage });
      } catch (e) {
        // Redirects are handled by the router; anything else is a real failure.
        if (e && typeof e === "object" && "digest" in e && String((e as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return (
    <>
      {iconOnly ? (
        <IconButton label={triggerLabel} onClick={() => setOpen(true)} className="hover:text-bad">
          {triggerIcon}
        </IconButton>
      ) : (
        <Button variant={triggerVariant} onClick={() => setOpen(true)} icon={triggerIcon}>
          {triggerLabel}
        </Button>
      )}
      <Sheet
        open={open}
        onClose={() => (pending ? undefined : setOpen(false))}
        title={title}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirm} disabled={pending}>
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        }
      >
        <div className="text-[15px] leading-relaxed text-ink-2">{body}</div>
        {error ? (
          <p role="alert" className="mt-4 rounded-soft border border-bad/40 bg-bad/8 px-3.5 py-3 text-sm text-bad">
            {error}
          </p>
        ) : null}
      </Sheet>
    </>
  );
}
