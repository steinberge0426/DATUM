import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ---------- Surfaces ---------- */

/** A soft rectangle: hairline, surface fill, 14 px corners. `tone="hot"` is the one lit card on a screen. */
export function Card({ className, tone = "quiet", as: Tag = "section", ...rest }: ComponentProps<"section"> & { tone?: "quiet" | "hot"; as?: "section" | "div" | "article" | "li" }) {
  return <Tag className={cn("rounded-soft border bg-surface", tone === "hot" ? "border-hot-line shadow-hero" : "border-line", className)} {...(rest as object)} />;
}

export function CardHeader({ title, action, sub, className }: { title: ReactNode; action?: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("px-5 pt-5", className)}>
      <SectionHeading title={title} hint={action} rule={false} />
      {sub ? <p className="mt-1.5 text-meta text-ink-2">{sub}</p> : null}
    </div>
  );
}

/* ---------- Page scaffolding ---------- */

/** Small tracked label: measurement names, units and column heads only ("BODYWEIGHT", "SETS"). */
export function Label({ children, className, tone = "muted", as: Tag = "p" }: { children: ReactNode; className?: string; tone?: "muted" | "accent" | "ink"; as?: "p" | "span" | "dt" | "h2" | "h3" }) {
  return <Tag className={cn("text-label", tone === "accent" ? "text-signal-strong" : tone === "ink" ? "text-ink" : "text-ink-2", className)}>{children}</Tag>;
}

/** The sentence-case line above a title or greeting: "Current program", "Ready when you are, Jordan". */
export function Eyebrow({ children, className, as: Tag = "p" }: { children: ReactNode; className?: string; as?: "p" | "span" }) {
  return <Tag className={cn("text-eyebrow text-ink-2", className)}>{children}</Tag>;
}

/**
 * A section title (13 px / 800, sentence case) with an optional right-hand hint on the same
 * centreline and a hairline under the pair.
 */
export function SectionHeading({
  title,
  hint,
  as: Tag = "h2",
  rule = true,
  id,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  as?: "h2" | "h3";
  rule?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", rule && "border-b border-line pb-2.5", className)}>
      <Tag id={id} className="text-heading text-ink">
        {title}
      </Tag>
      {hint ? <span className="relative -top-px shrink-0 text-hint text-ink-2">{hint}</span> : null}
    </div>
  );
}

export function PageHeader({ title, sub, eyebrow, action, rule = true, className }: { title: ReactNode; sub?: ReactNode; eyebrow?: ReactNode; action?: ReactNode; rule?: boolean; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4 pt-1.5 pb-[22px]", rule && "border-b border-line-faint", className)}>
      <div className="min-w-0">
        {eyebrow ? <Eyebrow className="mb-3.5">{eyebrow}</Eyebrow> : null}
        <h1 className="text-display text-[48px] text-ink sm:text-[64px]">{title}</h1>
        {sub ? <p className="mt-3.5 max-w-prose text-[14px] font-semibold leading-relaxed text-ink">{sub}</p> : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function Section({ title, action, children, className, sub }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; sub?: ReactNode }) {
  return (
    <section className={cn("mt-6", className)}>
      <SectionHeading title={title} hint={action ?? sub} />
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/* ---------- Stats ---------- */

/** Big number with its label on top, the way the boards read a figure. `lit` makes it the hero. */
export function Stat({ value, label, unit, hint, className, size = "md", tone = "ink", lit = false }: { value: ReactNode; label: ReactNode; unit?: ReactNode; hint?: ReactNode; className?: string; size?: "sm" | "md" | "lg"; tone?: "ink" | "accent"; lit?: boolean }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-label text-ink-2">{label}</div>
      <div className={cn("mt-1.5 text-figure", tone === "accent" ? "text-signal-strong" : "text-ink", size === "lg" ? "text-[56px]" : size === "sm" ? "text-[26px]" : "text-[40px]", lit && "text-lit")}>
        {value}
        {unit ? <span className="ml-1.5 text-[12px] font-semibold text-ink-2 font-expanded">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-1.5 text-meta text-ink-2">{hint}</div> : null}
    </div>
  );
}

/** One line of label/value cells between two hairlines: the snapshot row under a hero (D-6). */
export function StatRow({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("m-0 flex items-stretch border-y border-line", className)}>{children}</dl>;
}

export function StatCell({ children, className, grow }: { children: ReactNode; className?: string; grow?: number }) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col justify-end py-3 [&+&]:border-l [&+&]:border-line [&+&]:pl-3.5", className)} style={grow ? { flexGrow: grow } : undefined}>
      {children}
    </div>
  );
}

/** @deprecated Use `StatRow`; kept while the screen passes migrate the nine call sites. */
export function StatGrid({ children, className, cols = 2 }: { children: ReactNode; className?: string; cols?: 2 | 3 | 4 }) {
  return (
    <dl className={cn("grid overflow-hidden rounded-soft border border-line", cols === 4 ? "grid-cols-2 sm:grid-cols-4" : cols === 3 ? "grid-cols-3" : "grid-cols-2", className)}>
      {children}
    </dl>
  );
}

/* ---------- Chips / badges ---------- */

/** A small soft tag: 20 px tall, 10 px type, 14 px corners (the record count, a state word, a macro). */
export function Chip({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "signal" | "ok" | "warn" | "bad" | "info" | "solid" | "protein" | "carbs" | "fat"; className?: string }) {
  const tones = {
    neutral: "border-line bg-surface-2 text-ink-2",
    solid: "border-chalk bg-chalk text-iron-950",
    signal: "border-signal-strong/40 bg-signal/12 text-signal-strong",
    ok: "border-ok/30 bg-ok/8 text-ok",
    warn: "border-warn/40 bg-warn/8 text-warn",
    bad: "border-bad/40 bg-bad/8 text-bad",
    info: "border-signal-strong/40 bg-signal/12 text-signal-strong",
    protein: "border-macro-protein/40 bg-macro-protein/12 text-macro-protein",
    carbs: "border-macro-carbs/40 bg-macro-carbs/12 text-macro-carbs",
    fat: "border-macro-fat/40 bg-macro-fat/12 text-macro-fat",
  };
  return <span className={cn("inline-flex h-5 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-soft border px-1.5 text-[10px] font-bold tnum", tones[tone], className)}>{children}</span>;
}

/* ---------- Progress ---------- */

/** `lit` makes the fill emit; `core` adds the white-hot bead at its end (the workout header's filament). */
export function ProgressBar({ value, max = 100, label, className, tone = "signal", lit = false, core = false }: { value: number; max?: number; label: string; className?: string; tone?: "signal" | "chalk"; lit?: boolean; core?: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(max, 1)) * 100));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} className={cn("relative h-[3px] w-full rounded-bar bg-surface-3", !core && "overflow-hidden", className)}>
      <div className={cn("h-full rounded-bar transition-[width] duration-500 ease-[var(--ease-snap)]", tone === "signal" ? "bg-signal" : "bg-chalk", lit && "shadow-halo")} style={{ width: `${pct}%` }} />
      {core && pct > 0 ? <span aria-hidden className="absolute -top-px h-[5px] w-2 rounded-bar bg-core opacity-[var(--glow)] shadow-[0_0_12px_3px_rgb(220_232_255/var(--glow-a))] transition-[left] duration-500 ease-[var(--ease-snap)]" style={{ left: `calc(${pct}% - 6px)` }} /> : null}
    </div>
  );
}

/** @deprecated Use `SessionGrid` from ui/timeline; kept while Home and the program pages migrate. */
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
    <div className={cn("flex flex-col items-start gap-4 rounded-soft border border-line px-6 py-8", className)}>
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
  return <div aria-hidden className={cn("animate-pulse rounded-soft bg-surface-3", className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-bar border border-line bg-surface-3 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">{children}</kbd>;
}

/** @deprecated Design review D-5: the product's own data is the picture. Removed once the auth and program pages migrate. */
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
      <span className="absolute right-3.5 top-3.5 rounded-soft border border-line bg-app px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-2">{label}</span>
      <div className="relative">{children}</div>
    </div>
  );
}
