import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { exerciseInProgram, getExercise, substitutesFor, type ExerciseInProgram } from "@/server/services/exercises";
import { getSettings } from "@/server/services/settings";
import { exerciseLog, type ExerciseLogSession } from "@/server/services/history";
import { recordsOverview, type ExerciseRecords } from "@/server/services/analytics";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL, LEVEL_LABEL, prescriptionLabel, prescriptionWords, restWords, setLineWords } from "@/lib/format";
import { formatEstimateValue, weightUnit, type UnitSystem } from "@/domain/units";
import { TABLE_DATE, TABLE_FIGURE } from "@/components/charts/charts";
import { ButtonLink } from "@/components/ui/button";
import { Cell, DataTable, TableRow, tableTemplate, type Column } from "@/components/ui/data-table";
import { PlasmaBlob } from "@/components/ui/plasma";
import { EmptyState, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { Pill, RowList, SoftRow } from "@/components/ui/rows";
import { ExerciseDetail } from "@/features/exercises/exercise-detail";
import { ExerciseCharts } from "@/features/exercises/exercise-charts";
import { ExerciseSections } from "@/features/exercises/exercise-sections";
import { ConfirmAction } from "@/features/history/confirm-action";
import { DENSE_HEAD } from "@/features/history/workout-list";
import { formatSeconds, isLoaded, setLabel, unitHint } from "@/features/history/set-format";
import { recordHeadline, recordPrevious, recordSource } from "@/features/progress/record-format";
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
/** Record kinds in plain words for the improvements list (the shared labels keep the shorthand other screens assert). */
const RECORD_WORDS: Record<string, string> = {
  est_1rm: "Estimated 1-rep max",
  max_weight: "Heaviest weight",
  max_reps: "Most reps",
  best_set_volume: "Best set",
  session_volume: "Most lifted in a workout",
};
const shortDay = (d: string) => formatDateLabel(d, { month: "short", day: "numeric" });
const unitClass = "text-[12px] font-semibold text-ink-2 font-expanded";

async function ExerciseView({ params }: { params: PageProps<"/exercises/[slug]">["params"] }) {
  const { slug } = await params;
  const user = await requireUser();
  const ex = await getExercise(user.id, slug);
  if (!ex) notFound();
  const settings = await getSettings(user.id);
  const [sessions, records, subs, plan] = await Promise.all([
    exerciseLog(user.id, ex.id, settings.oneRmFormula),
    recordsOverview(user.id, { exerciseId: ex.id, timelineLimit: 10 }),
    substitutesFor(user.id, ex.id, 8),
    exerciseInProgram(user.id, ex.id),
  ]);
  const units = settings.units;
  const tz = settings.timezone;
  const loaded = isLoaded(ex.trackingType);
  const bests = records.perExercise[0] ?? null;
  const isOwn = ex.ownerUserId === user.id;
  const hasHistory = sessions.length > 0;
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
  const eyebrow = [ex.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(", "), EQUIPMENT_LABEL[ex.equipment] ?? ex.equipment, LEVEL_LABEL[ex.difficulty] ?? ex.difficulty].filter(Boolean).join(". ") + ".";

  const detail = (
    <>
      <ExerciseDetail
        headingLevel="h2"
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
          media: ex.media.map((m) => ({
            id: m.id,
            kind: m.kind,
            url: m.url,
            posterUrl: m.posterUrl,
            alt: m.alt,
          })),
        }}
      />
      <Substitutes subs={subs} />
    </>
  );

  const history = hasHistory ? (
    <>
      <section aria-labelledby="over-time-title">
        <SectionHeading id="over-time-title" title="Over time" hint={`${sessions.length} ${sessions.length === 1 ? "workout" : "workouts"}`} />
        <div className="mt-3.5">
          {/* Bodyweight exercises logged without added load chart reps instead of a 1-rep max. */}
          <ExerciseCharts points={chartPoints} trackingType={ex.trackingType} units={units} timeZone={tz} loaded={loaded && sessions.some((s) => s.bestE1rmKg != null)} />
        </div>
      </section>
      <section className="mt-[26px]" aria-labelledby="workouts-title">
        <SectionHeading id="workouts-title" title="Workouts" hint={unitHint(ex.trackingType, units) ? `Working sets, ${unitHint(ex.trackingType, units)}` : "Working sets"} />
        <SessionTable sessions={sessions.slice(0, RECENT)} units={units} tz={tz} trackingType={ex.trackingType} loaded={loaded} className="mt-3.5" />
        {sessions.length > RECENT ? (
          <details className="group mt-2">
            <summary className="inline-flex h-11 cursor-pointer select-none items-center text-hint text-ink-2 hover:text-ink">
              <span className="group-open:hidden">Show {sessions.length - RECENT} older</span>
              <span className="hidden group-open:inline">Hide older</span>
            </summary>
            <SessionTable sessions={sessions.slice(RECENT)} units={units} tz={tz} trackingType={ex.trackingType} loaded={loaded} className="mt-1.5" hideHead />
          </details>
        ) : null}
      </section>
    </>
  ) : (
    <EmptyState title="No workouts yet" body="Log this exercise in a workout and your sets, estimated 1-rep max and records show up here." action={<ButtonLink href="/workout">Go to workout</ButtonLink>} />
  );

  return (
    <div className="animate-[var(--animate-rise)]">
      <div className="-mt-1.5 flex items-center justify-between gap-3">
        <Link href="/exercises" className="-ml-2 inline-flex h-11 items-center gap-1.5 rounded-soft pl-2 pr-3 text-hint text-ink-2 hover:text-ink">
          <ChevronLeft className="size-5" strokeWidth={1.8} aria-hidden /> Exercises
        </Link>
        {isOwn ? (
          <ConfirmAction
            action={deleteCustomExerciseAction.bind(null, ex.id)}
            title={`Delete ${ex.name}?`}
            body={<p>It leaves your library and can no longer be added to workouts. Workouts you already logged keep their sets and still show its name.</p>}
            confirmLabel="Delete exercise"
            triggerLabel="Delete exercise"
            triggerVariant="quiet"
            triggerIcon={<Trash2 className="size-4" />}
          />
        ) : null}
      </div>

      <header className="pt-[18px]">
        <p className="text-eyebrow text-ink-2">{eyebrow}</p>
        <h1 className="text-display mt-3.5 border-b border-line-faint pb-[22px] text-[52px] text-ink">{ex.name}</h1>
      </header>

      <Hero sessions={sessions} bests={bests} units={units} tz={tz} trackingType={ex.trackingType} />

      {plan && plan.rows.length ? <InProgram plan={plan} /> : null}

      <ExerciseSections
        className="mt-[26px]"
        panels={[
          { key: "how-to", label: "How to", content: detail },
          { key: "history", label: "History", content: history },
          {
            key: "records",
            label: "Records",
            content: <RecordsPanel bests={bests} timeline={records.timeline} units={units} tz={tz} loaded={loaded} />,
          },
        ]}
      />
    </div>
  );
}

/**
 * The number the lifter came for, lit, with the two supporting figures as soft pills under it.
 * Loaded lifts lead with the estimated 1-rep max; time and rep exercises with their last best.
 */
function Hero({ sessions, bests, units, tz, trackingType }: { sessions: ExerciseLogSession[]; bests: ExerciseRecords | null; units: UnitSystem; tz: string; trackingType: string }) {
  const last = sessions[0];
  if (!last) {
    return (
      <section aria-label="Your numbers" className="mt-[22px]">
        <p className="text-[13px] font-semibold text-ink-2">No workouts with this exercise yet. Your estimated 1-rep max and best set will show here.</p>
      </section>
    );
  }
  const unit = weightUnit(units);
  const UNIT = unit.toUpperCase();
  const loaded = isLoaded(trackingType) && sessions.some((s) => s.bestE1rmKg != null);
  const first = sessions[sessions.length - 1];
  const bestE1rm = Math.max(...sessions.map((s) => s.bestE1rmKg ?? 0));
  const heaviest = sessions.reduce<ExerciseLogSession | null>((b, s) => (s.topWeightKg != null && (!b || s.topWeightKg > (b.topWeightKg ?? 0)) ? s : b), null);
  const mostReps = Math.max(...sessions.map((s) => s.maxReps ?? 0));
  const longest = Math.max(...sessions.map((s) => s.bestDurationSec ?? 0));
  const lastDate = shortDay(dateInTz(last.at, tz));
  const n = sessions.length;

  const hero = loaded
    ? {
        label: "Estimated 1-rep max",
        value: last.bestE1rmKg != null ? formatEstimateValue(last.bestE1rmKg, units) : "—",
        unit: last.bestE1rmKg != null ? UNIT : undefined,
      }
    : trackingType === "duration"
      ? {
          label: "Longest set last time",
          value: last.bestDurationSec != null ? formatSeconds(last.bestDurationSec) : "—",
          unit: undefined,
        }
      : {
          label: "Most reps last time",
          value: last.maxReps != null ? String(last.maxReps) : "—",
          unit: last.maxReps != null ? "REPS" : undefined,
        };

  const pills = loaded
    ? [
        {
          label: "Best 1-rep max",
          value: formatEstimateValue(bests?.est1rm?.value ?? bestE1rm, units),
          unit: UNIT,
        },
        heaviest?.topWeightKg != null
          ? {
              label: "Heaviest set",
              value: setLineWords(heaviest.topWeightKg, heaviest.topReps, units),
            }
          : null,
      ]
    : trackingType === "duration"
      ? [longest > 0 ? { label: "Longest set", value: formatSeconds(longest) } : null, { label: "Workouts", value: String(n) }]
      : [
          mostReps ? { label: "Most reps", value: String(mostReps) } : null,
          {
            label: "Total reps",
            value: String(sessions.reduce((a, s) => a + s.sets.filter((x) => x.setType !== "warmup").reduce((b, x) => b + (x.reps ?? 0), 0), 0)),
          },
        ];

  return (
    <section aria-label="Your numbers" className="relative isolate mt-[22px] overflow-hidden [transform:translateZ(0)]">
      <PlasmaBlob className="-left-12 -top-10" blur={28} style={{ height: 180 }} />
      <dl className="relative m-0">
        <div>
          <dt className="text-label text-signal-strong">{hero.label}</dt>
          <dd className="text-display mt-2 text-[84px] text-ink text-lit tnum">
            {hero.value}
            {hero.unit ? (
              <span className={cn(unitClass, "ml-2 text-[18px] font-bold")} style={{ textShadow: "none" }}>
                {hero.unit}
              </span>
            ) : null}
          </dd>
          <dd className="mt-2 text-[13px] font-semibold text-ink-2">Last workout, {lastDate}.</dd>
        </div>
        <div className="mt-4 flex items-stretch gap-2">
          {pills.filter(Boolean).map((p) => (
            <Pill key={p!.label} label={p!.label} value={p!.value} unit={p!.unit} valueClassName="text-[28px] font-black leading-none font-condensed text-ink" />
          ))}
        </div>
      </dl>
      <p className="relative mt-3 text-[13px] font-semibold text-ink-2 tnum">
        {n} {n === 1 ? "workout" : "workouts"} since {shortDay(dateInTz(first.at, tz))}.
      </p>
    </section>
  );
}

/** A table row that is one link: the soft rectangle is the `li`, the grid and the label sit on the `a`. */
function RowLink({ columns, href, label, className, children }: { columns: readonly Column[]; href: string; label?: string; className?: string; children: React.ReactNode }) {
  return (
    <TableRow columns={columns} interactive className="block p-0">
      <Link href={href} aria-label={label} className={cn("grid min-h-[50px] items-center gap-x-3.5 px-3.5 py-2.5 text-ink no-underline", className)} style={{ gridTemplateColumns: tableTemplate(columns) }}>
        {children}
      </Link>
    </TableRow>
  );
}

const PLAN_COLS: Column[] = [
  { key: "day", head: "Workout", align: "left" },
  { key: "sets", head: "Sets × reps", track: "64px" },
  { key: "rest", head: "Rest", track: "56px" },
];

/** Where the lift sits in this week of the program: one row per day it appears. */
function InProgram({ plan }: { plan: ExerciseInProgram }) {
  return (
    <section aria-labelledby="plan-title" className="mt-[26px]">
      <SectionHeading id="plan-title" title="In your program" hint={`${plan.programName}, week ${plan.weekNumber}`} />
      <DataTable label={`${plan.programName}, week ${plan.weekNumber}`} columns={PLAN_COLS} className={cn("mt-3 [&>[role=row]]:px-3", DENSE_HEAD)}>
        {plan.rows.map((r) => {
          const words = prescriptionWords(r.prescription).replace("–", " to ");
          return (
            <RowLink
              key={r.dayNumber}
              href={`/programs/${plan.programSlug}`}
              columns={PLAN_COLS}
              className="whitespace-nowrap px-3"
              label={`${r.dayName}${r.weekday ? `, ${r.weekday}` : ""}. ${words ? `${words}, ` : ""}${restWords(r.restSec)} rest. Tap to open the program`}
            >
              <Cell column={PLAN_COLS[0]}>
                <span className="block truncate text-[13px] font-bold leading-[1.25]">{r.dayName}</span>
                {r.weekday ? <span className="mt-0.5 block text-[11px] font-medium leading-[1.3] text-ink-3">{r.weekday}.</span> : null}
              </Cell>
              <Cell column={PLAN_COLS[1]} className={TABLE_FIGURE}>
                {prescriptionLabel(r.prescription) || "—"}
              </Cell>
              <Cell column={PLAN_COLS[2]} className="text-[12px] font-semibold text-iron-200">
                {restWords(r.restSec)}
              </Cell>
            </RowLink>
          );
        })}
      </DataTable>
    </section>
  );
}

function SessionTable({ sessions, units, tz, trackingType, loaded, className, hideHead }: { sessions: ExerciseLogSession[]; units: UnitSystem; tz: string; trackingType: string; loaded: boolean; className?: string; hideHead?: boolean }) {
  const cols: Column[] = [{ key: "date", head: "Date", track: "52px" }, { key: "sets", head: "Sets", align: "left" }, ...(loaded ? [{ key: "max", head: "1-rep max", track: "72px" }] : [])];
  return (
    <DataTable label="Workouts with this exercise" columns={cols} className={cn(className, DENSE_HEAD, hideHead && "[&>[role=row]]:hidden")}>
      {sessions.map((s) => {
        const date = dateInTz(s.at, tz);
        const work = s.sets.filter((x) => x.setType !== "warmup");
        const warm = s.sets.length - work.length;
        return (
          <RowLink key={s.workoutId} href={`/history/${s.workoutId}`} columns={cols}>
            <Cell column={cols[0]}>
              <time dateTime={date} className={TABLE_DATE}>
                {formatDateLabel(date, { month: "numeric", day: "numeric" })}
              </time>
            </Cell>
            <Cell column={cols[1]} className="min-w-0">
              <span className="block text-[13px] font-semibold leading-[1.35] text-ink tnum">{work.length ? work.map((x) => setLabel(x, trackingType, units)).join(" · ") : "Warm-up sets only"}</span>
              <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-3">
                {s.workoutName}
                {warm ? `, plus ${warm} warm-up ${warm === 1 ? "set" : "sets"}` : ""}
              </span>
            </Cell>
            {loaded ? (
              <Cell column={cols[2]} className={TABLE_FIGURE}>
                {s.bestE1rmKg != null ? formatEstimateValue(s.bestE1rmKg, units) : "—"}
              </Cell>
            ) : null}
          </RowLink>
        );
      })}
    </DataTable>
  );
}

function RecordsPanel({ bests, timeline, units, tz, loaded }: { bests: ExerciseRecords | null; timeline: Awaited<ReturnType<typeof recordsOverview>>["timeline"]; units: UnitSystem; tz: string; loaded: boolean }) {
  const cells = bests
    ? (loaded
        ? [
            { label: "1-rep max", r: bests.est1rm, kind: "est_1rm" as const },
            {
              label: "Heaviest weight",
              r: bests.maxWeight,
              kind: "max_weight" as const,
            },
            {
              label: "Best set",
              r: bests.bestSet,
              kind: "best_set_volume" as const,
            },
            { label: "Most reps", r: bests.maxReps, kind: "max_reps" as const },
          ]
        : [{ label: "Most reps", r: bests.maxReps, kind: "max_reps" as const }]
      ).filter((c) => c.r)
    : [];
  const cols: Column[] = [
    { key: "record", head: "Record", align: "left" },
    { key: "best", head: "Best", track: "96px" },
    { key: "date", head: "Date", track: "52px" },
  ];
  return (
    <>
      <section aria-labelledby="records-title">
        <SectionHeading id="records-title" title="Records" hint={cells.length ? "Your bests" : undefined} />
        {cells.length ? (
          <DataTable label="Personal records" columns={cols} className={cn("mt-3.5", DENSE_HEAD)}>
            {cells.map((c) => {
              const r = c.r!;
              const source = recordSource({ kind: c.kind, weightKg: r.weightKg, reps: r.reps }, units);
              return (
                <TableRow key={c.kind} columns={cols} className="min-h-[50px] whitespace-nowrap">
                  <Cell column={cols[0]}>
                    <span className="block truncate text-[13px] font-bold text-ink">{c.label}</span>
                    {source ? <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-3">{source}</span> : null}
                  </Cell>
                  <Cell column={cols[1]} className={cn(TABLE_FIGURE, "truncate")}>
                    {recordHeadline(
                      {
                        kind: c.kind,
                        value: r.value,
                        weightKg: r.weightKg,
                        reps: r.reps,
                      },
                      units,
                    )}
                  </Cell>
                  <Cell column={cols[2]} className={TABLE_DATE}>
                    {shortDay(dateInTz(r.achievedAt, tz))}
                  </Cell>
                </TableRow>
              );
            })}
          </DataTable>
        ) : (
          <p className="mt-3.5 text-sm text-ink-2">No records yet. Your first personal record will appear here.</p>
        )}
      </section>
      {timeline.length ? (
        <section className="mt-[26px]" aria-labelledby="improvements-title">
          <SectionHeading as="h3" id="improvements-title" title="Recent improvements" />
          <RowList as="ol" className="mt-2.5">
            {timeline.map((t) => {
              const date = shortDay(dateInTz(t.achievedAt, tz));
              const inner = (
                <>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-bold text-ink">
                      {RECORD_WORDS[t.kind] ?? t.label}
                      {recordPrevious(t, units) ? <span className="font-medium text-ink-3">, was {recordPrevious(t, units)}</span> : null}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{date}</span>
                  </span>
                  <span className={cn(TABLE_FIGURE, "shrink-0 text-ink")}>{recordHeadline(t, units)}</span>
                </>
              );
              return t.workoutId ? (
                <SoftRow key={t.id} as="a" href={`/history/${t.workoutId}`} interactive className="flex items-center justify-between gap-3.5 no-underline">
                  {inner}
                </SoftRow>
              ) : (
                <SoftRow key={t.id} className="flex items-center justify-between gap-3.5">
                  {inner}
                </SoftRow>
              );
            })}
          </RowList>
        </section>
      ) : null}
    </>
  );
}

function Substitutes({ subs }: { subs: Awaited<ReturnType<typeof substitutesFor>> }) {
  return (
    <section className="mt-[26px]" aria-labelledby="subs-title">
      <SectionHeading id="subs-title" title="Substitutes" hint={subs.length ? "Same movement" : undefined} />
      {subs.length ? (
        <RowList className="mt-2.5">
          {subs.map((s) => (
            <SoftRow key={s.id} as="a" href={`/exercises/${s.slug}`} interactive className="flex items-center justify-between gap-3.5 no-underline">
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-bold text-ink">{s.name}</span>
                <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-3">
                  {EQUIPMENT_LABEL[s.equipment] ?? s.equipment}
                  {s.note ? `. ${s.note}` : ""}
                </span>
              </span>
              <ChevronLeft className="size-4 shrink-0 rotate-180 text-ink-3" aria-hidden />
            </SoftRow>
          ))}
        </RowList>
      ) : (
        <p className="mt-3 text-sm text-ink-2">No substitutes are listed for this exercise yet.</p>
      )}
    </section>
  );
}

function ExerciseSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading exercise">
      <Skeleton className="h-11 w-28" />
      <Skeleton className="mt-6 h-3 w-40" />
      <Skeleton className="mt-4 h-24 w-80 max-w-full" />
      <Skeleton className="mt-8 h-3 w-36" />
      <Skeleton className="mt-3 h-20 w-56" />
      <Skeleton className="mt-5 h-[74px]" />
      <Skeleton className="mt-7 h-11 lg:hidden" />
      <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10">
        <Skeleton className="h-96" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
