import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowUpRight, Trash2, Trophy } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getExercise, substitutesFor } from "@/server/services/exercises";
import { getSettings } from "@/server/services/settings";
import { exerciseLog, type ExerciseLogSession } from "@/server/services/history";
import { recordsOverview } from "@/server/services/analytics";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL, LEVEL_LABEL } from "@/lib/format";
import { formatWeight, formatWeightValue, weightUnit, type UnitSystem } from "@/domain/units";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, Label, PhotoPanel, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { ExerciseDetail } from "@/features/exercises/exercise-detail";
import { ExerciseCharts } from "@/features/exercises/exercise-charts";
import { ConfirmAction } from "@/features/history/confirm-action";
import { formatSeconds, isLoaded, setLabel, unitHint } from "@/features/history/set-format";
import { recordHeadline, recordPrevious, recordSource } from "@/features/progress/record-format";
import type { ExerciseRecords } from "@/server/services/analytics";
import { cn } from "@/lib/cn";
import { deleteCustomExerciseAction } from "../actions";

export const metadata: Metadata = { title: "Exercise" };

export default function ExercisePage(props: PageProps<"/exercises/[slug]">) {
  return (
    <Suspense fallback={<ExerciseSkeleton />}>
      <ExerciseView params={props.params} />
    </Suspense>
  );
}

const RECENT = 8;

const backClass = "inline-flex min-h-11 items-center gap-1.5 rounded-soft px-2 text-[12px] font-extrabold uppercase tracking-[0.06em] text-ink hover:text-signal";
const sectionNav = "flex h-11 items-center justify-center text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 transition-colors hover:bg-surface hover:text-ink";

async function ExerciseView({ params }: { params: PageProps<"/exercises/[slug]">["params"] }) {
  const { slug } = await params;
  const user = await requireUser();
  const ex = await getExercise(user.id, slug);
  if (!ex) notFound();
  const settings = await getSettings(user.id);
  const [sessions, records, subs] = await Promise.all([
    exerciseLog(user.id, ex.id, settings.oneRmFormula),
    recordsOverview(user.id, { exerciseId: ex.id, timelineLimit: 10 }),
    substitutesFor(user.id, ex.id, 8),
  ]);
  const units = settings.units;
  const tz = settings.timezone;
  const loaded = isLoaded(ex.trackingType);
  const bests = records.perExercise[0] ?? null;
  const isOwn = ex.ownerUserId === user.id;
  const hasHistory = sessions.length > 0;
  const hasMedia = ex.media.length > 0;
  const chartPoints = [...sessions].reverse().map((s) => ({
    at: s.at,
    e1rmKg: s.bestE1rmKg,
    topKg: s.topWeightKg,
    volumeKg: s.volumeKg,
    maxReps: s.maxReps,
    durationSec: s.bestDurationSec,
    distanceM: s.totalDistanceM,
    calories: s.totalCalories,
  }));

  return (
    <div className="animate-[var(--animate-rise)]">
      {hasMedia ? (
        <Link href="/exercises" className={cn(backClass, "-ml-2 mb-4")}>
          <ArrowLeft className="size-4" /> Back
        </Link>
      ) : (
        <PhotoPanel label="Demonstration" className="-mx-5 -mt-6 h-60 border-b border-line sm:-mx-6 lg:mx-0 lg:mt-0 lg:h-72 lg:rounded-soft lg:border">
          <Link href="/exercises" className={cn(backClass, "absolute left-3 top-3 sm:left-4")}>
            <ArrowLeft className="size-4" /> Back
          </Link>
        </PhotoPanel>
      )}

      <header className={cn("flex flex-wrap items-end justify-between gap-4", !hasMedia && "pt-6")}>
        <div className="min-w-0">
          <Label>
            {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(", ")}
            <span aria-hidden> · </span>
            <span className="sr-only">, </span>
            {EQUIPMENT_LABEL[ex.equipment] ?? ex.equipment}
            <span aria-hidden> · </span>
            <span className="sr-only">, </span>
            {LEVEL_LABEL[ex.difficulty] ?? ex.difficulty}
          </Label>
          <h1 className="mt-2.5 text-display text-[48px] text-ink sm:text-[60px]">{ex.name}</h1>
        </div>
        {isOwn ? (
          <ConfirmAction
            action={deleteCustomExerciseAction.bind(null, ex.id)}
            title={`Delete ${ex.name}?`}
            body={
              <p>
                It leaves your library and can no longer be added to workouts. Workouts you already logged keep their sets and still show its name.
              </p>
            }
            confirmLabel="Delete exercise"
            triggerLabel="Delete exercise"
            triggerVariant="quiet"
            triggerIcon={<Trash2 className="size-4" />}
          />
        ) : null}
      </header>

      {hasHistory ? <HistoryStats sessions={sessions} bests={bests} units={units} tz={tz} trackingType={ex.trackingType} /> : null}

      {hasHistory ? (
      <nav aria-label="Exercise sections" className="mt-5 grid grid-cols-3 divide-x divide-line rounded-soft border border-line lg:hidden">
        <a href="#how-to" className={sectionNav}>
          How to
        </a>
        <a href="#history" className={sectionNav}>
          History
        </a>
        <a href="#records" className={sectionNav}>
          Records
        </a>
      </nav>
      ) : null}

      <div className="mt-7 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
        <div className="order-2 space-y-8 lg:order-none">
          {hasHistory ? (
            <>
              <Card id="history" className="scroll-mt-20 p-5">
                <CardHeader className="px-0 pt-0" title="Over time" />
                <div className="mt-4">
                  {/* Bodyweight exercises logged without added load chart reps instead of e1RM. */}
                  <ExerciseCharts points={chartPoints} trackingType={ex.trackingType} units={units} timeZone={tz} loaded={loaded && sessions.some((s) => s.bestE1rmKg != null)} />
                </div>
              </Card>
              <Card className="p-5">
                <CardHeader
                  className="px-0 pt-0"
                  title={sessions.length <= RECENT ? `Last ${sessions.length} session${sessions.length === 1 ? "" : "s"}` : "Sessions"}
                  sub={<span className="text-xs text-ink-3">Working sets, newest first{unitHint(ex.trackingType, units) ? ` — ${unitHint(ex.trackingType, units)}` : ""}</span>}
                />
                <div className="mt-3">
                  <SessionList sessions={sessions.slice(0, RECENT)} units={units} tz={tz} trackingType={ex.trackingType} loaded={loaded} />
                </div>
                {sessions.length > RECENT ? (
                  <details className="group mt-2">
                    <summary className="inline-flex min-h-11 cursor-pointer select-none items-center text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
                      <span className="group-open:hidden">Show {sessions.length - RECENT} older sessions</span>
                      <span className="hidden group-open:inline">Hide older sessions</span>
                    </summary>
                    <SessionList sessions={sessions.slice(RECENT)} units={units} tz={tz} trackingType={ex.trackingType} loaded={loaded} />
                  </details>
                ) : null}
              </Card>
              <RecordsCard bests={bests} timeline={records.timeline} units={units} tz={tz} loaded={loaded} />
            </>
          ) : (
            <div id="history" className="scroll-mt-20">
              <EmptyState
                title="No sessions yet"
                body="Log this exercise in a workout and your sets, estimated 1RM and records will show up here."
                action={<ButtonLink href="/workout" variant="secondary">Go to workout</ButtonLink>}
              />
            </div>
          )}
        </div>

        <div className="space-y-8">
          <section id="how-to" className="scroll-mt-20">
            <h2 className="sr-only">How to do it</h2>
            <ExerciseDetail
              compact
              ex={{
                name: ex.name,
                description: ex.description,
                instructions: ex.instructions,
                formCues: ex.formCues,
                commonMistakes: ex.commonMistakes,
                primaryMuscles: ex.primaryMuscles,
                secondaryMuscles: ex.secondaryMuscles,
                equipment: ex.equipment,
                difficulty: ex.difficulty,
                movementPattern: ex.movementPattern,
                trackingType: ex.trackingType,
                notes: ex.notes,
                isCustom: ex.isCustom,
                media: ex.media.map((m) => ({ id: m.id, kind: m.kind, url: m.url, posterUrl: m.posterUrl, alt: m.alt })),
              }}
            />
          </section>
          <section>
            <h2 className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
              Substitutes <span className="ml-2 font-semibold normal-case tracking-normal text-ink-2">Same movement</span>
            </h2>
            {subs.length ? (
              <ul className="mt-3 border-t border-line">
                {subs.map((s) => (
                  <li key={s.id} className="border-b border-line">
                    <Link href={`/exercises/${s.slug}`} className="flex min-h-14 items-center justify-between gap-3 py-2.5 transition-colors hover:bg-surface">
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-extrabold text-ink">{s.name}</span>
                        <span className="block truncate text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2">
                          {EQUIPMENT_LABEL[s.equipment] ?? s.equipment}
                          {s.note ? ` · ${s.note}` : ""}
                        </span>
                      </span>
                      <ArrowUpRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-ink-2">No substitutes are listed for this exercise yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function HistoryStats({
  sessions,
  bests,
  units,
  tz,
  trackingType,
}: {
  sessions: ExerciseLogSession[];
  bests: ExerciseRecords | null;
  units: UnitSystem;
  tz: string;
  trackingType: string;
}) {
  const last = sessions[0];
  const lastDate = formatDateLabel(dateInTz(last.at, tz), { month: "short", day: "numeric" });
  const unit = weightUnit(units);
  const loaded = isLoaded(trackingType);
  const bestE1rm = Math.max(...sessions.map((s) => s.bestE1rmKg ?? 0));
  const heaviest = sessions.reduce<ExerciseLogSession | null>((b, s) => (s.topWeightKg != null && (!b || s.topWeightKg > (b.topWeightKg ?? 0)) ? s : b), null);
  const mostReps = Math.max(...sessions.map((s) => s.maxReps ?? 0));
  const longest = Math.max(...sessions.map((s) => s.bestDurationSec ?? 0));

  return (
    <StatGrid cols={4} className="mt-6">
      {loaded && last.bestE1rmKg != null ? (
        <Figure label="Current e1RM" value={formatWeightValue(last.bestE1rmKg, units)} unit={unit} hint={`Last session, ${lastDate}`} />
      ) : trackingType === "duration" && last.bestDurationSec != null ? (
        <Figure label="Last best" value={formatSeconds(last.bestDurationSec)} hint={lastDate} />
      ) : (
        <Figure label="Last best" value={last.maxReps != null ? `${last.maxReps}` : "—"} unit={last.maxReps != null ? "reps" : undefined} hint={lastDate} />
      )}
      {loaded && bestE1rm > 0 ? (
        <Figure label="Best e1RM" value={formatWeightValue(bests?.est1rm?.value ?? bestE1rm, units)} unit={unit} icon={<Trophy className="size-3.5 text-signal" />} />
      ) : trackingType === "duration" && longest > 0 ? (
        <Figure label="Longest set" value={formatSeconds(longest)} icon={<Trophy className="size-3.5 text-signal" />} />
      ) : (
        <Figure label="Most reps" value={mostReps ? String(mostReps) : "—"} icon={<Trophy className="size-3.5 text-signal" />} />
      )}
      {loaded && heaviest?.topWeightKg != null ? (
        <Figure label="Heaviest set" value={`${formatWeightValue(heaviest.topWeightKg, units)}×${heaviest.topReps ?? "—"}`} hint={unit} />
      ) : (
        <Figure label="Total reps" value={String(sessions.reduce((a, s) => a + s.sets.filter((x) => x.setType !== "warmup").reduce((b, x) => b + (x.reps ?? 0), 0), 0))} />
      )}
      <Figure label="Sessions" value={String(sessions.length).padStart(2, "0")} hint={`First ${formatDateLabel(dateInTz(sessions[sessions.length - 1].at, tz), { month: "short", day: "numeric", year: "numeric" })}`} />
    </StatGrid>
  );
}

function Figure({ label, value, unit, hint, icon }: { label: string; value: string; unit?: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <StatCell className="min-w-0 px-3.5 py-3.5">
      <dt className="flex items-center gap-1.5 text-label text-ink-2">
        {icon}
        {label}
      </dt>
      <dd className="mt-1.5 font-condensed text-[34px] font-black leading-[0.9] text-ink tnum">
        {value}
        {unit ? (
          <span className="ml-1 text-[12px] font-bold text-ink-2" style={{ fontStretch: "100%" }}>
            {unit}
          </span>
        ) : null}
      </dd>
      {hint ? <dd className="mt-1.5 truncate text-xs text-ink-3">{hint}</dd> : null}
    </StatCell>
  );
}

function SessionList({ sessions, units, tz, trackingType, loaded }: { sessions: ExerciseLogSession[]; units: UnitSystem; tz: string; trackingType: string; loaded: boolean }) {
  return (
    <ol>
      {sessions.map((s) => {
        const date = dateInTz(s.at, tz);
        const work = s.sets.filter((x) => x.setType !== "warmup");
        const warm = s.sets.length - work.length;
        return (
          <li key={s.workoutId} className="border-t border-line">
            <Link href={`/history/${s.workoutId}`} className="grid min-h-11 grid-cols-[64px_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5 transition-colors hover:bg-surface-2">
              <time dateTime={date} className="text-[12px] font-bold text-ink-2 tnum">
                {formatDateLabel(date, { month: "numeric", day: "numeric" })}
              </time>
              <span className="min-w-0">
                <span className="block text-[13px] text-ink-2 tnum">{work.length ? work.map((x) => setLabel(x, trackingType, units)).join(" · ") : "Warm-up sets only"}</span>
                <span className="block truncate text-xs text-ink-3">
                  {s.workoutName}
                  {warm ? ` · plus ${warm} warm-up set${warm === 1 ? "" : "s"}` : ""}
                </span>
              </span>
              {loaded && s.bestE1rmKg != null ? (
                <span className="font-condensed text-[20px] font-black leading-none text-ink tnum">
                  <span className="sr-only">e1RM </span>
                  {formatWeight(s.bestE1rmKg, units)}
                </span>
              ) : (
                <span />
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function RecordsCard({
  bests,
  timeline,
  units,
  tz,
  loaded,
}: {
  bests: ExerciseRecords | null;
  timeline: Awaited<ReturnType<typeof recordsOverview>>["timeline"];
  units: UnitSystem;
  tz: string;
  loaded: boolean;
}) {
  const cells = bests
    ? (loaded
        ? [
            { label: "Estimated 1RM", r: bests.est1rm, kind: "est_1rm" as const },
            { label: "Heaviest weight", r: bests.maxWeight, kind: "max_weight" as const },
            { label: "Best set", r: bests.bestSet, kind: "best_set_volume" as const },
            { label: "Most reps", r: bests.maxReps, kind: "max_reps" as const },
          ]
        : [{ label: "Most reps", r: bests.maxReps, kind: "max_reps" as const }]
      ).filter((c) => c.r)
    : [];
  return (
    <Card id="records" className="scroll-mt-20 p-5">
      <CardHeader className="px-0 pt-0" title="Records" />
      {cells.length ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
          {cells.map((c) => (
            <div key={c.kind} className="min-w-0 bar-left pl-3.5">
              <dt className="text-label text-ink-2">{c.label}</dt>
              <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-ink tnum">{recordHeadline({ kind: c.kind, value: c.r!.value, weightKg: c.r!.weightKg, reps: c.r!.reps }, units)}</dd>
              <dd className="mt-1.5 text-xs text-ink-3 tnum">
                {recordSource({ kind: c.kind, weightKg: c.r!.weightKg, reps: c.r!.reps }, units) ? `${recordSource({ kind: c.kind, weightKg: c.r!.weightKg, reps: c.r!.reps }, units)} · ` : ""}
                {formatDateLabel(dateInTz(c.r!.achievedAt, tz), { month: "short", day: "numeric", year: "numeric" })}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-ink-2">No PRs yet. Your first personal record will appear here.</p>
      )}
      {timeline.length ? (
        <>
          <h3 className="mt-7 text-label text-ink-2">Recent improvements</h3>
          <ol className="mt-2.5 border-t border-line">
            {timeline.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-condensed text-[18px] font-black leading-none text-ink tnum">{recordHeadline(t, units)}</span>
                  <span className="text-[13px] text-ink-2">
                    {" "}
                    · {t.label}
                    {recordPrevious(t, units) ? `, was ${recordPrevious(t, units)}` : ""}
                  </span>
                </span>
                {t.workoutId ? (
                  <Link href={`/history/${t.workoutId}`} className="shrink-0 text-[12px] font-bold text-ink-2 hover:text-ink hover:underline tnum">
                    {formatDateLabel(dateInTz(t.achievedAt, tz), { month: "short", day: "numeric" })}
                  </Link>
                ) : (
                  <span className="shrink-0 text-[12px] font-bold text-ink-3 tnum">{formatDateLabel(dateInTz(t.achievedAt, tz), { month: "short", day: "numeric" })}</span>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Card>
  );
}

function ExerciseSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading exercise">
      <Skeleton className="-mx-5 -mt-6 h-60 sm:-mx-6 lg:mx-0 lg:mt-0 lg:h-72" />
      <Skeleton className="mt-6 h-3 w-40" />
      <Skeleton className="mt-3 h-12 w-80 max-w-full" />
      <Skeleton className="mt-6 h-24" />
      <Skeleton className="mt-5 h-11 lg:hidden" />
      <div className="mt-7 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
        <div className="order-2 space-y-8 lg:order-none">
          <Skeleton className="h-72" />
          <Skeleton className="h-64" />
        </div>
        <div className="space-y-8">
          <Skeleton className="h-56" />
          <Skeleton className="h-48" />
        </div>
      </div>
    </div>
  );
}
