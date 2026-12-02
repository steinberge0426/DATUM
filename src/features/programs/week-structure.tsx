import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { programWeek, shortDayName, type HeroCell } from "@/server/services/program-library";
import { phaseWord, repRange, restWords, tempoWords, TECHNIQUE_PLAIN } from "@/lib/format";
import { Card, Skeleton } from "@/components/ui/primitives";
import { HotRow, RowList, type HotRowState } from "@/components/ui/rows";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import type { WeekProgress } from "@/domain/schedule";

type WeekRow = { id: string; weekNumber: number; name: string | null; notes: string | null; isDeload: boolean; days: { id: string; name: string }[] };

/* ------------------------------------------------------------------ */
/* Week by week                                                        */
/* ------------------------------------------------------------------ */

/**
 * One session block in a week row: done is a filled mark (chalk this week, the row's dim grey once
 * the week is gone, via `data-mark`), this week's open slots are outlined, a past week's miss is dim
 * grey, and weeks to come show a hairline.
 */
function SessionBlock({ cell, week, currentWeek }: { cell: HeroCell | null; week: number; currentWeek: number | null }) {
  const now = currentWeek != null && week === currentWeek;
  const past = currentWeek != null && week < currentWeek;
  return (
    <span
      aria-hidden="true"
      data-mark={cell === "done" ? "" : undefined}
      className={cn(
        "block h-3.5 w-full rounded-bar border",
        cell === "done" ? "border-transparent bg-chalk" : now ? "border-signal-strong bg-transparent shadow-halo" : past ? "border-iron-600 bg-iron-600" : "border-line bg-transparent",
      )}
    />
  );
}

/**
 * Weeks as a table: WEEK, PHASE and one column per training day, the day names once as column heads
 * (design review D-13). Each row is a soft rectangle with a time state: weeks gone by grey out, this
 * week is lit, weeks to come stay quiet. A row toggles `?week=N`, which renders that week's days under it.
 */
export function WeekList({
  slug,
  weeks,
  openWeek,
  progress,
  cells,
  currentWeek,
  daysPerWeek,
  children,
}: {
  slug: string;
  weeks: WeekRow[];
  openWeek: number | null;
  progress: WeekProgress[] | null;
  /** Week-major session states from the hero; null when not enrolled here. */
  cells: HeroCell[] | null;
  currentWeek: number | null;
  daysPerWeek: number;
  children?: ReactNode;
}) {
  const dayHeads = (weeks[0]?.days ?? []).map((d) => shortDayName(d.name));
  // The week numeral needs little room; the phase word needs the most ("Learn the lifts", "Intensify").
  const days = Math.max(daysPerWeek, dayHeads.length, 1);
  const cols = `40px minmax(0, ${days >= 5 ? 2 : 1.5}fr) repeat(${days}, minmax(0, 1fr))`;
  const style = { "--cols": cols } as CSSProperties;
  return (
    <div style={style}>
      <div aria-hidden="true" className="grid grid-cols-[var(--cols)] gap-x-1 border-b border-line px-[15px] pb-2 pt-3 text-center text-[10px] font-bold uppercase tracking-[0.04em] text-ink-2 font-semicondensed">
        <span>Week</span>
        <span>Phase</span>
        {dayHeads.map((d, i) => (
          <span key={i} className="truncate">
            {d}
          </span>
        ))}
      </div>
      <RowList as="ol" className="mt-2.5">
        {weeks.map((w) => {
          const open = openWeek === w.weekNumber;
          const p = progress?.find((x) => x.weekNumber === w.weekNumber) ?? null;
          const phase = phaseWord(w.name, w.isDeload) || "Week";
          const state: HotRowState = currentWeek == null ? "later" : w.weekNumber < currentWeek ? "done" : w.weekNumber === currentWeek ? "now" : "later";
          const count = p ? `${p.completed} of ${p.total} done` : "";
          const aria =
            state === "done"
              ? `Week ${w.weekNumber}, ${phase}, ${count}${p?.missed ? `, ${p.missed} missed` : ""}. Tap to see what you lifted`
              : state === "now"
                ? `Week ${w.weekNumber}, ${phase}, this week, ${count}. Tap to open`
                : `Week ${w.weekNumber}, ${phase}. Tap to open`;
          return (
            <li key={w.id} id={`week-${w.weekNumber}`} className="scroll-mt-24">
              <HotRow
                as={Link}
                state={state}
                href={open ? `/programs/${slug}` : `/programs/${slug}?week=${w.weekNumber}#week-${w.weekNumber}`}
                scroll={false}
                aria-expanded={open}
                aria-label={aria}
                cols={cols}
                className={cn("h-[58px] gap-x-1 px-3.5 py-0 text-center transition-colors", open && state !== "now" && "border-line-strong")}
              >
                <span data-num className="text-[28px] font-black leading-none font-condensed tnum">
                  {w.weekNumber}
                </span>
                <span className={cn("min-w-0 truncate text-[11px] font-semibold font-cta", state === "now" ? "text-ink" : state === "done" ? "text-iron-650" : "text-iron-200")}>{phase}</span>
                {Array.from({ length: days }, (_, d) => (
                  <SessionBlock key={d} cell={cells ? (cells[(w.weekNumber - 1) * daysPerWeek + d] ?? null) : null} week={w.weekNumber} currentWeek={currentWeek} />
                ))}
              </HotRow>
              {open ? (
                <div className="pb-2 pt-3">
                  {w.notes ? <p className="mb-3 text-[13px] leading-[1.5] text-ink-2">{w.notes}</p> : null}
                  {children}
                </div>
              ) : null}
            </li>
          );
        })}
      </RowList>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* A day's exercises as a table                                        */
/* ------------------------------------------------------------------ */

export const DAY_COLS: readonly Column[] = [
  { key: "exercise", head: "Exercise", align: "left" },
  { key: "sets", head: "Sets × reps", track: "72px" },
  { key: "rest", head: "Rest", track: "52px" },
];

export type DayTableExercise = {
  id: string;
  groupKey: string | null;
  restSec: number | null;
  tempo: string | null;
  technique: string;
  notes: string | null;
  warmupSets?: number;
  exercise: { slug: string; name: string };
  prescription: { sets: number; repsMin: number; repsMax: number; durationSec?: number | null; distanceM?: number | null } | null;
  sets: unknown[];
};

/** "4 × 6–8" / "3 × 45 sec" / "3 × 20 m": the SETS × REPS cell, read under the column head that names it. */
function setsCell(e: DayTableExercise): string {
  const p = e.prescription;
  if (!p) return `${e.sets.length} sets`;
  if (p.durationSec) return `${p.sets} × ${p.durationSec} sec`;
  if (p.distanceM) return `${p.sets} × ${p.distanceM} m`;
  return `${p.sets} × ${repRange(p.repsMin, p.repsMax)}`;
}

/** A technique as the few plain words under a name (the term kept, three plain words after it). */
const TECHNIQUE_NOTE: Record<string, string> = {
  drop_set: `Last set is a ${TECHNIQUE_PLAIN.drop_set}.`,
  rest_pause: `Last set is ${TECHNIQUE_PLAIN.rest_pause}.`,
  myo_reps: `Last set: ${TECHNIQUE_PLAIN.myo_reps}.`,
  amrap: `Last set: ${TECHNIQUE_PLAIN.amrap}.`,
  failure: "Last set to failure.",
  isometric: "Hold steady.",
  cluster: `${TECHNIQUE_PLAIN.cluster.charAt(0).toUpperCase()}${TECHNIQUE_PLAIN.cluster.slice(1)}.`,
  partials: `${TECHNIQUE_PLAIN.partials.charAt(0).toUpperCase()}${TECHNIQUE_PLAIN.partials.slice(1)}.`,
};

/** The one-line twist under a name: tempo in words, a technique with its plain gloss, warm-ups. */
function noteFor(e: DayTableExercise): string {
  const bits: string[] = [];
  const tempo = tempoWords(e.tempo).replace(/^Tempo:\s*/, "");
  if (tempo) bits.push(tempo.charAt(0).toUpperCase() + tempo.slice(1));
  const tech = TECHNIQUE_NOTE[e.technique];
  if (tech) bits.push(tech);
  if (e.warmupSets) bits.push(`${e.warmupSets} warm-up ${e.warmupSets === 1 ? "set" : "sets"} first.`);
  return bits.join(" ");
}

/** EXERCISE / SETS × REPS / REST, one soft row per exercise, with the pairing note when a rest is "none". */
export function DayTable({ exercises, label }: { exercises: DayTableExercise[]; label: string }) {
  const rests = exercises.map((e) => (e.restSec ? restWords(e.restSec) : "none"));
  const paired = rests.includes("none");
  return (
    <>
      <DataTable columns={DAY_COLS} label={label} as="ol" className="[&>[role=row]]:px-3 [&>[role=row]]:pt-3 [&>[role=row]]:text-[10px] [&>[role=row]]:tracking-[0.06em] [&>[role=row]]:text-ink-3">
        {exercises.map((e, i) => {
          const note = noteFor(e);
          return (
            <TableRow key={e.id} columns={DAY_COLS} className="min-h-[50px] px-3 py-2.5">
              <Cell column={DAY_COLS[0]}>
                <Link href={`/exercises/${e.exercise.slug}`} className="block text-[13px] font-bold leading-[1.25] text-ink hover:text-signal-soft">
                  {e.exercise.name}
                </Link>
                {note ? <span className="mt-0.5 block text-[11px] font-medium leading-[1.3] text-ink-3">{note}</span> : null}
              </Cell>
              <Cell column={DAY_COLS[1]} className="whitespace-nowrap text-[16px] font-extrabold leading-none text-ink font-semicondensed tnum">
                {setsCell(e)}
              </Cell>
              <Cell column={DAY_COLS[2]} className={cn("whitespace-nowrap text-meta", rests[i] === "none" ? "text-ink-3" : "text-iron-200")}>
                {rests[i]}
              </Cell>
            </TableRow>
          );
        })}
      </DataTable>
      {paired ? <p className="mt-2.5 text-[11px] leading-[1.4] text-ink-3">None under rest: go straight into the next exercise, then rest after the pair.</p> : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* A week's days                                                       */
/* ------------------------------------------------------------------ */

export async function WeekDetail({ programId, weekNumber }: { programId: string; weekNumber: number }) {
  const data = await programWeek(programId, weekNumber);
  if (!data || data.days.length === 0) return <p className="text-sm text-ink-2">This week has no training days yet.</p>;
  return (
    <div className="grid gap-3 xl:grid-cols-2">
      {data.days.map((d) => (
        <Card key={d.id} as="article" id={`week-${weekNumber}-day-${d.dayNumber}`} aria-labelledby={`week-${weekNumber}-day-${d.dayNumber}-title`} className="scroll-mt-24 bg-surface-2 p-3.5">
          <header className="flex items-center justify-between gap-3">
            <h3 id={`week-${weekNumber}-day-${d.dayNumber}-title`} className="min-w-0 text-display text-[22px] text-ink">
              {d.name}
            </h3>
            <span className="relative -top-px shrink-0 text-meta text-ink-2 tnum">About {d.estimatedMinutes} min</span>
          </header>
          {d.focus ? <p className="mt-1.5 text-meta text-ink-2">{d.focus}</p> : null}
          <div className="mt-1">
            <DayTable exercises={d.exercises} label={`${d.name} exercises`} />
          </div>
          {d.notes ? <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">{d.notes}</p> : null}
        </Card>
      ))}
    </div>
  );
}

export function WeekDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading week" className="grid gap-3 xl:grid-cols-2">
      {Array.from({ length: 2 }, (_, i) => (
        <Skeleton key={i} className="h-64" />
      ))}
    </div>
  );
}
