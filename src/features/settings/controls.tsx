"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A settings row: label + description on the left, control on the right (wraps under the label when it needs the width). */
export function Row({ title, description, htmlFor, children, stack }: { title: ReactNode; description?: ReactNode; htmlFor?: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={cn("flex min-h-16 gap-x-4 gap-y-3 px-5 py-3.5", stack ? "flex-col" : "flex-wrap items-center justify-between")}>
      <div className={cn("min-w-0 sm:max-w-md", !stack && "grow basis-44")}>
        {htmlFor ? (
          <label htmlFor={htmlFor} className="block text-[15px] font-bold text-ink">
            {title}
          </label>
        ) : (
          <p className="text-[15px] font-bold text-ink">{title}</p>
        )}
        {description ? <p className="mt-0.5 text-[12px] font-medium leading-snug text-ink-2">{description}</p> : null}
      </div>
      <div className="min-w-0 shrink-0">{children}</div>
    </div>
  );
}

/** Accessible switch. Shows On / Off in text so the state never depends on colour. */
export function Switch({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex h-11 items-center gap-2.5 rounded-soft pl-1 pr-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 disabled:opacity-45"
    >
      <span className="w-7 text-right tnum" aria-hidden>
        {checked ? "On" : "Off"}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-[30px] w-[52px] items-center rounded-soft border transition-colors",
          checked ? "border-signal bg-signal" : "border-line-strong bg-surface-3",
        )}
      >
        <span
          className={cn(
            "absolute size-6 rounded-soft transition-transform duration-200 ease-[var(--ease-snap)]",
            checked ? "translate-x-[24px] bg-signal-ink" : "translate-x-[2px] bg-[var(--text-3)]",
          )}
        />
      </span>
    </button>
  );
}

/** Radio list with a title and a supporting line per option. */
export function RadioList<T extends string>({
  name,
  value,
  onChange,
  options,
  legend,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; title: ReactNode; description?: ReactNode }[];
  legend: string;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="group flex min-h-11 cursor-pointer items-start gap-3 rounded-soft border border-line bg-surface-2 px-3.5 py-3 transition-colors hover:border-line-strong has-[:checked]:border-signal has-[:checked]:bg-signal/8 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal"
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
            <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-bar border border-line-strong bg-app peer-checked:border-signal peer-checked:bg-signal">
              <span className="size-2 rounded-bar bg-signal-ink opacity-0 group-has-[:checked]:opacity-100" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold text-ink">{o.title}</span>
              {o.description ? <span className="mt-0.5 block text-[12px] font-medium leading-snug text-ink-2">{o.description}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
