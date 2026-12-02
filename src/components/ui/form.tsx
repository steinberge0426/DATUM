import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * `min-w-0 appearance-none` matter on iOS Safari: a date (or time) input keeps its intrinsic width
 * and overflows its card unless the native appearance is turned off; the value then also needs
 * telling to sit on the left, like text in every other field.
 */
export const inputClass =
  "block h-14 w-full min-w-0 appearance-none rounded-soft border border-line bg-surface px-3.5 text-left text-[16px] text-ink placeholder:text-ink-3 transition-[border-color,box-shadow] focus:border-signal focus:shadow-[0_0_0_3px_rgb(61_126_255/0.18)] focus:outline-none focus-visible:outline-none aria-[invalid=true]:border-bad [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:min-h-[1.5em]";

/** Field label: sentence case, 12 px, the quiet grey (design review D-2). */
export function Label({ className, ...rest }: ComponentProps<"label">) {
  return <label className={cn("mb-2 block text-meta text-ink-2", className)} {...rest} />;
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor: string;
  error?: string | string[] | null;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {msg ? (
        <p id={`${htmlFor}-error`} role="alert" className="mt-1.5 text-sm text-bad">
          {msg}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="mt-1.5 text-sm text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto min-h-24 py-3 leading-relaxed", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select
      className={cn(inputClass, "appearance-none truncate pr-10", className)}
      style={{
        backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239a9a9a' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundPosition: "right 12px center",
        backgroundSize: "16px",
        backgroundRepeat: "no-repeat",
      }}
      {...rest}
    >
      {children}
    </select>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-soft border border-bad/40 bg-bad/8 px-3.5 py-3 text-sm text-bad">
      {message}
    </div>
  );
}

/** Large choice tiles for onboarding / filters (radio or checkbox semantics). */
export function ChoiceCard({
  name,
  value,
  type = "radio",
  defaultChecked,
  checked,
  onChange,
  title,
  description,
}: {
  name: string;
  value: string;
  type?: "radio" | "checkbox";
  defaultChecked?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label className="group relative flex cursor-pointer items-start gap-3 rounded-soft border border-line bg-surface p-4 transition-colors hover:border-line-strong has-[:checked]:border-signal has-[:checked]:bg-signal/8 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        checked={checked}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center border border-line-strong bg-app transition-colors peer-checked:border-signal peer-checked:bg-signal",
          type === "radio" ? "rounded-full" : "rounded-soft",
        )}
      >
        <svg viewBox="0 0 24 24" className="size-3.5 text-signal-ink opacity-0 group-has-[:checked]:opacity-100" fill="none" stroke="currentColor" strokeWidth="3.5">
          <path d="M5 12.5 10 17 19 7" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-extrabold text-ink">{title}</span>
        {description ? <span className="mt-0.5 block text-sm text-ink-2">{description}</span> : null}
      </span>
    </label>
  );
}
