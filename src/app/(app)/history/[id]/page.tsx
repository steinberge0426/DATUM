import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowUpRight, Repeat, Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { workoutDetail, type DetailExercise, type WorkoutDetail } from "@/server/services/history";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import { formatMinutes, fromKg, formatVolume, weightUnit, type UnitSystem } from "@/domain/units";
import { SET_TYPE_LABEL } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { ConfirmAction } from "@/features/history/confirm-action";
import { isLoaded, setLabel, unitHint } from "@/features/history/set-format";
import { recordHeadline, recordPrevious } from "@/features/progress/record-format";
import { cn } from "@/lib/cn";
import { deleteWorkoutAction } from "../actions";

export const metadata: Metadata = { title: "Workout" };

export default function WorkoutHistoryPage(props: PageProps<"/history/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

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
  const time = clock.format(w.startedAt);
  const endTime = w.completedAt ? clock.format(w.completedAt) : null;
  const volume = Math.round(fromKg(w.volumeKg, units));
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="-mt-2 border-b border-line pb-6">
        <Link href="/history" className="-ml-2 inline-flex h-11 items-center gap-1.5 rounded-soft px-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
          <ArrowLeft className="size-4" aria-hidden /> History
        </Link>
        <p className="mt-2.5 text-label text-ink-2">
          <time dateTime={date}>{formatDateLabel(date, { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</time>
          <span>
            {" · "}
            {time}
            {endTime ? ` – ${endTime}` : ""}
          </span>
        </p>
        <h1 className="text-display mt-2 text-[56px] text-ink sm:text-[64px]">{w.name}</h1>
        <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2">
          {w.programName && w.programSlug ? (
            <>
              <Link href={`/programs/${w.programSlug}`} className="hover:text-ink">
                {w.programName}
              </Link>
              {w.weekNumber ? (
                <span>
                  {" — "}week {pad(w.weekNumber)}
                  {w.dayNumber ? ` / day ${pad(w.dayNumber)}` : ""}
                </span>
              ) : null}
            </>
          ) : (
            "Open session"
          )}
          {w.muscleGroups.length ? <span className="text-ink-3"> · {w.muscleGroups.join(" / ")}</span> : null}
        </p>
      </header>

      <StatGrid cols={4} className="border-t-0">
        <Big label="Duration" value={w.durationSec ? formatMinutes(w.durationSec) : "—"} />
        <Big label="Sets" value={String(w.sets)} />
        <Big label="Volume" value={volume.toLocaleString("en-US")} unit={weightUnit(units)} />
        <Big label="Records" value={pad(records.length)} tone={records.length ? "accent" : "ink"} />
      </StatGrid>

      {w.notes ? <p className="mt-6 max-w-prose border-l-2 border-line bg-surface px-3 py-2.5 text-[13px] leading-[1.45] text-ink-2">{w.notes}</p> : null}

      {records.length ? <Records records={records} units={units} /> : null}

      <section className="mt-2" aria-labelledby="exercises-title">
        <h2 id="exercises-title" className="sr-only">
          Exercises
        </h2>
        {exercises.length ? (
          <ol>
            {withGroupLabels(exercises).map(({ ex, groupLabel }) => (
              <ExerciseBlock key={ex.id} ex={ex} groupLabel={groupLabel} units={units} records={records.filter((r) => r.exerciseId === ex.exercise.id)} />
            ))}
          </ol>
        ) : (
          <p className="pt-6 text-sm text-ink-2">No exercises were logged in this workout.</p>
        )}
      </section>

      <div className="mt-8 grid grid-cols-2 gap-2.5 sm:max-w-md">
        <ButtonLink href={`/workout/${w.id}/summary`} variant="secondary" size="lg" className="h-13 w-full" icon={<ArrowUpRight className="size-4" />}>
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

function Records({ records, units }: { records: WorkoutDetail["records"]; units: UnitSystem }) {
  return (
    <section className="mt-6" aria-labelledby="records-title">
      <h2 id="records-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-signal-soft">
        Personal records
      </h2>
      <ul className="mt-3 border-t border-line">
        {records.map((r) => (
          <li key={r.id} className="bar-left grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-line py-3.5 pl-4">
            <div className="min-w-0">
              {r.exerciseDeleted ? (
                <p className="truncate text-[14px] font-extrabold uppercase tracking-[0.04em] text-ink">{r.exerciseName}</p>
              ) : (
                <Link href={`/exercises/${r.exerciseSlug}`} className="block truncate text-[14px] font-extrabold uppercase tracking-[0.04em] text-ink hover:text-signal-soft">
                  {r.exerciseName}
                </Link>
              )}
              <p className="mt-1 text-[12px] font-semibold text-ink-2">
                {r.label}
                {recordPrevious(r, units) ? <span className="text-ink-3"> · was {recordPrevious(r, units)}</span> : null}
              </p>
            </div>
            <p className="font-condensed text-[30px] font-black leading-none text-ink tnum">{recordHeadline(r, units)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ExerciseBlock({ ex, groupLabel, units, records }: { ex: DetailExercise; groupLabel: string | null; units: UnitSystem; records: WorkoutDetail["records"] }) {
  const tt = ex.exercise.trackingType;
  const hint = unitHint(tt, units);
  const hasRir = ex.sets.some((s) => s.rir != null);
  const hasRpe = !hasRir && ex.sets.some((s) => s.rpe != null);
  const numbers = setNumbers(ex.sets.map((s) => s.setType));
  const pr = records[0] ?? null;
  return (
    <li className="pt-6">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-condensed text-[30px] font-black uppercase leading-[0.9] text-ink">
            {groupLabel ? <span className="mr-1.5 text-ink-3">{groupLabel}</span> : null}
            {ex.exercise.deleted ? (
              <span>
                {ex.exercise.name} <span className="text-[12px] font-bold normal-case tracking-normal text-ink-3 [font-stretch:100%]">(deleted exercise)</span>
              </span>
            ) : (
              <Link href={`/exercises/${ex.exercise.slug}`} className="-my-2.5 inline-block py-2.5 hover:text-signal-soft">
                {ex.exercise.name}
              </Link>
            )}
          </h3>
          {ex.originalExercise ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-ink-2">
              <Repeat className="size-3.5 text-ink-3" aria-hidden />
              <span>
                Substituted for{" "}
                <Link href={`/exercises/${ex.originalExercise.slug}`} className="text-ink hover:text-signal-soft">
                  {ex.originalExercise.name}
                </Link>
                {ex.substitutionReason ? <span className="text-ink-3"> — {ex.substitutionReason}</span> : null}
              </span>
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {pr ? (
            <Chip tone="signal">
              {pr.label} PR{pr.kind === "est_1rm" ? ` · ${recordHeadline(pr, units).split(" ")[0]}` : ""}
            </Chip>
          ) : null}
          {isLoaded(tt) && ex.volumeKg > 0 ? <span className="text-[11px] font-bold tracking-[0.04em] text-ink-3 tnum">{formatVolume(ex.volumeKg, units)}</span> : null}
        </div>
      </div>

      {ex.sets.length ? (
        <table className="mt-3 w-full border-t border-line text-left">
          <thead>
            <tr className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-3">
              <th scope="col" className="w-11 py-2 pl-3 font-bold">
                Set
              </th>
              <th scope="col" className="py-2 font-bold">
                {hint ? `Result · ${hint}` : "Result"}
              </th>
              {hasRir || hasRpe ? (
                <th scope="col" className="w-16 py-2 pr-1 text-right font-bold">
                  {hasRir ? "RIR" : "RPE"}
                </th>
              ) : null}
              <th scope="col" className="w-px py-2 pr-1">
                <span className="sr-only">Type and notes</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ex.sets.map((s, i) => {
              const isWarm = s.setType === "warmup";
              return (
                <tr key={s.id} className={cn("h-12 border-t border-line", isWarm && "text-ink-3")}>
                  <td className={cn("pl-3 font-semicondensed text-[16px] font-extrabold tnum", isWarm ? "text-ink-3" : "text-ink")}>{numbers[i]}</td>
                  <td className={cn("py-2 font-condensed text-[24px] font-black leading-none tnum", isWarm ? "text-ink-2" : "text-ink")}>
                    {setLabel(s, tt, units)}
                    {s.isPr ? <span className="ml-2 align-middle text-[10px] font-extrabold uppercase tracking-[0.1em] text-signal-soft [font-stretch:100%]">PR</span> : null}
                  </td>
                  {hasRir || hasRpe ? <td className="pr-1 text-right text-[11px] font-bold tracking-[0.06em] text-ink-2 tnum">{(hasRir ? s.rir : s.rpe) ?? "—"}</td> : null}
                  <td className="py-2 pr-1 text-right">
                    <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                      {s.setType !== "working" ? <Chip>{SET_TYPE_LABEL[s.setType] ?? s.setType}</Chip> : null}
                      {s.note ? <span className="max-w-[24ch] text-left text-[11px] leading-snug text-ink-2 [font-stretch:100%]">{s.note}</span> : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="mt-3 border-t border-line pt-3 text-[13px] text-ink-3">Skipped — no sets logged.</p>
      )}
      {ex.sets.length && ex.skippedSets ? (
        <p className="border-t border-line py-2.5 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-3">
          {ex.skippedSets} planned set{ex.skippedSets === 1 ? "" : "s"} not done
        </p>
      ) : null}
      {ex.notes ? <p className="mt-2.5 border-l-2 border-line bg-surface px-3 py-2.5 text-[13px] leading-[1.45] text-ink-2">{ex.notes}</p> : null}
    </li>
  );
}

/** "W" for warm-ups, otherwise 01, 02, 03 counting working sets only. */
function setNumbers(types: string[]): string[] {
  let n = 0;
  let w = 0;
  return types.map((t) => (t === "warmup" ? `W${++w}` : String(++n).padStart(2, "0")));
}

function Big({ label, value, unit, tone = "ink" }: { label: string; value: string; unit?: string; tone?: "ink" | "accent" }) {
  return (
    <StatCell>
      <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-2">{label}</dt>
      <dd className={cn("mt-1.5 font-condensed text-[28px] font-black leading-[0.9] tnum", tone === "accent" ? "text-signal" : "text-ink")}>
        {value}
        {unit ? (
          <span className="ml-1 text-[10px] font-bold uppercase text-ink-2" style={{ fontStretch: "100%" }}>
            {unit}
          </span>
        ) : null}
      </dd>
    </StatCell>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading workout">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="mt-4 h-3 w-56" />
      <Skeleton className="mt-3 h-14 w-80 max-w-full" />
      <Skeleton className="mt-3 h-3 w-64" />
      <Skeleton className="mt-6 h-20" />
      <div className="mt-8 space-y-6">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-44" />
        ))}
      </div>
    </div>
  );
}
