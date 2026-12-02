import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ---------- Surfaces ---------- */

export function Card({ className, as: Tag = "section", ...rest }: ComponentProps<"section"> & { as?: "section" | "div" | "article" | "li" }) {
  return <Tag className={cn("rounded-xs border border-line bg-surface shadow-raise", className)} {...(rest as object)} />;
}

export function CardHeader({ title, action, sub, className }: { title: ReactNode; action?: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="min-w-0">
        <h2 className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">{title}</h2>
        {sub ? <p className="mt-1 text-sm text-ink-2">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

/* ---------- Page scaffolding ---------- */

/** Small tracked label: the caption above a block ("TODAY'S SESSION", "PREVIOUS"). */
export function Label({ children, className, tone = "muted", as: Tag = "p" }: { children: ReactNode; className?: string; tone?: "muted" | "accent" | "ink"; as?: "p" | "span" | "dt" | "h2" | "h3" }) {
  return <Tag className={cn("text-label", tone === "accent" ? "text-signal" : tone === "ink" ? "text-ink" : "text-ink-2", className)}>{children}</Tag>;
}

export function PageHeader({ title, sub, eyebrow, action, className }: { title: ReactNode; sub?: ReactNode; eyebrow?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4 pb-6", className)}>
      <div className="min-w-0">
        {eyebrow ? <Label className="mb-3">{eyebrow}</Label> : null}
        <h1 className="text-display text-[48px] text-ink sm:text-[64px]">{title}</h1>
        {sub ? <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-2">{sub}</p> : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function Section({ title, action, children, className, sub }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; sub?: ReactNode }) {
  return (
    <section className={cn("mt-8", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          {title}
          {sub ? <span className="ml-2 font-semibold normal-case tracking-normal text-ink-2">{sub}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/* ---------- Stats ---------- */

/** Big number with its label on top, the way the boards read a figure. */
export function Stat({ value, label, unit, hint, className, size = "md", tone = "ink" }: { value: ReactNode; label: ReactNode; unit?: ReactNode; hint?: ReactNode; className?: string; size?: "sm" | "md" | "lg"; tone?: "ink" | "accent" }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-label text-ink-2">{label}</div>
      <div className={cn("mt-1.5 font-condensed font-black leading-[0.88] tnum", tone === "accent" ? "text-signal" : "text-ink", size === "lg" ? "text-[56px]" : size === "sm" ? "text-[26px]" : "text-[44px]")}>
        {value}
        {unit ? <span className="ml-1.5 text-[12px] font-bold text-ink-2" style={{ fontStretch: "100%" }}>{unit}</span> : null}
      </div>
      {hint ? <div className="mt-1.5 text-xs text-ink-3">{hint}</div> : null}
    </div>
  );
}

/** Hairline-ruled grid of stats, like the figure block under a session card. */
export function StatGrid({ children, className, cols = 2 }: { children: ReactNode; className?: string; cols?: 2 | 3 | 4 }) {
  return (
    <dl className={cn("grid border-l border-t border-line", cols === 4 ? "grid-cols-2 sm:grid-cols-4" : cols === 3 ? "grid-cols-3" : "grid-cols-2", className)}>
      {children}
    </dl>
  );
}

export function StatCell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("border-b border-r border-line px-4 py-4", className)}>{children}</div>;
}

/* ---------- Chips / badges ---------- */

/** Status tag: hairline box, 10px tracked caps. Never a pill. */
export function Chip({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "signal" | "ok" | "warn" | "bad" | "info" | "solid"; className?: string }) {
  const tones = {
    neutral: "border-line text-ink-2",
    solid: "border-chalk bg-chalk text-iron-950",
    signal: "border-signal/40 bg-signal/12 text-signal-soft",
    ok: "border-ok/30 bg-ok/8 text-ok",
    warn: "border-warn/40 bg-warn/8 text-warn",
    bad: "border-bad/40 bg-bad/8 text-bad",
    info: "border-signal/40 bg-signal/12 text-signal-soft",
  };
  return <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-xs border px-2 text-[10px] font-extrabold uppercase tracking-[0.08em]", tones[tone], className)}>{children}</span>;
}

/* ---------- Progress ---------- */

export function ProgressBar({ value, max = 100, label, className, tone = "signal" }: { value: number; max?: number; label: string; className?: string; tone?: "signal" | "chalk" }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(max, 1)) * 100));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} className={cn("h-[3px] w-full overflow-hidden rounded-bar bg-surface-3", className)}>
      <div className={cn("h-full rounded-bar transition-[width] duration-500 ease-[var(--ease-snap)]", tone === "signal" ? "bg-signal" : "bg-chalk")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Segmented bar: one segment per session, like plates on a bar. */
export function Segments({ total, done, missed = 0, label, className }: { total: number; done: number; missed?: number; label: string; className?: string }) {
  return (
    <div className={cn("flex gap-1", className)} role="img" aria-label={`${label}: ${done} of ${total} done${missed ? `, ${missed} missed` : ""}`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-2 flex-1",
            i < done ? "bg-chalk" : i < done + missed ? "bg-[repeating-linear-gradient(135deg,var(--line-strong)_0_3px,transparent_3px_6px)]" : "bg-surface-3",
          )}
        />
      ))}
    </div>
  );
}

/* ---------- Empty / error ---------- */

export function EmptyState({ title, body, action, icon, className }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-4 rounded-xs border border-line px-6 py-8", className)}>
      {icon ? <div className="text-ink-3">{icon}</div> : null}
      <div>
        <p className="text-display text-[32px] text-ink">{title}</p>
        {body ? <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xs bg-surface-3", className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-xs border border-line bg-surface-3 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">{children}</kbd>;
}

/** Labelled photo placeholder: a dark concrete panel with a caption, until real photography lands. */
export function PhotoPanel({ label, className, children }: { label: string; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("relative overflow-hidden bg-surface-2", className)}>
      <div
        aria-hidden
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400'%3E%3Cfilter id='c'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.035' numOctaves='4'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23c)'/%3E%3C/svg%3E\")",
        }}
      />
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(rgb(10_10_10/0.15),var(--bg)_72%)]" />
      <span className="absolute right-3.5 top-3.5 rounded-xs border border-line bg-app px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-2">{label}</span>
      <div className="relative">{children}</div>
    </div>
  );
}
