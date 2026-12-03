import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { recordsOverview, type BestRecord, type ExerciseRecords } from "@/server/services/analytics";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import type { RecordKind } from "@/domain/records";
import type { UnitSystem } from "@/domain/units";
import { ButtonLink } from "@/components/ui/button";
import { Cell, DataTable, TableRow, tableTemplate, type Column } from "@/components/ui/data-table";
import { SectionHeading, Skeleton, StatCell, StatRow } from "@/components/ui/primitives";
import { RowList, SoftRow } from "@/components/ui/rows";
import { recordHeadline, recordPrevious, recordSource } from "@/features/progress/record-format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Records" };

/*
 * Personal records in the board vocabulary: the three counts as one line of figures, then every
 * lift's bests as a small table with column heads (RECORD / BEST / WHEN) in a soft row, and the
 * newest records as a table. No eyebrow (design review D-1), no "E1RM" (plain words), 44 px links.
 */

export default function RecordsPage() {
  return (
    <>
      <Link href="/progress" className="-ml-2 inline-flex h-11 items-center gap-1 pl-1 pr-3 text-hint text-ink-2 hover:text-ink">
        <ChevronLeft className="size-5" strokeWidth={1.8} aria-hidden />
        Progress
      </Link>
      <header className="mt-3 border-b border-line-faint pb-[22px]">
        <h1 className="text-display text-[48px] text-ink sm:text-[64px]">Records</h1>
      </header>
      <Suspense fallback={<RecordsSkeleton />}>
        <Records />
      </Suspense>
    </>
  );
}

/** "2026-12-01" → "12.01" (the journal stamp the e2e suite reads). */
const stamp = (iso: string) => iso.slice(5).replace("-", ".");

const KINDS = [
  { name: "Estimated 1-rep max", desc: "The best single lift your sets predict." },
  { name: "Heaviest", desc: "The most weight lifted." },
  { name: "Most reps", desc: "For bodyweight moves." },
];

const FIGURE = "font-condensed text-[22px] font-black leading-none text-ink tnum";
const UNIT = "text-[11px] font-semibold text-ink-2 font-expanded";

async function Records() {
  const user = await requireUser();
  const [settings, data] = await Promise.all([getSettings(user.id), recordsOverview(user.id, { timelineLimit: 40 })]);
  const units = settings.units;
  const tz = settings.timezone;
  const fmtDate = (ms: number, year = false) => formatDateLabel(dateInTz(ms, tz), { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

  if (!data.perExercise.length) {
    return (
      <div className="py-10 sm:py-14">
        <div aria-hidden className="max-w-sm rounded-soft border border-line bg-surface p-4 opacity-60">
          <span className="block h-2.5 w-14 rounded-bar bg-surface-3" />
          <span className="mt-3 block h-10 w-[70%] rounded-soft bg-surface-2" />
        </div>
        <h2 className="text-display mt-7 text-[44px] text-ink">
          No records yet.
          <br />
          They&apos;re coming.
        </h2>
        <p className="mt-3.5 max-w-[30ch] text-sm leading-relaxed text-ink-2">Your first workout sets the baseline. Beat it, by weight, reps or estimated max, and the record appears here.</p>
        <RowList className="mt-6 max-w-md">
          {KINDS.map((k) => (
            <SoftRow key={k.name} className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-bold text-ink">{k.name}</span>
              <span className="text-right text-meta text-ink-2">{k.desc}</span>
            </SoftRow>
          ))}
        </RowList>
        <ButtonLink href="/workout" variant="primary" size="xl" className="mt-6 w-full sm:w-auto">
          Start a workout
        </ButtonLink>
      </div>
    );
  }

  const recentCols: Column[] = [
    { key: "date", head: "Date", track: "52px" },
    { key: "lift", head: "Lift", align: "left" },
    { key: "best", head: "Best", track: "max-content", align: "right" },
  ];

  return (
    <div className="animate-[var(--animate-rise)]">
      <StatRow className="mt-[22px] border-t-0">
        <StatCell>
          <dt className="text-label text-ink-2">Records</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-ink">{data.totalPrs}</dd>
        </StatCell>
        <StatCell>
          <dt className="text-label whitespace-nowrap text-ink-2">Last 90 days</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-signal-strong">{data.prs90d}</dd>
        </StatCell>
        <StatCell>
          <dt className="text-label text-ink-2">Lifts</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-ink">{data.perExercise.length}</dd>
        </StatCell>
      </StatRow>

      <div className="mt-[26px] grid gap-[26px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10">
        <section aria-labelledby="bests-title">
          <SectionHeading id="bests-title" title="Current bests" hint={`${data.perExercise.length} ${data.perExercise.length === 1 ? "lift" : "lifts"}`} />
          <RowList className="mt-3.5">
            {data.perExercise.map((r) => (
              <ExerciseBests key={r.exercise.id} r={r} units={units} fmtDate={fmtDate} />
            ))}
          </RowList>
        </section>

        <section aria-labelledby="timeline-title">
          <SectionHeading id="timeline-title" title="Recent" hint="Newest first" />
          {data.timeline.length ? (
            <DataTable as="ol" label="Recent records" columns={recentCols} className="mt-3.5 [&>[role=row]]:px-3">
              {data.timeline.map((t) => {
                const d = dateInTz(t.achievedAt, tz);
                const was = recordPrevious(t, units);
                const cells = (
                  <>
                    <Cell column={recentCols[0]}>
                      <time dateTime={d} className="font-semicondensed text-[15px] font-extrabold text-ink-2 tnum">
                        <span aria-hidden>{stamp(d)}</span>
                        <span className="sr-only">{fmtDate(t.achievedAt, true)}</span>
                      </time>
                    </Cell>
                    <Cell column={recentCols[1]} className="min-w-0">
                      <span className="block truncate text-[14px] font-bold text-ink">{t.exercise.name}</span>
                      <span className="mt-0.5 block truncate text-meta text-ink-2">{plainLabel(t.label)}</span>
                    </Cell>
                    <Cell column={recentCols[2]} className="whitespace-nowrap">
                      <span className={cn(FIGURE, "block")}>{recordHeadline(t, units)}</span>
                      {was ? <span className="mt-0.5 block text-meta text-ink-3 tnum">was {was}</span> : null}
                    </Cell>
                  </>
                );
                return t.workoutId ? (
                  <TableRow key={t.id} columns={recentCols} interactive className="block p-0">
                    <Link href={`/history/${t.workoutId}`} className="grid min-h-[58px] items-center gap-x-3.5 px-3 py-2.5 text-ink no-underline" style={{ gridTemplateColumns: tableTemplate(recentCols) }}>
                      {cells}
                    </Link>
                  </TableRow>
                ) : (
                  <TableRow key={t.id} columns={recentCols} className="min-h-[58px] px-3 py-2.5">
                    {cells}
                  </TableRow>
                );
              })}
            </DataTable>
          ) : (
            <div className="mt-3.5 py-4">
              <p className="text-display text-[32px] text-ink">No improvements yet</p>
              <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">Your first workouts set the baseline. Beat one of them and it shows up here.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** "Estimated 1RM" → "Estimated 1-rep max": the service's label in the owner's plain words. */
const plainLabel = (label: string) => label.replace(/\b1RM\b/g, "1-rep max");

const BEST_COLS: Column[] = [
  { key: "kind", head: "Record", align: "left" },
  { key: "best", head: "Best", track: "max-content", align: "right" },
  { key: "when", head: "When", track: "max-content", align: "right" },
];

/** One lift: its name, then a small table of its bests (what kind, the number, the day it happened). */
function ExerciseBests({ r, units, fmtDate }: { r: ExerciseRecords; units: UnitSystem; fmtDate: (ms: number, year?: boolean) => string }) {
  const loaded = r.exercise.trackingType === "weight_reps" || r.exercise.trackingType === "bodyweight_reps";
  const cells: { label: string; kind: RecordKind; best: BestRecord | null }[] = [
    ...(loaded
      ? [
          { label: "Estimated 1-rep max", kind: "est_1rm" as const, best: r.est1rm },
          { label: "Heaviest", kind: "max_weight" as const, best: r.maxWeight },
          { label: "Best set", kind: "best_set_volume" as const, best: r.bestSet },
        ]
      : []),
    ...(r.maxReps || !loaded ? [{ label: "Most reps", kind: "max_reps" as const, best: r.maxReps }] : []),
  ].filter((c) => c.best);
  return (
    <SoftRow className="px-3.5 pt-3.5 pb-2.5">
      {r.exercise.deleted ? (
        <p className="text-display text-[24px] text-ink">
          {r.exercise.name} <span className="text-[12px] font-bold normal-case tracking-normal text-ink-3 [font-stretch:100%]">(deleted exercise)</span>
        </p>
      ) : (
        <Link href={`/exercises/${r.exercise.slug}`} className="-my-3 inline-block py-3 text-display text-[24px] text-ink hover:text-signal-strong">
          {r.exercise.name}
        </Link>
      )}
      <div role="table" aria-label={`${r.exercise.name} records`} className="mt-3" style={{ "--cols": tableTemplate(BEST_COLS) } as React.CSSProperties}>
        <div role="row" className="grid grid-cols-[var(--cols)] gap-x-3.5 border-b border-line-faint pb-1.5 text-label text-ink-2" aria-hidden="true">
          {BEST_COLS.map((c) => (
            <span key={c.key} className={c.align === "right" ? "text-right" : "text-left"}>
              {c.head}
            </span>
          ))}
        </div>
        <div role="rowgroup">
          {cells.map((c) => {
            const b = c.best!;
            const source = recordSource({ kind: c.kind, weightKg: b.weightKg, reps: b.reps }, units);
            const when = fmtDate(b.achievedAt, true);
            return (
              <div key={c.kind} role="row" className="grid min-h-11 grid-cols-[var(--cols)] items-center gap-x-3.5 py-1">
                <span role="cell" className="min-w-0">
                  <span className="block text-[13px] font-bold text-ink">{c.label}</span>
                  {source ? <span className="block text-meta text-ink-3 tnum">{source}</span> : null}
                </span>
                <span role="cell" className={cn(FIGURE, "whitespace-nowrap text-right")}>
                  {recordHeadline({ kind: c.kind, value: b.value, weightKg: b.weightKg, reps: b.reps }, units)}
                </span>
                <span role="cell" className={cn("whitespace-nowrap text-right text-meta tnum", UNIT, "text-[12px]")}>
                  {b.workoutId ? (
                    <Link href={`/history/${b.workoutId}`} className="-my-3.5 inline-block py-3.5 text-ink-2 hover:text-ink">
                      {when}
                    </Link>
                  ) : (
                    when
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </SoftRow>
  );
}

function RecordsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading records">
      <Skeleton className="mt-[22px] h-[74px]" />
      <div className="mt-[26px] grid gap-[26px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-x-10">
        <div>
          <Skeleton className="h-3 w-28" />
          <div className="mt-4 space-y-1.5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        </div>
        <div>
          <Skeleton className="h-3 w-20" />
          <div className="mt-4 space-y-1.5">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-[58px]" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
