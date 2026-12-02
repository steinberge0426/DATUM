import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, Repeat, Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { workoutDetail, type DetailExercise, type WorkoutDetail } from "@/server/services/history";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import { formatMinutes, fromKg, formatVolume, weightUnit, type UnitSystem } from "@/domain/units";
import { SET_TYPE_LABEL } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { Chip, Eyebrow, SectionHeading, Skeleton, StatCell, StatRow } from "@/components/ui/primitives";
import { RowList, SoftRow } from "@/components/ui/rows";
import { ConfirmAction } from "@/features/history/confirm-action";
import { isLoaded, setLabel, unitHint } from "@/features/history/set-format";
import { recordHeadline, recordPrevious } from "@/features/progress/record-format";
import { cn } from "@/lib/cn";
import { deleteWorkoutAction } from "../actions";

export const metadata: Metadata = { title: "Workout" };

/*
 * One finished workout, the way the History board reads: the date and name, the totals as one line
 * of figures, any records as soft rows, then each exercise as a small table with column heads
 * (SET / RESULT / LEFT IN TANK). On wide screens the exercises sit two across instead of one table
 * stretched over the whole column (QA V-26).
 */

export default function WorkoutHistoryPage(props: PageProps<"/history/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

const UNIT_CLASS = "text-[12px] font-semibold text-ink-2 font-expanded";
const FIGURE = "font-condensed text-[22px] font-black leading-none tnum";

/** Record labels in plain words ("Estimated 1-rep max", not "Estimated 1RM"). */
const plain = (label: string) => label.replace(/\be1RM\b/g, "estimated 1-rep max").replace(/\b1RM\b/g, "1-rep max");

async function Detail({ params }: { params: PageProps<"/history/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const [data, settings] = await Promise.all([workoutDetail(user.id, id), getSettings(user.id)]);
  if (!data) notFound();
  const { workout: w, exercises, records } = data;
  const units = settings.units;
  const at = w.completedAt ?? w.startedAt;
  const date = dateInTz(at, settings.timezone);
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: settings.timezone });
  const time = clock.format(w.startedAt).toLowerCase();
  const endTime = w.completedAt ? clock.format(w.completedAt).toLowerCase() : null;
  const volume = Math.round(fromKg(w.volumeKg, units));
  const context = w.programName && w.programSlug ? `${w.programName}${w.weekNumber ? `, week ${w.weekNumber}` : ""}${w.dayNumber ? `, day ${w.dayNumber}` : ""}.` : "Open workout.";
  const muscles = w.muscleGroups.length ? ` ${w.muscleGroups.map((m, i) => (i === 0 ? m : m.toLowerCase())).join(", ")}.` : "";

  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="border-b border-line-faint pb-[22px]">
        <Link href="/history" className="-ml-2 inline-flex h-11 items-center gap-1 pl-1 pr-3 text-hint text-ink-2 hover:text-ink">
          <ChevronLeft className="size-5" strokeWidth={1.8} aria-hidden />
          History
        </Link>
        <Eyebrow className="mt-3">
          <time dateTime={date}>{formatDateLabel(date, { weekday: "long", month: "long", day: "numeric" })}</time>
          {endTime ? `. ${time} to ${endTime}.` : `. ${time}.`}
        </Eyebrow>
        <h1 className="mt-3.5 min-w-0 break-words text-display text-[56px] text-ink sm:text-[64px]">{w.name}</h1>
        <p className="mt-3.5 text-[13px] leading-[1.45] text-iron-200">
          {w.programName && w.programSlug ? (
            <>
              <Link href={`/programs/${w.programSlug}`} className="-my-3.5 inline-block py-3.5 font-bold text-ink hover:text-signal-strong">
                {w.programName}
              </Link>
              {context.slice(w.programName.length)}
            </>
          ) : (
            context
          )}
          {muscles}
        </p>
      </header>

      <StatRow className="mt-[22px] border-t-0">
        <StatCell>
          <dt className="text-label text-ink-2">Duration</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-ink">
            {w.durationSec ? formatMinutes(w.durationSec).replace(/\s*min$/, "") : "—"}
            {w.durationSec && formatMinutes(w.durationSec).endsWith("min") ? <span className={cn(UNIT_CLASS, "text-[11px]")}> MIN</span> : null}
          </dd>
        </StatCell>
        <StatCell>
          <dt className="text-label text-ink-2">Sets</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-ink">{w.sets}</dd>
        </StatCell>
        <StatCell grow={1.3}>
          <dt className="text-label text-ink-2">Lifted</dt>
          <dd className="mt-1.5 text-figure text-[26px] text-ink">
            {volume.toLocaleString("en-US")}
            <span className={cn(UNIT_CLASS, "text-[11px]")}> {weightUnit(units).toUpperCase()}</span>
          </dd>
        </StatCell>
      </StatRow>

      {w.notes ? <p className="mt-[18px] rounded-soft border border-line bg-surface px-3.5 py-3 text-[13px] leading-[1.45] text-ink-2">{w.notes}</p> : null}

      {records.length ? <Records records={records} units={units} /> : null}

      <section className="mt-[26px]" aria-labelledby="exercises-title">
        <SectionHeading id="exercises-title" title="Every set" hint={`${exercises.length} ${exercises.length === 1 ? "exercise" : "exercises"}`} />
        {exercises.length ? (
          <ol className="mt-1 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10">
            {withGroupLabels(exercises).map(({ ex, groupLabel }) => (
              <ExerciseBlock key={ex.id} ex={ex} groupLabel={groupLabel} units={units} record={records.some((r) => r.exerciseId === ex.exercise.id)} />
            ))}
          </ol>
        ) : (
          <p className="pt-4 text-sm text-ink-2">No exercises were logged in this workout.</p>
        )}
      </section>

      <div className="mt-8 grid grid-cols-2 gap-2.5 sm:max-w-md">
        <ButtonLink href={`/workout/${w.id}/summary`} variant="secondary" size="lg" className="h-13 w-full">
          View summary
        </ButtonLink>
        <div className="[&>button]:h-13 [&>button]:w-full">
          <ConfirmAction
            action={deleteWorkoutAction.bind(null, w.id)}
            title="Delete this workout?"
            body={
              <>
                <p>
                  <strong className="font-semibold text-ink">{w.name}</strong> on {formatDateLabel(date, { month: "long", day: "numeric" })} will be removed from your history,
                  charts and program progress.
                </p>
                {records.length ? <p className="mt-2">The {records.length === 1 ? "personal record" : `${records.length} personal records`} set in it will no longer count.</p> : null}
              </>
            }
            confirmLabel="Delete workout"
            triggerLabel="Delete workout"
            triggerVariant="danger"
            triggerIcon={<Trash2 className="size-4" />}
          />
        </div>
      </div>
    </div>
  );
}

function withGroupLabels(list: DetailExercise[]) {
  return list.map((ex, i) => {
    if (!ex.groupKey) return { ex, groupLabel: null };
    const sameBefore = list.slice(0, i).filter((e) => e.groupKey === ex.groupKey).length;
    const groupSize = list.filter((e) => e.groupKey === ex.groupKey).length;
    return { ex, groupLabel: groupSize > 1 ? `${ex.groupKey}${sameBefore + 1}` : null };
  });
}

/** New records as soft rows: the lift, what kind of record in plain words, the number on the right. */
function Records({ records, units }: { records: WorkoutDetail["records"]; units: UnitSystem }) {
  return (
    <section className="mt-[26px]" aria-labelledby="records-title">
      <SectionHeading id="records-title" title={records.length === 1 ? "New record" : "New records"} hint={`${records.length} this workout`} />
      <RowList className="mt-3.5">
        {records.map((r) => {
          const was = recordPrevious(r, units);
          return (
            <SoftRow key={r.id} state="logged" className="flex items-center justify-between gap-3.5">
              <span className="min-w-0">
                {r.exerciseDeleted ? (
                  <span className="block truncate text-[14px] font-bold text-ink">{r.exerciseName}</span>
                ) : (
                  <Link href={`/exercises/${r.exerciseSlug}`} className="-my-3 inline-block max-w-full truncate py-3 align-bottom text-[14px] font-bold text-ink hover:text-signal-strong">
                    {r.exerciseName}
                  </Link>
                )}
                <span className="mt-0.5 block text-meta text-ink-2">
                  {plain(r.label)}
                  {was ? `, was ${was}` : ""}
                </span>
              </span>
              <span className={cn(FIGURE, "shrink-0 text-[26px] text-signal-strong")}>{recordHeadline(r, units)}</span>
            </SoftRow>
          );
        })}
      </RowList>
    </section>
  );
}

function ExerciseBlock({ ex, groupLabel, units, record }: { ex: DetailExercise; groupLabel: string | null; units: UnitSystem; record: boolean }) {
  const tt = ex.exercise.trackingType;
  const hint = unitHint(tt, units);
  const hasRir = ex.sets.some((s) => s.rir != null);
  const hasRpe = !hasRir && ex.sets.some((s) => s.rpe != null);
  const hasType = ex.sets.some((s) => s.setType !== "working" && s.setType !== "warmup");
  const hasNote = ex.sets.some((s) => s.note);
  const numbers = setNumbers(ex.sets.map((s) => s.setType));
  const cols: Column[] = [
    { key: "set", head: "Set", track: "52px" },
    { key: "result", head: hint ? `Result, ${hint}` : "Result", align: "left" },
    ...(hasRir ? [{ key: "rir", head: "Left in tank", track: "86px" }] : hasRpe ? [{ key: "rpe", head: "Effort", track: "60px" }] : []),
    ...(hasType ? [{ key: "type", head: "Type", track: "max-content" }] : []),
  ];
  const volume = isLoaded(tt) && ex.volumeKg > 0 ? formatVolume(ex.volumeKg, units) : null;

  return (
    <li className="pt-5">
      <div className="flex items-end justify-between gap-3">
        <h3 className="min-w-0 text-display text-[30px] text-ink [overflow-wrap:anywhere]">
          {groupLabel ? <span className="mr-1.5 text-ink-3">{groupLabel}</span> : null}
          {ex.exercise.deleted ? (
            <span>
              {ex.exercise.name} <span className="text-[12px] font-bold normal-case tracking-normal text-ink-3 [font-stretch:100%]">(deleted exercise)</span>
            </span>
          ) : (
            <Link href={`/exercises/${ex.exercise.slug}`} className="-my-3 inline-block py-3 hover:text-signal-strong">
              {ex.exercise.name}
            </Link>
          )}
        </h3>
        <div className="flex shrink-0 items-center gap-2 pb-1">
          {record ? <Chip tone="signal">Record</Chip> : null}
          {volume ? <span className="text-meta text-ink-2 tnum">{volume}</span> : null}
        </div>
      </div>
      {ex.originalExercise ? (
        <p className="mt-2 flex items-center gap-1.5 text-meta text-ink-2">
          <Repeat className="size-3.5 text-ink-3" aria-hidden />
          <span>
            Substituted for{" "}
            <Link href={`/exercises/${ex.originalExercise.slug}`} className="font-bold text-ink hover:text-signal-strong">
              {ex.originalExercise.name}
            </Link>
            {ex.substitutionReason ? `. ${ex.substitutionReason}` : ""}
          </span>
        </p>
      ) : null}

      {ex.sets.length ? (
        <DataTable label={`${ex.exercise.name} sets`} columns={cols} className="mt-3">
          {ex.sets.map((s, i) => {
            const warm = s.setType === "warmup";
            return (
              <TableRow key={s.id} as="div" columns={cols} className={cn("min-h-[52px] py-2", warm && "bg-surface-sunk border-line-faint")}>
                <Cell column={cols[0]} className={cn("font-semicondensed text-[13px] font-extrabold uppercase tracking-[0.04em] tnum", warm ? "text-ink-3" : "text-ink")}>
                  {numbers[i]}
                </Cell>
                <Cell column={cols[1]} className={cn(FIGURE, "flex flex-wrap items-baseline gap-x-2 gap-y-0.5", warm ? "text-ink-2" : "text-ink")}>
                  <span>{setLabel(s, tt, units)}</span>
                  {s.isPr ? <span className="text-label text-signal-strong">Record</span> : null}
                  {hasNote && s.note ? <span className="w-full text-[11px] font-medium leading-snug text-ink-2 [font-stretch:100%]">{s.note}</span> : null}
                </Cell>
                {hasRir || hasRpe ? (
                  <Cell column={cols[2]} className="text-[15px] font-bold text-ink-2 tnum">
                    {(hasRir ? s.rir : s.rpe) ?? "—"}
                  </Cell>
                ) : null}
                {hasType ? (
                  <Cell column={cols[cols.length - 1]} className="flex justify-center">
                    {s.setType !== "working" && s.setType !== "warmup" ? <Chip>{SET_TYPE_LABEL[s.setType] ?? s.setType}</Chip> : null}
                  </Cell>
                ) : null}
              </TableRow>
            );
          })}
        </DataTable>
      ) : (
        <p className="mt-3 text-meta text-ink-3">Skipped. No sets logged.</p>
      )}
      {ex.sets.length && ex.skippedSets ? (
        <p className="mt-2 text-meta text-ink-3">
          {ex.skippedSets} planned {ex.skippedSets === 1 ? "set" : "sets"} not done.
        </p>
      ) : null}
      {ex.notes ? <p className="mt-2.5 rounded-soft border border-line bg-surface px-3.5 py-3 text-[13px] leading-[1.45] text-ink-2">{ex.notes}</p> : null}
    </li>
  );
}

/** "Warm" for warm-ups, otherwise 01, 02, 03 counting working sets only. */
function setNumbers(types: string[]): string[] {
  let n = 0;
  return types.map((t) => (t === "warmup" ? "Warm" : String(++n).padStart(2, "0")));
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading workout">
      <Skeleton className="h-11 w-24" />
      <Skeleton className="mt-3 h-3 w-56" />
      <Skeleton className="mt-3.5 h-14 w-80 max-w-full" />
      <Skeleton className="mt-3.5 h-3 w-64" />
      <Skeleton className="mt-[22px] h-[74px]" />
      <div className="mt-[26px] lg:grid lg:grid-cols-2 lg:gap-x-10">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="pt-5">
            <Skeleton className="h-8 w-48" />
            <div className="mt-3 space-y-1.5">
              {Array.from({ length: 4 }, (_, j) => (
                <Skeleton key={j} className="h-[52px]" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
