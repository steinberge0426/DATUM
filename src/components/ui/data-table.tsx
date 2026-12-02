import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { HotRow, RowList, SoftRow, type HotRowState, type SoftRowState } from "./rows";

/*
 * The small tables the boards use everywhere (sets, lifts, entries, foods, weeks): a head row of
 * small caps and one soft row per record, both laid out on the same column template so heads and
 * cells share their centres. Numeric columns are centred; the one text column may sit left.
 *
 * Rendered as ARIA-role divs rather than <table>: the rows are rounded rectangles with gaps, and
 * the e2e specs query `getByRole("table")` / `getByRole("row")`, which the roles satisfy.
 */

export type Column = {
  key: string;
  head: ReactNode;
  align?: "left" | "center" | "right";
  /** A CSS track; defaults to an equal share (`minmax(0, 1fr)`). */
  track?: string;
};

export function tableTemplate(columns: readonly Column[]): string {
  return columns.map((c) => c.track ?? "minmax(0, 1fr)").join(" ");
}

const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

export function DataTable({
  columns,
  label,
  children,
  className,
  as = "div",
}: {
  columns: readonly Column[];
  label: string;
  children: ReactNode;
  className?: string;
  as?: "div" | "ol" | "ul";
}) {
  const style = { "--cols": tableTemplate(columns) } as CSSProperties;
  return (
    <div role="table" aria-label={label} className={className} style={style}>
      <div role="row" className="grid grid-cols-[var(--cols)] gap-x-3.5 border border-transparent px-3.5 pb-1 text-label text-ink-2" aria-hidden="true">
        {columns.map((c) => (
          <span key={c.key} className={cn("truncate", ALIGN[c.align ?? "center"])}>
            {c.head}
          </span>
        ))}
      </div>
      <RowList as={as} role="rowgroup">
        {children}
      </RowList>
    </div>
  );
}

type RowBase = {
  columns: readonly Column[];
  /** Indents the first cell for a child record (a drop set under its set) without moving the columns. */
  child?: boolean;
  className?: string;
  children: ReactNode;
  as?: "li" | "div" | "a" | "button";
} & Record<string, unknown>;

/** A record row with the quiet / next / logged states. */
export function TableRow({ columns, state, child, className, children, as = "li", ...rest }: RowBase & { state?: SoftRowState }) {
  return (
    <SoftRow as={as} role="row" state={state} cols={tableTemplate(columns)} className={cn("px-3.5 py-2.5", child && "[&>:first-child]:pl-5", className)} {...rest}>
      {children}
    </SoftRow>
  );
}

/** A record row with the done / now / later time states (weeks, volume by week). */
export function TimedRow({ columns, state, child, className, children, as = "li", ...rest }: RowBase & { state?: HotRowState }) {
  return (
    <HotRow as={as} role="row" state={state} cols={tableTemplate(columns)} className={cn("px-3.5 py-2.5", child && "[&>:first-child]:pl-5", className)} {...rest}>
      {children}
    </HotRow>
  );
}

/** One cell; alignment follows its column. Give numerals `data-num` so a timed row can recolour them. */
export function Cell({ column, className, children, ...rest }: { column: Column; className?: string; children?: ReactNode } & Record<string, unknown>) {
  return (
    <span role="cell" className={cn("min-w-0", ALIGN[column.align ?? "center"], className)} {...rest}>
      {children}
    </span>
  );
}

/** Something that spans the whole row under the cells: a note, a tag line, a picker. */
export function RowSpan({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("col-span-full", className)}>{children}</span>;
}
