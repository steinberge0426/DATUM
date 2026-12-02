import Link from "next/link";
import type { Program } from "@/server/db/schema";
import { cn } from "@/lib/cn";
import { daysLine, forLine, phaseBlocks, phaseLabelFits, phaseSentence } from "./labels";
import { GoalTile } from "./goal-icon";

type RowProgram = Pick<Program, "slug" | "name" | "tagline" | "goal" | "difficulty" | "durationWeeks" | "daysPerWeek"> & {
  weeks: { weekNumber: number; name: string | null; isDeload: boolean }[];
  dayNames: string[];
};

/**
 * One program in the library: a tinted head band with the goal tile and the name, the tagline as
 * the headline, the weeks as a thin phase line with the blocks named under it, and two quiet fact
 * lines. The whole row is one link (`li > a`, which the journey specs count).
 */
export function ProgramRow({ program: p, isCurrent }: { program: RowProgram; isCurrent?: boolean }) {
  const blocks = phaseBlocks(p.weeks);
  const cols = `repeat(${Math.max(p.durationWeeks, 1)}, minmax(0, 1fr))`;
  return (
    <li className="min-w-0">
      <Link
        href={`/programs/${p.slug}`}
        aria-current={isCurrent ? "true" : undefined}
        className={cn("block overflow-hidden rounded-soft border bg-surface text-ink transition-colors", isCurrent ? "border-logged-line" : "border-line hover:border-line-strong")}
      >
        <span className="block border-b border-[rgb(91_145_255/0.22)] bg-hot px-3.5 py-3.5 shadow-[inset_0_0_24px_rgb(61_126_255/var(--glow-a))]">
          <span className="flex items-center gap-3">
            <GoalTile goal={p.goal} line="glass" />
            <span className="block min-w-0 truncate text-display text-[28px] leading-none">{p.name}</span>
          </span>
        </span>
        <span className="block px-3.5 pb-4 pt-3.5">
          {p.tagline ? <span className="block text-[17px] font-bold leading-[1.3] text-ink font-nav">{p.tagline}</span> : null}
          {blocks.length ? (
            <>
              <span role="img" aria-label={phaseSentence(blocks)} className="mt-4 grid gap-0.5" style={{ gridTemplateColumns: cols }}>
                {blocks.map((b) => (
                  <span key={b.start} className={cn("block h-[3px] rounded-bar", b.easy ? "bg-iron-740" : "bg-iron-650")} style={{ gridColumn: `span ${b.span}` }} />
                ))}
              </span>
              <span aria-hidden="true" className="mt-1.5 grid gap-0.5" style={{ gridTemplateColumns: cols }}>
                {blocks.map((b) => (
                  <span key={b.start} className="block overflow-visible whitespace-nowrap text-center text-[11px] font-semibold leading-[1.2] text-ink-2" style={{ gridColumn: `span ${b.span}` }}>
                    {phaseLabelFits(b, p.durationWeeks) ? b.label : ""}
                  </span>
                ))}
              </span>
            </>
          ) : null}
          <span className={cn("mt-3.5 block text-meta", isCurrent ? "text-iron-200" : "text-ink-2")}>{daysLine(p.durationWeeks, p.daysPerWeek, p.dayNames)}</span>
          <span className="mt-1 block text-meta text-ink-2">{isCurrent ? "Your current program." : forLine(p.goal, p.difficulty)}</span>
        </span>
      </Link>
    </li>
  );
}
