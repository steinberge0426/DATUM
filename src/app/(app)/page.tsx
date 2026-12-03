import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles } from "@/server/db/schema";
import { requireUser } from "@/server/auth/dal";
import { getToday, type HeroLift, type TodayData } from "@/server/services/today";
import { formatDateLabel } from "@/domain/dates";
import { formatBodyweightValue, formatVolume, formatWeightValue, weightUnit, type UnitSystem } from "@/domain/units";
import { nameLines, relativeDayPhrase, timeAgo, weekWorkoutsDone, workoutsDone } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, Eyebrow, SectionHeading, Skeleton, Stat, StatCell, StatRow } from "@/components/ui/primitives";
import { Pill, PillRow, RowList, SoftRow } from "@/components/ui/rows";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { SessionGrid, type SessionCell } from "@/components/ui/timeline";
import { PlasmaBlob } from "@/components/ui/plasma";
import { StartWorkoutButton } from "@/features/home/start-button";
import { WeekStrip } from "@/features/home/week-strip";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Today" };

/*
 * Home, as the plasma-glow board draws it: the greeting and the date, then the one thing the
 * person came for — today's workout as the lit card — its lifts as a small table, the week, a
 * snapshot row and the program grid. The sentence under the title says everything once; the
 * tables carry the numbers under column heads instead of prose.
 */

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const user = await requireUser();
  const profile = (await db.select({ onboardedAt: profiles.onboardedAt }).from(profiles).where(eq(profiles.userId, user.id)).limit(1))[0];
  // New accounts answer a few questions first so "today" means something.
  if (!profile?.onboardedAt) redirect("/onboarding");
  const data = await getToday(user.id);
  const first = user.name.split(" ")[0];
  const weekday = formatDateLabel(data.today, { weekday: "long" });
  const monthDay = formatDateLabel(data.today, { month: "long", day: "numeric" });
  const noProgram = data.kind === "no_program" || !data.enrollment;
  const calm = data.kind === "rest" || data.kind === "done_today" || data.kind === "not_started";
  // The lifts table stands beside the hot card when there is a workout to start now, and under the
  // quiet card (as the next workout's exercises) on rest and done days.
  const live = !data.activeWorkoutId && !noProgram && !!data.day && !calm && data.kind !== "program_complete";
  const preview = !data.activeWorkoutId && !noProgram && !!data.day && calm;

  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="border-b border-line-faint pb-6 pt-1.5">
        <Eyebrow>Ready when you are, {first}</Eyebrow>
        <p className="mt-3.5 text-display text-[48px] text-ink">
          {weekday}
          <br />
          <DisplayDate text={monthDay} />
        </p>
      </header>

      {/* The hero band: the card, and on wide screens its lifts beside it. */}
      <div className={cn("mt-[22px]", live && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-6")}>
        <TodayCard data={data} />
        {live && data.day ? <LiftsTable day={data.day} units={data.settings.units} label="Exercises today" head="Today" className="mt-[18px] lg:mt-0" /> : null}
        {preview && data.day ? <LiftsTable day={data.day} units={data.settings.units} label="Next workout's exercises" head="Target" className="mt-[18px]" /> : null}
      </div>

      <div className="mt-[26px] grid gap-[26px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-x-10">
        <div>
          {noProgram ? <WhatYouWillSee /> : null}
          {data.week.length ? (
            <section aria-labelledby="week-label">
              <SectionHeading id="week-label" title="This week" rule={false} hint={data.snapshot.weeklyPlanned ? weekWorkoutsDone(data.snapshot.weeklyDone, data.snapshot.weeklyPlanned) : undefined} />
              <WeekStrip days={data.week} className="mt-3" />
            </section>
          ) : null}
          <Snapshot data={data} />
        </div>
        <div>
          {data.progress && data.enrollment ? <ProgramSection data={data} /> : null}
          <RecentActivity data={data} className={cn("hidden lg:block", data.progress && data.enrollment && "lg:mt-[26px]")} />
        </div>
      </div>
    </div>
  );
}

/**
 * "December 1" in display type: Archivo's space glyph collapses at 62 % width, so the day number
 * gets a visible gap of its own (design review D-14, QA V-18).
 */
function DisplayDate({ text }: { text: string }) {
  const m = /^(.*\S)\s+(\d+)$/.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      {m[1]}
      <span className="ml-[0.14em]">{m[2]}</span>
    </>
  );
}

/** "Upper A — Bench" stacks as two display lines, the way the boards set a workout name. */
function DisplayName({ name }: { name: string }) {
  const parts = nameLines(name);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} className="block">
          {p}
        </span>
      ))}
    </>
  );
}

const SENTENCE = "mt-3 text-[13px] leading-[1.45] text-iron-200";
const SMALL_UNIT = "text-[12px] font-semibold text-ink-2 font-expanded";

/* ------------------------------------------------------------------ */

function TodayCard({ data }: { data: TodayData }) {
  const units = data.settings.units;

  if (data.activeWorkoutId) {
    return (
      <Card tone="hot" aria-labelledby="today-label" className="relative isolate overflow-hidden [transform:translateZ(0)]">
        <PlasmaBlob style={{ left: -40, top: 40 }} />
        <div className="relative px-5 pb-5 pt-[18px]">
          <p id="today-label" className="text-label text-signal-strong">
            In progress
          </p>
          <h1 className="mt-2 text-display text-[48px] text-ink">Workout in progress</h1>
          <p className={SENTENCE}>Your sets are saved. Pick up exactly where you left off.</p>
          <ButtonLink href={`/workout/${data.activeWorkoutId}`} variant="primary" size="xl" className="mt-[18px] w-full">
            Resume workout
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (data.kind === "no_program" || !data.enrollment) {
    return (
      <Card aria-labelledby="today-label" className="px-5 pb-5 pt-[18px]">
        <p id="today-label" className="text-label text-signal-strong">
          No program yet
        </p>
        <h1 className="mt-2 text-display text-[48px] text-ink">
          Pick a plan.
          <br />
          Then just show up.
        </h1>
        <p className={SENTENCE}>A program decides what you train each day and when the weight goes up. Choose one and today&apos;s workout appears here.</p>
        <ButtonLink href="/programs" variant="primary" size="xl" className="mt-[18px] w-full">
          Browse programs
        </ButtonLink>
        <StartWorkoutButton kind="empty" label="Or start an open workout" size="lg" variant="quiet" className="mt-2 w-full" />
      </Card>
    );
  }

  if (data.kind === "program_complete") {
    return (
      <Card aria-labelledby="today-label" className="px-5 pb-5 pt-[18px]">
        <p id="today-label" className="text-label text-ink-2">
          Program complete
        </p>
        <h1 className="mt-2 break-words text-display text-[48px] text-ink">{data.enrollment.programName} is done</h1>
        <p className={SENTENCE}>Every week is behind you. Review what changed, then choose what comes next.</p>
        <div className="mt-[18px] flex flex-col gap-2">
          <ButtonLink href="/progress" variant="primary" size="xl" className="w-full">
            See your progress
          </ButtonLink>
          <ButtonLink href="/programs" variant="secondary" size="lg" className="w-full">
            Choose the next program
          </ButtonLink>
        </div>
      </Card>
    );
  }

  const day = data.day;
  const notStarted = data.kind === "not_started";
  const isRest = data.kind === "rest" || notStarted;
  const doneToday = data.kind === "done_today";
  const isMakeup = data.kind === "makeup";
  const calm = isRest || doneToday;

  /* Rest day, done for today, program not started yet: a quiet card, then the next workout as a preview. */
  if (calm) {
    const eyebrow = notStarted ? "Starting soon" : isRest ? "Rest day" : "Done today";
    return (
      <Card aria-labelledby="today-label" className="px-5 pb-5 pt-[18px]">
        <p id="today-label" className="text-label text-ink-2">
          {eyebrow}
        </p>
        {doneToday ? (
          <>
            <h1 className="mt-2 text-display text-[48px] text-ink">Done for today</h1>
            <p className={SENTENCE}>
              {data.doneToday ? <><strong className="font-bold text-ink">{data.doneToday.name}</strong> is logged. </> : null}
              {day ? <>Next up is <strong className="font-bold text-ink">{day.name}</strong> {relativeDayPhrase(day.date, data.today)}, with loads updated from today.</> : "That was the last workout of the program."}
            </p>
          </>
        ) : notStarted ? (
          <>
            <h1 className="mt-2 break-words text-display text-[48px] text-ink">
              {!day ? "Program starting soon" : data.progress?.completed ? `Next workout ${relativeDayPhrase(day.date, data.today)}` : `Week 1 starts ${relativeDayPhrase(day.date, data.today)}`}
            </h1>
            <p className={SENTENCE}>
              {day ? (
                data.progress?.completed ? (
                  <>You are ahead of schedule. Next up is <strong className="font-bold text-ink">{day.name}</strong>; train it early if you are recovered.</>
                ) : (
                  <>Your first workout is <strong className="font-bold text-ink">{day.name}</strong>. Keen to start? Do it today and the schedule carries on from there.</>
                )
              ) : null}
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-2 text-display text-[48px] text-ink">Recover today</h1>
            <p className={SENTENCE}>
              Rest is part of the program. {day ? <>Next up is <strong className="font-bold text-ink">{day.name}</strong> {relativeDayPhrase(day.date, data.today)}.</> : null}
            </p>
          </>
        )}

        {day ? (
          <div className="mt-5 border-t border-line pt-[18px]">
            <p className="text-label text-signal-strong">Next workout {relativeDayPhrase(day.date, data.today)}</p>
            <h2 className="mt-2 min-w-0 break-words text-display text-[40px] text-ink">
              <DisplayName name={day.name} />
            </h2>
            <p className={SENTENCE}>
              Week {day.weekNumber} of {data.enrollment.durationWeeks}, day {day.dayNumber}. About {day.estimatedMinutes} minutes, {day.exercises.length} exercises, {day.setCount} sets.
            </p>
            <HeroPills hero={data.heroLift} units={units} when="next" />
            {day.notes ? <p className={SENTENCE}>{day.notes}</p> : null}
            <div className="mt-[18px] flex flex-col gap-2">
              {doneToday && data.doneToday ? (
                <ButtonLink href={`/workout/${data.doneToday.id}/summary`} variant="secondary" size="lg" className="w-full">
                  View today&apos;s summary
                </ButtonLink>
              ) : null}
              <StartWorkoutButton
                kind="program"
                enrollmentId={data.enrollment.id}
                weekNumber={day.weekNumber}
                dayNumber={day.dayNumber}
                variant="secondary"
                size="lg"
                className="w-full"
                label={doneToday ? "Start next workout early" : notStarted ? `Start ${day.name.split(" — ")[0]} today` : `Train ${day.name.split(" — ")[0]} today instead`}
              />
            </div>
          </div>
        ) : doneToday && data.doneToday ? (
          <ButtonLink href={`/workout/${data.doneToday.id}/summary`} variant="secondary" size="lg" className="mt-[18px] w-full">
            View today&apos;s summary
          </ButtonLink>
        ) : null}
      </Card>
    );
  }

  if (!day) return null;

  /* A workout today (or a make-up): the lit card. */
  return (
    <Card tone="hot" aria-labelledby="today-label" className="relative isolate overflow-hidden [transform:translateZ(0)]">
      <PlasmaBlob style={{ left: -40, top: 40 }} />
      <div className="relative px-5 pb-5 pt-[18px]">
        <p id="today-label" className="text-label text-signal-strong">
          {isMakeup ? "Make-up workout" : "Today"}
        </p>
        <h1 className="mt-2 min-w-0 break-words text-display text-[64px] text-ink">
          <DisplayName name={day.name} />
        </h1>
        <p className={SENTENCE}>
          Week {day.weekNumber} of {data.enrollment.durationWeeks}, day {day.dayNumber}.{" "}
          <Link href={`/programs/${data.enrollment.programSlug}`} className="hover:text-ink">
            {data.enrollment.programName}
          </Link>
          .
          <br />
          About {day.estimatedMinutes} minutes, {day.exercises.length} exercises, {day.setCount} sets.
        </p>
        <HeroPills hero={data.heroLift} units={units} when="today" />
        <StartWorkoutButton kind="program" enrollmentId={data.enrollment.id} weekNumber={day.weekNumber} dayNumber={day.dayNumber} className="mt-[18px] w-full" label={isMakeup ? "Start make-up workout" : "Start workout"} />
        {day.notes ? <p className={SENTENCE}>{day.notes}</p> : null}
      </div>
    </Card>
  );
}

/** The hot target pill for the workout's lead lift, with last time's top set beside it. */
function HeroPills({ hero, units, when }: { hero: HeroLift | null; units: UnitSystem; when: "today" | "next" }) {
  if (!hero) return null;
  const unit = weightUnit(units);
  const rec = hero.recommendation;
  const prev = hero.previousTop;
  // "102.5 kg × 12 reps" is too wide for the 40 px figure beside a second pill; step it down.
  const wide = !!rec && !!prev && `${formatWeightValue(rec.weightKg, units)}${rec.reps}`.length > 6;
  return (
    <PillRow className="mt-[18px]">
      <Pill
        tone="hot"
        size={wide ? "md" : "lg"}
        grow={prev ? 1.7 : 1}
        label={`${hero.name} ${when === "today" ? "today" : "next"}`}
        value={
          rec ? (
            <>
              {formatWeightValue(rec.weightKg, units)} <span className={SMALL_UNIT}>{unit}</span> × {rec.reps} <span className={SMALL_UNIT}>{rec.reps === 1 ? "rep" : "reps"}</span>
            </>
          ) : (
            <span className="font-semicondensed text-[22px] font-extrabold tracking-normal">Find your load</span>
          )
        }
      />
      {prev ? <Pill label="Last time" value={`${formatWeightValue(prev.weightKg, units)} ${unit} × ${prev.reps}`} /> : null}
    </PillRow>
  );
}

/* ------------------------------------------------------------------ */

type Day = NonNullable<TodayData["day"]>;

const LIFT_COLS: readonly Column[] = [
  { key: "lift", head: "Lift", align: "left" },
  { key: "sets", head: "Sets", track: "60px" },
  { key: "target", head: "Today", track: "92px" },
];

/** The workout's exercises as LIFT / SETS / TODAY: one soft row per lift, the load it will ask for. */
function LiftsTable({ day, units, label, head, className }: { day: Day; units: UnitSystem; label: string; head: string; className?: string }) {
  const unit = weightUnit(units);
  const cols: Column[] = [LIFT_COLS[0], LIFT_COLS[1], { ...LIFT_COLS[2], head }];
  return (
    <section aria-label={label} className={className}>
      <DataTable columns={cols} label="Lifts">
        {day.exercises.map((e, i) => {
          const sets = e.prescription?.sets ?? e.sets.length;
          const hold = !!e.prescription?.durationSec;
          // Carries (yoke, farmer's, sandbag) are prescribed in metres: "3 carries · 15 m", never "3 sets · —".
          const carry = !hold && !!e.prescription?.distanceM;
          const grouped = !!e.groupKey && day.exercises.some((o, j) => j !== i && o.groupKey === e.groupKey);
          const order = grouped ? day.exercises.filter((o, j) => j <= i && o.groupKey === e.groupKey).length : 0;
          return (
            <TableRow key={e.id} columns={cols} className="py-3">
              <Cell column={cols[0]} className="line-clamp-2 text-[15px] font-bold leading-[1.15] text-ink [overflow-wrap:anywhere]">
                <Link href={`/exercises/${e.exercise.slug}`} className="-my-3.5 inline-block py-3.5 hover:text-signal-strong">
                  {/* The superset marker and the name are two words for a screen reader ("A1 Barbell Curl"), one line on screen (E-13). */}
                  {grouped ? (
                    <>
                      <span className="mr-1 text-ink-3 font-semicondensed">{e.groupKey}{order}</span>{" "}
                    </>
                  ) : null}
                  {e.exercise.name}
                </Link>
              </Cell>
              <Cell column={cols[1]} className="whitespace-nowrap font-semicondensed text-[16px] font-extrabold text-ink-2 tnum">
                {sets} {hold ? (sets === 1 ? "hold" : "holds") : carry ? (sets === 1 ? "carry" : "carries") : sets === 1 ? "set" : "sets"}
              </Cell>
              <Cell column={cols[2]} className="whitespace-nowrap font-semicondensed text-[20px] font-black text-ink tnum">
                {hold ? (
                  `${e.prescription!.durationSec} sec`
                ) : carry ? (
                  `${e.prescription!.distanceM} m`
                ) : e.recommendation?.weightKg ? (
                  `${formatWeightValue(e.recommendation.weightKg, units)} ${unit} × ${e.recommendation.reps}`
                ) : (
                  <span className={SMALL_UNIT}>{e.recommendation ? "Find your load" : "—"}</span>
                )}
              </Cell>
            </TableRow>
          );
        })}
      </DataTable>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const PREVIEW = [
  { t: "Today's workout", d: "Exercises, sets and the loads to use." },
  { t: "This week", d: "Which days are done, next, or rest." },
  { t: "Snapshot", d: "Bodyweight, weeks in a row, weight lifted." },
  { t: "Your program", d: "Every workout of every week, done or to come." },
];

/** No program yet: what the home screen will hold once training starts. */
function WhatYouWillSee() {
  return (
    <section aria-label="What you'll see here" className="mb-[26px]">
      <Eyebrow>Once you&apos;re training, this screen shows</Eyebrow>
      <RowList className="mt-3">
        {PREVIEW.map((i) => (
          <SoftRow key={i.t}>
            <span className="block text-[14px] font-bold text-ink">{i.t}</span>
            <span className="mt-0.5 block text-meta text-ink-2">{i.d}</span>
          </SoftRow>
        ))}
      </RowList>
    </section>
  );
}

/** The snapshot row (D-6): three figures between two hairlines. */
function Snapshot({ data }: { data: TodayData }) {
  const s = data.snapshot;
  const units = data.settings.units;
  const unit = weightUnit(units).toUpperCase();
  return (
    <section aria-label="Snapshot" className="mt-[22px]">
      <StatRow>
        <StatCell>
          <Stat size="sm" label="Bodyweight" value={s.bodyweightKg != null ? formatBodyweightValue(s.bodyweightKg, units) : "—"} unit={s.bodyweightKg != null ? unit : undefined} />
        </StatCell>
        <StatCell>
          <Stat size="sm" label="Weeks in a row" value={String(s.streakWeeks)} />
        </StatCell>
        <StatCell grow={1.3}>
          <Stat size="sm" label="Lifted, 7 days" value={formatVolume(s.volume7dKg, units).split(" ")[0]} unit={unit} />
        </StatCell>
      </StatRow>
    </section>
  );
}

/** The program's own data as the picture: one column per week, one cell per workout. */
function ProgramSection({ data }: { data: TodayData }) {
  const p = data.progress!;
  const e = data.enrollment!;
  const cells: SessionCell[] = data.cells;
  // The week the grid outlines is the one holding the next workout (a finished week rolls the
  // outline, its label and the emitter forward together); the sentence keeps the calendar week.
  const gridWeek = data.day?.weekNumber ?? p.currentWeek;
  return (
    <section aria-labelledby="program-label">
      <SectionHeading
        id="program-label"
        title={e.programName}
        rule={false}
        hint={
          <Link href={`/programs/${e.programSlug}`} className="-my-4 inline-flex items-center py-4 hover:text-ink">
            Full program
          </Link>
        }
      />
      <p className="mt-1 text-meta text-ink-2">
        {workoutsDone(p.completed, p.total)}. You are in week {p.currentWeek} of {e.durationWeeks}.
      </p>
      <SessionGrid
        className="mt-3.5"
        weeks={e.durationWeeks}
        perWeek={e.daysPerWeek}
        cells={cells}
        currentWeek={gridWeek}
        emitter
        label={`Program grid: ${e.durationWeeks} weeks of ${e.daysPerWeek} workouts, ${p.completed} done, week ${gridWeek} in progress`}
      />
    </section>
  );
}

/** Finished workouts, records and milestones; a wide-screen column only (the phone stack ends at the program grid). */
function RecentActivity({ data, className }: { data: TodayData; className?: string }) {
  return (
    <Card className={cn("pb-5", className)}>
      <CardHeader title="Recent activity" />
      <div className="px-5 pt-3.5">
        {data.activity.length === 0 ? (
          <p className="text-sm leading-relaxed text-ink-2">Finish a workout and it shows up here, along with records and milestones.</p>
        ) : (
          <RowList>
            {data.activity.map((a) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-sm font-bold leading-snug text-ink [overflow-wrap:anywhere]">{a.title}</span>
                    {a.detail ? <span className="block truncate text-meta text-ink-2">{a.detail}</span> : null}
                  </span>
                  <time className="shrink-0 text-meta text-ink-3 tnum" dateTime={a.occurredAt.toISOString()}>
                    {timeAgo(a.occurredAt.getTime())}
                  </time>
                </>
              );
              return (
                <SoftRow key={a.id} className={cn("flex items-center gap-3", a.href && "p-0")} interactive={!!a.href}>
                  {a.href ? (
                    <Link href={a.href} className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-3">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </SoftRow>
              );
            })}
          </RowList>
        )}
      </div>
    </Card>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading today's workout">
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-3.5 h-20 w-64" />
      <Skeleton className="mt-[22px] h-[420px]" />
      <Skeleton className="mt-[18px] h-[330px]" />
      <div className="mt-[26px] grid gap-[26px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}
