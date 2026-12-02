"use client";

/**
 * Small client building blocks for admin editors: an action runner with toasts and a
 * shared saving indicator, save-on-blur fields, a confirm sheet and toggle chips.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import type { ActionResult } from "./types";

/* ------------------------------------------------------------------ */
/* Action runner + saving status                                       */
/* ------------------------------------------------------------------ */

type SaveState = { pending: number; failed: boolean };
const SaveCtx = createContext<{ state: SaveState; track: (delta: number, failed?: boolean) => void } | null>(null);

export function SaveStatusProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SaveState>({ pending: 0, failed: false });
  const track = useCallback((delta: number, failed?: boolean) => {
    setState((s) => ({ pending: Math.max(0, s.pending + delta), failed: failed ?? (delta > 0 ? false : s.failed) }));
  }, []);
  const value = useMemo(() => ({ state, track }), [state, track]);
  return <SaveCtx value={value}>{children}</SaveCtx>;
}

export function SaveStatus({ className }: { className?: string }) {
  const ctx = useContext(SaveCtx);
  if (!ctx) return null;
  const { pending, failed } = ctx.state;
  return (
    <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-1.5 text-[12px]", failed ? "text-bad" : "text-ink-2", className)}>
      {pending ? (
        <>
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Saving
        </>
      ) : failed ? (
        <>
          <TriangleAlert className="size-4" aria-hidden /> Last change not saved
        </>
      ) : (
        <>
          <Check className="size-4" aria-hidden /> All changes saved
        </>
      )}
    </span>
  );
}

/**
 * Runs a Server Action inside a transition, shows failures as a toast and reports
 * progress to the nearest SaveStatusProvider. Resolves with the result (null when the
 * request itself failed).
 */
export function useRunner() {
  const toast = useToast();
  const save = useContext(SaveCtx);
  const [pending, startTransition] = useTransition();

  const run = useCallback(
    <T,>(call: () => Promise<ActionResult<T>>, opts: { success?: string; errorTitle?: string } = {}) =>
      new Promise<ActionResult<T> | null>((resolve) => {
        save?.track(1);
        startTransition(async () => {
          try {
            const r = await call();
            if (r == null) {
              // The action navigated away (redirect): nothing left to report here.
              save?.track(-1, false);
              resolve(r);
              return;
            }
            if (!r.ok) {
              save?.track(-1, true);
              toast.push({ title: opts.errorTitle ?? "Not saved", body: r.error, tone: "bad", durationMs: 7000 });
            } else {
              save?.track(-1, false);
              if (opts.success) toast.push({ title: opts.success, tone: "ok" });
            }
            resolve(r);
          } catch {
            save?.track(-1, true);
            toast.push({ title: "Not saved", body: "The change did not go through. Check your connection, then try again.", tone: "bad", durationMs: 7000 });
            resolve(null);
          }
        });
      }),
    [save, toast],
  );

  return { run, pending };
}

/* ------------------------------------------------------------------ */
/* Save-on-blur fields                                                 */
/* ------------------------------------------------------------------ */

/** A save failed when the runner resolved null (no response) or with `ok: false`. */
function failed(r: unknown) {
  return r === null || (typeof r === "object" && r != null && "ok" in r && (r as { ok: boolean }).ok === false);
}

type FieldKind = "text" | "int" | "decimal";

function parseValue(raw: string, kind: FieldKind): { ok: true; value: string | number | null } | { ok: false } {
  const t = raw.trim();
  if (kind === "text") return { ok: true, value: t };
  if (!t) return { ok: true, value: null };
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n)) return { ok: false };
  if (kind === "int" && !Number.isInteger(n)) return { ok: false };
  return { ok: true, value: n };
}

/**
 * Uncontrolled input that saves when it loses focus (or on Enter). It is keyed by the
 * saved value, so a fresh server value resets it.
 */
export function BlurInput({
  value,
  onSave,
  kind = "text",
  className,
  ...rest
}: {
  value: string | number | null;
  /** May return the action result; the field reverts when the save fails. */
  onSave: (v: string | number | null) => unknown;
  kind?: FieldKind;
} & Omit<ComponentProps<"input">, "value" | "defaultValue" | "onBlur" | "type">) {
  const initial = value == null ? "" : String(value);
  return <BlurInputInner key={initial} initial={initial} onSave={onSave} kind={kind} className={className} {...rest} />;
}

function BlurInputInner({
  initial,
  onSave,
  kind,
  className,
  ...rest
}: { initial: string; onSave: (v: string | number | null) => unknown; kind: FieldKind } & Omit<ComponentProps<"input">, "value" | "defaultValue" | "onBlur" | "type">) {
  const [invalid, setInvalid] = useState(false);
  const commit = (el: HTMLInputElement) => {
    if (el.value.trim() === initial.trim()) {
      setInvalid(false);
      return;
    }
    const parsed = parseValue(el.value, kind);
    if (!parsed.ok) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void Promise.resolve(onSave(parsed.value)).then((r) => {
      if (failed(r) && el.isConnected) el.value = initial;
    });
  };
  return (
    <input
      type="text"
      inputMode={kind === "int" ? "numeric" : kind === "decimal" ? "decimal" : undefined}
      defaultValue={initial}
      aria-invalid={invalid || undefined}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit(e.currentTarget);
        }
        if (e.key === "Escape") {
          e.currentTarget.value = initial;
          setInvalid(false);
        }
      }}
      className={cn(inputClass, "h-10 bg-app px-3 text-[13px]", kind !== "text" && "tnum", className)}
      {...rest}
    />
  );
}

export function BlurTextarea({
  value,
  onSave,
  className,
  ...rest
}: { value: string | null; onSave: (v: string) => unknown } & Omit<ComponentProps<"textarea">, "value" | "defaultValue" | "onBlur">) {
  const initial = value ?? "";
  return (
    <textarea
      key={initial}
      defaultValue={initial}
      onBlur={(e) => {
        const el = e.currentTarget;
        if (el.value.trim() === initial.trim()) return;
        void Promise.resolve(onSave(el.value.trim())).then((r) => {
          if (failed(r) && el.isConnected) el.value = initial;
        });
      }}
      className={cn(inputClass, "h-auto min-h-16 bg-app px-3 py-2.5 text-[13px] leading-[1.45]", className)}
      {...rest}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Confirm                                                             */
/* ------------------------------------------------------------------ */

export function ConfirmSheet({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  tone = "danger",
  onConfirm,
  pending,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
  onConfirm: () => void;
  pending?: boolean;
  children?: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} size="md" onClick={onConfirm} disabled={pending}>
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {body ? <div className="text-[15px] text-ink-2">{body}</div> : null}
      {children}
    </Sheet>
  );
}

/** Hook for a confirm sheet bound to one pending action. */
export function useConfirm() {
  const [open, setOpen] = useState(false);
  const ref = useRef<() => void>(() => {});
  return {
    open,
    ask: (fn: () => void) => {
      ref.current = fn;
      setOpen(true);
    },
    close: () => setOpen(false),
    confirm: () => {
      setOpen(false);
      ref.current();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Toggle chips                                                        */
/* ------------------------------------------------------------------ */

export function ToggleChips<T extends string | number>({
  options,
  value,
  onChange,
  label,
  disabled,
  className,
}: {
  options: { value: T; label: ReactNode; title?: string }[];
  value: T[];
  onChange: (next: T[]) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            title={o.title}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "inline-flex h-8 items-center justify-center gap-1.5 rounded-soft border px-2.5 text-[12px] font-bold tracking-[0.04em] transition-colors disabled:opacity-45",
              on ? "border-signal bg-signal/12 text-ink" : "border-line bg-app text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            {on ? <Check className="size-3 text-signal" aria-hidden /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Uploads                                                             */
/* ------------------------------------------------------------------ */

export type UploadResult = { ok: true; id: string; url: string; mime: string } | { ok: false; error: string };

export async function uploadFile(file: File, purpose: "exercise_media" | "program_image"): Promise<UploadResult> {
  const fd = new FormData();
  fd.set("file", file);
  fd.set("purpose", purpose);
  try {
    const res = await fetch("/api/uploads", { method: "POST", body: fd, credentials: "same-origin" });
    const json = (await res.json().catch(() => ({}))) as { id?: string; url?: string; mime?: string; error?: string };
    if (!res.ok || !json.id || !json.url) return { ok: false, error: json.error ?? `Upload failed (${res.status}).` };
    return { ok: true, id: json.id, url: json.url, mime: json.mime ?? "" };
  } catch {
    return { ok: false, error: "The upload did not reach the server. Check your connection and try again." };
  }
}
