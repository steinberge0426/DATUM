import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

/*
 * Buttons are uppercase, tracked and flat. The primary is the one blue thing on a screen and
 * throws a soft blue shadow; everything else is a hairline box or bare text.
 */
const base =
  "inline-flex items-center justify-center gap-2 select-none whitespace-nowrap uppercase rounded-xs transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-signal text-signal-ink font-black hover:bg-signal-strong shadow-cta",
  secondary: "bg-transparent text-ink font-extrabold border border-line hover:border-line-strong hover:bg-surface",
  ghost: "text-ink font-extrabold hover:bg-surface-3",
  quiet: "text-ink-2 font-bold hover:text-ink hover:bg-surface-3",
  danger: "bg-transparent text-bad font-extrabold border border-line hover:border-bad/50 hover:bg-bad/8",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-[11px] tracking-[0.08em]",
  md: "h-11 px-4 text-[12px] tracking-[0.08em]",
  lg: "h-12 px-5 text-[13px] tracking-[0.08em]",
  xl: "h-15 px-6 text-[19px] tracking-[0.05em] font-black",
};

const primarySize: Partial<Record<ButtonSize, string>> = {
  xl: "font-semicondensed",
  lg: "font-semicondensed text-[15px]",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], variant === "primary" ? primarySize[size] : undefined, className);
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; children?: ReactNode };

export function Button({ variant, size, icon, className, children, type = "button", ...rest }: Common & ComponentProps<"button">) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, className, children, ...rest }: Common & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}

/** Square icon button. `framed` draws the hairline box the boards use next to text buttons. */
export function IconButton({
  label,
  className,
  children,
  size = "md",
  framed = false,
  type = "button",
  ...rest
}: { label: string; size?: "sm" | "md" | "lg"; framed?: boolean } & ComponentProps<"button">) {
  const s = size === "sm" ? "size-9" : size === "lg" ? "size-14" : "size-11";
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-xs text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink active:scale-95 disabled:opacity-40",
        framed && "border border-line text-ink",
        s,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
