"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "ok" | "bad" | "signal";
type Toast = { id: number; title: string; body?: string; tone: Tone; action?: { label: string; onClick: () => void } };

const Ctx = createContext<{ push: (t: Omit<Toast, "id" | "tone"> & { tone?: Tone; durationMs?: number }) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  const push = useCallback(
    ({ durationMs = 4200, tone = "neutral", ...t }: Omit<Toast, "id" | "tone"> & { tone?: Tone; durationMs?: number }) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-2), { ...t, tone, id }]);
      if (durationMs > 0) window.setTimeout(() => dismiss(id), durationMs);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push }), [push]);

  return (
    <Ctx value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),12px)] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:left-auto lg:right-6 lg:top-auto lg:items-end"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "bad" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm animate-[var(--animate-rise)] items-start gap-3 rounded-xs border border-line bg-surface-2 px-4 py-3 shadow-[var(--shadow-float)]",
              t.tone === "bad" && "border-bad/40",
              t.tone === "ok" && "border-ok/30",
              t.tone === "signal" && "border-signal/40",
            )}
            style={{ boxShadow: `inset 3px 0 0 ${t.tone === "bad" ? "var(--color-bad)" : t.tone === "ok" ? "var(--color-ok)" : t.tone === "signal" ? "var(--color-signal)" : "var(--line-strong)"}, var(--shadow-float)` }}
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-ink">{t.title}</p>
              {t.body ? <p className="mt-0.5 text-sm text-ink-2">{t.body}</p> : null}
            </div>
            {t.action ? (
              <button
                type="button"
                className="shrink-0 text-[11px] font-extrabold uppercase tracking-[0.08em] text-signal-soft hover:underline"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </Ctx>
  );
}

export function useToast() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
