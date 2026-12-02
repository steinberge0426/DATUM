import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { PlasmaBlob } from "./plasma";

/*
 * The program's own data as the picture (design review D-5): a 12-week line and a sessions grid.
 * Both put every label on the grid's own columns so "WEEK 6, NOW" sits under week 6.
 */

export type TimelineBlock = { label: string; span: number; easy?: boolean };

/**
 * One thin cell per week. Weeks in the current block are blue, this week is the white-hot core,
 * easy weeks are dimmer, everything else quiet. Only the current block is named.
 */
export function Timeline12({
  blocks,
  currentWeek,
  weeks = 12,
  label,
  className,
}: {
  blocks: TimelineBlock[];
  currentWeek: number;
  weeks?: number;
  label: string;
  className?: string;
}) {
  const cells: { week: number; block: TimelineBlock; now: boolean; current: boolean }[] = [];
  let week = 1;
  let currentStart = 1;
  let current: TimelineBlock | null = null;
  for (const block of blocks) {
    const start = week;
    for (let i = 0; i < block.span; i++, week++) {
      const inBlock = currentWeek >= start && currentWeek < start + block.span;
      cells.push({ week, block, now: week === currentWeek, current: inBlock });
      if (inBlock && !current) {
        current = block;
        currentStart = start;
      }
    }
  }
  const style = { "--n": weeks } as CSSProperties;
  const description = blocks.map((b, i) => `${b.label}, ${b.span === 1 ? "1 week" : `${b.span} weeks`}${i < blocks.length - 1 ? ";" : "."}`).join(" ");
  return (
    <div role="img" aria-label={`${label}. ${description}${current ? ` You are in ${current.label}, week ${currentWeek}.` : ""}`} className={className} style={style}>
      <div className="grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-[3px]">
        {cells.map((c) => (
          <span
            key={c.week}
            className={cn(
              "block h-1 rounded-bar",
              c.now ? "bg-core shadow-[0_0_10px_rgb(61_126_255/var(--glow-halo))]" : c.current ? "bg-signal shadow-halo" : c.block.easy ? "bg-iron-760" : "bg-iron-600",
            )}
          />
        ))}
      </div>
      <div aria-hidden="true" className="mt-2 grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-[3px] whitespace-nowrap text-[10px] font-bold tracking-[0.06em] text-ink-3 tnum">
        <span className="col-[1/span_3] justify-self-start">WEEK 1</span>
        {current ? (
          <span className="justify-self-center text-signal-strong" style={{ gridColumn: `${currentStart} / span ${current.span}` }}>
            {current.label}, weeks {currentStart}–{currentStart + current.span - 1}
          </span>
        ) : null}
        <span className="col-[span_3/-1] justify-self-end">WEEK {weeks}</span>
      </div>
    </div>
  );
}

/** `next` is a single filled cell: the first workout of a program nobody has started yet. */
export type SessionCell = "done" | "now" | "next" | "later";

/**
 * The 12 × 4 grid of workouts, one column per week: done in chalk, this week outlined in blue,
 * the rest quiet. Labels sit on the grid columns; a legend explains the three fills.
 */
export function SessionGrid({
  weeks,
  perWeek,
  cells,
  currentWeek,
  label,
  legend = false,
  emitter = false,
  nowLabel,
  className,
}: {
  weeks: number;
  perWeek: number;
  /** Week-major: cells[(week - 1) * perWeek + session]. */
  cells: SessionCell[];
  currentWeek?: number;
  label: string;
  legend?: boolean;
  /** Breathe a small plasma field over the current column. */
  emitter?: boolean;
  /** The middle label, e.g. "WEEK 6, NOW"; defaults to the current week. */
  nowLabel?: ReactNode;
  className?: string;
}) {
  const style = { "--n": weeks } as CSSProperties;
  // Render session-major so each grid column is a week.
  const ordered: { key: string; state: SessionCell }[] = [];
  for (let s = 0; s < perWeek; s++) for (let w = 0; w < weeks; w++) ordered.push({ key: `${w}-${s}`, state: cells[w * perWeek + s] ?? "later" });
  const mid = currentWeek ?? Math.ceil(weeks / 2);
  const midStart = Math.max(1, Math.min(weeks - 4, mid - 2));
  const columnWidth = `calc((100% - ${(weeks - 1) * 4}px) / ${weeks})`;
  return (
    <div className={cn("relative", className)} style={style}>
      {emitter && currentWeek ? (
        <PlasmaBlob motion="breathe" blur={22} style={{ width: 120, height: 110, top: -40, left: `calc(${columnWidth} * ${currentWeek - 1} + ${(currentWeek - 1) * 4}px - 50px)` }} />
      ) : null}
      <div role="img" aria-label={label} className="relative grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-1">
        {ordered.map((c) => (
          <span key={c.key} className={cn("block h-3.5", c.state === "done" ? "bg-chalk" : c.state === "now" ? "border border-signal-strong bg-transparent shadow-halo" : c.state === "next" ? "bg-signal shadow-[0_0_4px_rgb(61_126_255/0.5)]" : "bg-surface-3")} />
        ))}
      </div>
      <div aria-hidden="true" className="relative mt-1.5 grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-1 whitespace-nowrap text-[10px] font-bold tracking-[0.06em] text-ink-3 tnum">
        <span className="col-[1/span_3] justify-self-start">WEEK 1</span>
        <span className="justify-self-center" style={{ gridColumn: `${midStart} / span 5` }}>
          {nowLabel ?? (currentWeek ? `WEEK ${currentWeek}, NOW` : `WEEK ${mid}`)}
        </span>
        <span className="col-[span_3/-1] justify-self-end">WEEK {weeks}</span>
      </div>
      {legend ? (
        <div aria-hidden="true" className="relative mt-3 flex items-center gap-4 whitespace-nowrap text-[11px] font-semibold text-ink-2">
          <span className="flex items-center gap-1.5"><span className="size-2.5 bg-chalk" />done</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 border border-signal-strong" />this week</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 bg-surface-3" />to come</span>
        </div>
      ) : null}
    </div>
  );
}
