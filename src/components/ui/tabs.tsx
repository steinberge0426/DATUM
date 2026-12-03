"use client";

import Link from "next/link";
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Segmented control with roving focus (arrow keys) and proper tab semantics. Active = chalk on black. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const onKey = (e: KeyboardEvent, i: number) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + options.length) % options.length;
    refs.current[n]?.focus();
    onChange(options[n].value);
  };
  return (
    <div role="tablist" aria-label={label} className={cn("inline-flex gap-1.5", className)}>
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            id={`${id}-${o.value}`}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onKeyDown={(e) => onKey(e, i)}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-w-11 rounded-soft border px-3 font-extrabold uppercase tracking-[0.04em] font-semicondensed transition-colors",
              size === "sm" ? "h-10 text-[10px]" : "h-11 text-[11px]",
              active ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Link-based tabs for sub-navigation that should survive reloads (?tab=...). */
export function LinkTabs({ items, active, label }: { items: { href: string; label: ReactNode; key: string }[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {items.map((it) => (
        <Link
          key={it.key}
          href={it.href}
          aria-current={it.key === active ? "page" : undefined}
          className={cn(
            "relative -mb-px whitespace-nowrap border-b-2 px-3 py-3 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors",
            it.key === active ? "border-signal text-ink" : "border-transparent text-ink-2 hover:text-ink",
          )}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
