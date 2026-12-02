import type { ComponentProps, CSSProperties, ElementType, ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * Soft rows and pills: the list and stat vocabulary of the plasma-glow design.
 * Every list row is its own 14 px soft rectangle stacked 6 px apart, never hairline-divided.
 * A row has one of three states; the "now" state is the only lit thing in its list.
 */

/** The 6 px stack that every row list sits in. */
export function RowList({ as: Tag = "ul", className, ...rest }: ComponentProps<"ul"> & { as?: "ul" | "ol" | "div" }) {
  return <Tag className={cn("m-0 flex list-none flex-col gap-1.5 p-0", className)} {...(rest as object)} />;
}

export type SoftRowState = "quiet" | "next" | "logged";
export type HotRowState = "done" | "now" | "later";

const SOFT: Record<SoftRowState, string> = {
  quiet: "bg-surface border-line",
  next: "bg-surface-2 border-line-strong",
  logged: "bg-surface border-logged-line",
};

const HOT: Record<HotRowState, string> = {
  done: "bg-surface-sunk border-line-faint text-iron-650 [&_[data-num]]:text-iron-650 [&_[data-mark]]:bg-iron-600",
  now: "bg-hot border-now-line shadow-hot [&_[data-num]]:text-signal-strong",
  later: "bg-surface border-line [&_[data-num]]:text-ink-2",
};

type RowProps = {
  as?: ElementType;
  /** A CSS grid track list; when given, the row lays its children out on it. */
  cols?: string;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
} & Record<string, unknown>;

/** A list row: a soft rectangle, 6 px from its neighbours, optionally on a column grid. */
export function SoftRow({ as: Tag = "li", state = "quiet", cols, interactive, className, style, children, ...rest }: RowProps & { state?: SoftRowState }) {
  return (
    <Tag
      className={cn(
        "relative min-h-[50px] rounded-soft border px-3.5 py-3 text-left",
        cols ? "grid items-center gap-x-3.5" : "block",
        SOFT[state],
        interactive && "transition-colors hover:border-line-strong",
        className,
      )}
      style={cols ? { ...style, gridTemplateColumns: cols } : style}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/**
 * A row with a time state: done rows sink and grey out (still tappable for history), the current
 * row takes the hot fill and inset glow, rows to come stay quiet. Mark numerals with `data-num`
 * and filled marks with `data-mark` so the state recolours them.
 */
export function HotRow({ as: Tag = "li", state = "later", cols, interactive, className, style, children, ...rest }: RowProps & { state?: HotRowState }) {
  return (
    <Tag
      className={cn(
        "relative min-h-[50px] rounded-soft border px-3.5 py-3 text-left",
        cols ? "grid items-center gap-x-3.5" : "block",
        HOT[state],
        interactive && "transition-colors",
        className,
      )}
      style={cols ? { ...style, gridTemplateColumns: cols } : style}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** The pair of pills under a hero: a hot target beside a soft comparison. Children are `Pill`s. */
export function PillRow({ className, ...rest }: ComponentProps<"dl">) {
  return <dl className={cn("m-0 flex items-stretch gap-2", className)} {...rest} />;
}

/**
 * A label/value pair in a soft rounded rectangle with the text centred. `hot` carries the accent
 * tint, hairline and inset glow (the target, the record); `soft` is the quiet comparison.
 */
export function Pill({
  tone = "soft",
  label,
  value,
  unit,
  tail,
  sub,
  size = "lg",
  grow,
  lit,
  className,
}: {
  tone?: "hot" | "soft";
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  tail?: ReactNode;
  sub?: ReactNode;
  size?: "lg" | "md";
  grow?: number;
  lit?: boolean;
  className?: string;
}) {
  const hot = tone === "hot";
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center justify-center rounded-soft border px-4 pt-3 pb-3.5 text-center",
        hot ? "border-hot-line bg-hot shadow-hot" : "border-line bg-surface-2",
        className,
      )}
      style={grow ? { flexGrow: grow } : undefined}
    >
      <dt className={cn("text-label", hot ? "text-signal-strong" : "text-ink-2")}>{label}</dt>
      <dd
        className={cn(
          "mt-1.5 whitespace-nowrap",
          hot ? cn("text-figure", size === "lg" ? "text-[40px]" : "text-[30px]") : "text-[22px] font-extrabold leading-none text-ink-2 font-semicondensed tnum",
          lit && "text-lit",
        )}
      >
        {value}
        {unit ? <span className="text-[12px] font-semibold text-ink-2 font-expanded"> {unit}</span> : null}
        {tail ? <span className="text-[12px] font-semibold text-ink-2"> {tail}</span> : null}
      </dd>
      {sub ? <dd className="mt-1 text-meta text-ink-2">{sub}</dd> : null}
    </div>
  );
}

/** A 40 px soft tile holding a 22 px line icon: a program's goal, an exercise's group, a way to add. */
export function Tile({
  children,
  label,
  tone = "signal",
  line = "line",
  className,
}: {
  children: ReactNode;
  /** Accessible name when the icon carries meaning; omit for a decorative tile. */
  label?: string;
  tone?: "signal" | "ink";
  line?: "line" | "glass";
  className?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-soft border [&>svg]:size-[22px]",
        line === "glass" ? "border-tile-line bg-surface" : "border-line bg-surface-2",
        tone === "signal" ? "text-signal-strong" : "text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}
