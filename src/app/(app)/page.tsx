import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles } from "@/server/db/schema";
import { requireUser } from "@/server/auth/dal";
import { getToday, type TodayData } from "@/server/services/today";
import { formatDateLabel } from "@/domain/dates";
import { formatVolume, formatWeightValue, weightUnit, fromKg, formatBodyweightValue } from "@/domain/units";
import { prescriptionLabel, relativeDay, relativeDayPhrase, restLabel, setLine, TECHNIQUE_LABEL, timeAgo } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, Chip, PhotoPanel, Section, Segments, Skeleton, Stat, StatCell, StatGrid } from "@/components/ui/primitives";
import { StartWorkoutButton } from "@/features/home/start-button";
import { WeekStrip } from "@/features/home/week-strip";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Today" };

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
  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-6">
        <div className="min-w-0">
          <p className="text-label text-ink-2">
            {greeting()}, {first}
          </p>
          <p className="mt-2.5 text-display text-[44px] text-ink md:text-[48px]">
            {weekday}
            <span className="hidden md:inline">, </span>
            <br className="md:hidden" />
            {monthDay}
          </p>
        </div>
        {data.enrollment && data.progress ? (
          <p className="hidden text-[13px] font-bold uppercase tracking-[0.06em] text-ink md:block tnum">
            {data.enrollment.programName}
            <span className="font-semibold text-ink-2">
              {" "}
              — week {data.progress.currentWeek} of {data.enrollment.durationWeeks}
            </span>
          </p>
        ) : null}
      </header>

      <TodayCard data={data} />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-6">
          {noProgram ? <WhatYouWillSee /> : null}
          {data.week.length ? (
            <Section
              className="mt-0 md:rounded-xs md:border md:border-line md:p-5"
              title="This week"
              sub={data.progress ? `· week ${data.progress.currentWeek} of ${data.enrollment?.durationWeeks}` : undefined}
              action={
                <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2 tnum">
                  {data.snapshot.weeklyDone} / {data.snapshot.weeklyPlanned} sessions
                </span>
              }
            >
              <WeekStrip days={data.week} />
            </Section>
          ) : null}
          <Snapshot data={data} />
        </div>
        <div className="space-y-6">
          {data.progress && data.enrollment ? <ProgramProgress data={data} /> : null}
          <RecentActivity data={data} />
        </div>
      </div>
    </div>
  );
}

function greeting() {
  return "Ready when you are";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "Upper A — Bench" stacks as two poster lines, the way the boards set a session name. */
function DisplayName({ name }: { name: string }) {
  const parts = name.split(" — ");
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

/* ------------------------------------------------------------------ */

function TodayCard({ data }: { data: TodayData }) {
  const units = data.settings.units;

  if (data.activeWorkoutId) {
    return (
      <Card className="overflow-hidden border-signal p-5 sm:p-8">
        <Chip tone="signal">In progress</Chip>
        <h1 className="mt-4 text-display text-[48px] text-ink sm:text-[64px]">Workout in progress</h1>
        <p className="mt-3.5 max-w-[32ch] text-sm leading-relaxed text-ink-2">Your sets are saved. Pick up exactly where you left off.</p>
        <ButtonLink href={`/workout/${data.activeWorkoutId}`} variant="primary" size="xl" className="mt-5 w-full sm:w-auto">
          Resume workout
        </ButtonLink>
      </Card>
    );
  }

  if (data.kind === "no_program" || !data.enrollment) {
    return (
      <Card className="-mx-5 overflow-hidden border-x-0 shadow-[var(--shadow-float)] sm:mx-0 sm:border-x">
        <PhotoPanel label="Empty rack, lights on" className="pt-[140px]">
          <div className="px-5 pb-5 sm:px-8 sm:pb-8">
            <p className="text-label text-signal">No program yet</p>
            <h1 className="mt-2.5 max-w-[12ch] text-display text-[56px] text-ink sm:text-[72px]">Pick a plan. Then just show up.</h1>
            <p className="mt-3.5 max-w-[32ch] text-sm leading-relaxed text-ink-2">
              A program decides what you train each day and when the weight goes up. Choose one and today&apos;s session appears here.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <ButtonLink href="/programs" variant="primary" size="xl" className="w-full sm:w-auto">
                Browse programs
              </ButtonLink>
              <StartWorkoutButton kind="empty" label="Or start an open session" size="lg" variant="secondary" className="w-full border-0 text-ink-2 hover:bg-transparent hover:text-ink sm:w-auto" />
            </div>
          </div>
        </PhotoPanel>
      </Card>
    );
  }

  if (data.kind === "program_complete") {
    return (
      <Card className="p-5 sm:p-8">
        <Chip tone="ok">Program complete</Chip>
        <h1 className="mt-4 break-words text-display text-[48px] text-ink sm:text-[64px]">{data.enrollment.programName} is done</h1>
        <p className="mt-3.5 max-w-[36ch] text-sm leading-relaxed text-ink-2">Every week is behind you. Review what changed, then choose what comes next.</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <ButtonLink href="/progress" variant="primary" size="xl" className="w-full sm:w-auto">
            See your progress
          </ButtonLink>
          <ButtonLink href="/programs" variant="secondary" size="lg" className="w-full sm:w-auto">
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

  /* Rest day, done for today, program not started yet: the quiet card, then the next session as a preview. */
  if (calm) {
    const eyebrow = notStarted ? "Starting soon" : isRest ? "Rest day" : "Done today";
    return (
      <Card className="-mx-5 overflow-hidden border-x-0 sm:mx-0 sm:border-x">
        <div className="px-5 py-6 sm:p-8">
          <p className="text-label text-ink-2">{eyebrow}</p>
          {doneToday ? (
            <>
              <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">Done for today</h1>
              <p className="mt-4 max-w-[32ch] text-sm leading-relaxed text-ink-2">
                {data.doneToday ? <><strong className="font-bold text-ink">{data.doneToday.name}</strong> is logged. </> : null}
                {day ? <>Next up is <strong className="font-bold text-ink">{day.name}</strong> {relativeDayPhrase(day.date, data.today)}, with loads updated from today.</> : "That was the last session of the program."}
              </p>
            </>
          ) : notStarted ? (
            <>
              <h1 className="mt-2.5 break-words text-display text-[56px] text-ink sm:text-[64px]">
                {!day ? "Program starting soon" : data.progress?.completed ? `Next session ${relativeDayPhrase(day.date, data.today)}` : `Week 1 starts ${relativeDayPhrase(day.date, data.today)}`}
              </h1>
              <p className="mt-4 max-w-[32ch] text-sm leading-relaxed text-ink-2">
                {day ? (
                  data.progress?.completed ? (
                    <>You are ahead of schedule. Next up is <strong className="font-bold text-ink">{day.name}</strong>; train it early if you are recovered.</>
                  ) : (
                    <>Your first session is <strong className="font-bold text-ink">{day.name}</strong>. Keen to start? Do it today and the schedule carries on from there.</>
                  )
                ) : null}
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">Recover today</h1>
              <p className="mt-4 max-w-[32ch] text-sm leading-relaxed text-ink-2">
                Rest is part of the program. {day ? <>Next up is <strong className="font-bold text-ink">{day.name}</strong> {relativeDayPhrase(day.date, data.today)}.</> : null}
              </p>
            </>
          )}
        </div>

        {day ? (
          <div className="border-t border-line px-5 pb-5 pt-6 sm:px-8 sm:pb-8">
            <p className="text-label text-signal">Next session · {relativeDay(day.date, data.today)}</p>
            <div className="mt-2 flex items-end justify-between gap-3">
              <h2 className="min-w-0 break-words text-display text-[40px] text-ink sm:text-[48px]">
                <DisplayName name={day.name} />
              </h2>
              <p className="shrink-0 text-right text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2 tnum">
                Week {pad(day.weekNumber)} / Day {pad(day.dayNumber)}
                <span className="mt-1 block">
                  {day.estimatedMinutes} min · {day.exercises.length} exercises
                </span>
              </p>
            </div>
            <ol className="mt-4 border-t border-line">
              {day.exercises.map((e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-3 border-b border-line py-3">
                  <Link href={`/exercises/${e.exercise.slug}`} className="min-w-0 truncate text-sm font-bold text-ink hover:text-signal-soft">
                    {e.groupKey ? <span className="mr-1.5 font-condensed text-ink-3">{e.groupKey}</span> : null}
                    {e.exercise.name}
                  </Link>
                  <span className="shrink-0 font-condensed text-[20px] font-black text-ink-2 tnum">{prescriptionLabel(e.prescription) || `${e.sets.length} sets`}</span>
                </li>
              ))}
            </ol>
            {day.notes ? <p className="mt-4 text-sm leading-relaxed text-ink-2">{day.notes}</p> : null}
            <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
              {doneToday && data.doneToday ? (
                <ButtonLink href={`/workout/${data.doneToday.id}/summary`} variant="secondary" size="lg" className="w-full sm:w-auto">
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
                className="w-full sm:w-auto"
                label={doneToday ? "Start next session early" : notStarted ? `Start ${day.name.split(" — ")[0]} today` : `Train ${day.name.split(" — ")[0]} today instead`}
              />
            </div>
          </div>
        ) : doneToday && data.doneToday ? (
          <div className="border-t border-line p-5 sm:px-8">
            <ButtonLink href={`/workout/${data.doneToday.id}/summary`} variant="secondary" size="lg" className="w-full sm:w-auto">
              View today&apos;s summary
            </ButtonLink>
          </div>
        ) : null}
      </Card>
    );
  }

  if (!day) return null;
  const totalSets = day.exercises.reduce((a, e) => a + (e.prescription?.sets ?? e.sets.length), 0);

  /* A session today (or a make-up): the poster hero, with the exercise table beside it from tablet widths up. */
  return (
    <Card className="-mx-5 overflow-hidden border-x-0 shadow-[var(--shadow-float)] sm:mx-0 sm:border-x md:grid md:grid-cols-2 md:[&>*]:min-w-0">
      <div className="md:border-r md:border-line">
        <PhotoPanel label="Chalked hands on a knurled bar" className="h-[220px] md:h-[200px] xl:h-[260px]" />
        <div className="relative -mt-16 px-5 pb-6 sm:px-8 md:-mt-20">
          <p className="text-label text-signal">{isMakeup ? "Make-up session" : "Today's session"}</p>
          <h1 className="mt-2 min-w-0 break-words text-display text-[60px] text-ink sm:text-[76px] xl:text-[96px]">
            <DisplayName name={day.name} />
          </h1>
          <p className="mt-3.5 text-[13px] font-bold uppercase tracking-[0.06em] text-ink tnum">
            Week {pad(day.weekNumber)} / Day {pad(day.dayNumber)}{" "}
            <Link href={`/programs/${data.enrollment.programSlug}`} className="font-medium text-ink-2 hover:text-ink">
              — {data.enrollment.programName}
            </Link>
          </p>
          {day.muscleGroups.length ? <p className="mt-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-2">{day.muscleGroups.join(" · ")}</p> : null}

          <dl className="mt-5 grid grid-cols-3 border-y border-line">
            <Figure label="Time" value={String(day.estimatedMinutes)} unit="min" className="border-r border-line pr-3" />
            <Figure label="Exercises" value={pad(day.exercises.length)} className="border-r border-line px-3.5" />
            <Figure label="Sets" value={String(totalSets)} className="pl-3.5" />
          </dl>

          <StartWorkoutButton kind="program" enrollmentId={data.enrollment.id} weekNumber={day.weekNumber} dayNumber={day.dayNumber} className="mt-5 w-full" label={isMakeup ? "Start make-up session" : "Start workout"} />
        </div>
      </div>

      <section aria-label="Exercises today" className="border-t border-line md:border-t-0">
        <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_5.5rem] gap-x-2 border-b border-line px-5 py-3 text-label text-ink-2 sm:px-6">
          <span>Exercise</span>
          <span>Sets</span>
          <span className="text-right">Target</span>
        </div>
        <ol>
          {groupBlocks(day.exercises).map((block, bi) => (
            <li key={bi} className="border-b border-line last:border-b-0">
              {block.length > 1 ? (
                <p className="px-5 pt-3 text-label text-ink-3 sm:px-6">
                  {block[0].groupType === "giant_set" ? "Giant set" : block[0].groupType === "circuit" ? "Circuit" : "Superset"}: {block.map((_, i) => `${block[0].groupKey}${i + 1}`).join(" → ")} → rest
                </p>
              ) : null}
              {block.map((e, i) => {
                const detail = [
                  e.previousTop ? `Last ${setLine(e.previousTop.weightKg, e.previousTop.reps, units)}` : null,
                  `Rest ${restLabel(e.restSec)}`,
                  e.technique !== "none" ? TECHNIQUE_LABEL[e.technique] : null,
                  e.tempo ? `Tempo ${e.tempo}` : null,
                ].filter(Boolean);
                return (
                  <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_4.5rem_5.5rem] items-baseline gap-x-2 px-5 py-3.5 sm:px-6">
                    <div className="min-w-0">
                      <Link href={`/exercises/${e.exercise.slug}`} className="line-clamp-2 text-[15px] font-bold leading-snug text-ink hover:text-signal-soft">
                        {block.length > 1 ? <span className="mr-1.5 font-condensed text-ink-3">{e.groupKey}{i + 1}</span> : null}
                        {e.exercise.name}
                      </Link>
                      <p className="mt-1 truncate text-[12px] font-medium text-ink-2 tnum">{detail.join(" · ")}</p>
                    </div>
                    <span className="whitespace-nowrap font-semicondensed text-[16px] font-extrabold text-ink tnum">{prescriptionLabel(e.prescription) || `${e.sets.length} sets`}</span>
                    <span className="text-right font-condensed text-[22px] font-black text-ink tnum">
                      {e.recommendation?.weightKg ? (
                        <>
                          {formatWeightValue(e.recommendation.weightKg, units)} × {e.recommendation.reps}
                        </>
                      ) : (
                        <span className="text-[12px] font-semibold text-ink-2" style={{ fontStretch: "100%" }}>
                          {e.recommendation ? "Find your load" : "—"}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </li>
          ))}
        </ol>
        {day.notes ? <p className="border-t border-line px-5 py-4 text-sm leading-relaxed text-ink-2 sm:px-6">{day.notes}</p> : null}
      </section>
    </Card>
  );
}

function groupBlocks<T extends { groupKey: string | null }>(items: T[]): T[][] {
  const out: T[][] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.groupKey && last && last[0].groupKey === it.groupKey) last.push(it);
    else out.push([it]);
  }
  return out;
}

/** One cell of the hairline figure row under a session title: label on top, condensed number, small unit. */
function Figure({ label, value, unit, className }: { label: string; value: string; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0 py-3", className)}>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1">
        <span className="font-condensed text-[30px] font-black leading-none text-ink tnum">{value}</span>
        {unit ? <span className="text-[12px] font-semibold uppercase text-ink-2">{unit}</span> : null}
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const PREVIEW = [
  { t: "Today's session", d: "Exercises, sets and the loads to use." },
  { t: "This week", d: "Which days are done, next, or rest." },
  { t: "Progress", d: "Bodyweight, volume, streak and records." },
  { t: "Recent activity", d: "Finished sessions, PRs and milestones." },
];

/** No program yet: what the home screen will hold once training starts. */
function WhatYouWillSee() {
  return (
    <section aria-label="What you'll see here">
      <p className="text-label text-ink-2">Once you&apos;re training, this screen shows</p>
      <ol className="mt-3 border-t border-line">
        {PREVIEW.map((i, n) => (
          <li key={i.t} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 border-b border-line py-3">
            <span className="font-condensed text-[18px] font-black leading-none text-ink-3 tnum">{pad(n + 1)}</span>
            <span>
              <span className="block text-sm font-extrabold text-ink">{i.t}</span>
              <span className="mt-0.5 block text-[12px] text-ink-2">{i.d}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Snapshot({ data }: { data: TodayData }) {
  const s = data.snapshot;
  const units = data.settings.units;
  const delta = s.bodyweightDeltaKg != null ? fromKg(s.bodyweightDeltaKg, units) : null;
  return (
    <Section
      className="mt-0"
      title="Progress"
      action={
        <Link href="/progress" className="inline-flex h-11 items-center text-label text-ink-2 hover:text-ink">
          Details
        </Link>
      }
    >
      <StatGrid cols={2} className="sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
        <SnapCell href="/body">
          <Stat label="Bodyweight" value={s.bodyweightKg != null ? formatBodyweightValue(s.bodyweightKg, units) : "—"} unit={s.bodyweightKg != null ? weightUnit(units) : undefined} hint={delta != null ? `${delta > 0 ? "+" : ""}${delta.toFixed(1)} in 30 days` : s.bodyweightKg != null ? "Latest weigh-in" : "Log a weigh-in"} />
        </SnapCell>
        <SnapCell>
          <Stat label="Streak" value={pad(s.streakWeeks)} unit={s.streakWeeks === 1 ? "week" : "weeks"} hint="Weeks with training" />
        </SnapCell>
        <SnapCell>
          <Stat label="Volume / 7 days" value={formatVolume(s.volume7dKg, units).split(" ")[0]} unit={weightUnit(units)} hint="Working sets only" />
        </SnapCell>
        <SnapCell href="/progress/records">
          <Stat label="PRs / 30 days" value={String(s.prs30d)} tone="accent" />
        </SnapCell>
        <SnapCell href="/history">
          <Stat label="Workouts" value={String(s.workoutsCompleted)} hint="Completed" />
        </SnapCell>
        <SnapCell>
          <Stat label="This week" value={`${s.weeklyDone}/${s.weeklyPlanned || "—"}`} hint="Sessions done" />
        </SnapCell>
      </StatGrid>
    </Section>
  );
}

function SnapCell({ href, children }: { href?: string; children: React.ReactNode }) {
  return href ? (
    <StatCell className="p-0">
      <Link href={href} className="block px-4 py-4 transition-colors hover:bg-surface">
        {children}
      </Link>
    </StatCell>
  ) : (
    <StatCell>{children}</StatCell>
  );
}

function ProgramProgress({ data }: { data: TodayData }) {
  const p = data.progress!;
  const e = data.enrollment!;
  const window = p.weeks.filter((w) => Math.abs(w.weekNumber - p.currentWeek) <= 2 || w.weekNumber <= 1).slice(0, 5);
  const weeks = p.weeks.length <= 6 ? p.weeks : window;
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="truncate text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">{e.programName}</h2>
        <span className="font-condensed text-[26px] font-black leading-none text-ink tnum">{p.percent}%</span>
      </div>
      <p className="mt-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2 tnum">
        {p.completed} of {p.total} sessions — week {p.currentWeek} of {e.durationWeeks}
      </p>
      <ul className="mt-4 space-y-2.5">
        {weeks.map((w) => (
          <li key={w.weekNumber} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3">
            <span className={w.isCurrent ? "text-label text-signal" : "text-label text-ink-3"}>Week {pad(w.weekNumber)}</span>
            <Segments total={w.total} done={w.completed} missed={w.missed} label={`Week ${w.weekNumber}`} />
            <span className="w-8 text-right text-[12px] font-semibold text-ink-2 tnum">
              {w.completed}/{w.total}
            </span>
          </li>
        ))}
      </ul>
      <Link href={`/programs/${e.programSlug}`} className="mt-4 inline-flex h-11 items-center text-label text-ink-2 hover:text-ink">
        Full program
      </Link>
    </Card>
  );
}

function RecentActivity({ data }: { data: TodayData }) {
  return (
    <Card>
      <CardHeader title="Recent activity" />
      <div className="px-5 pb-5 pt-3">
        {data.activity.length === 0 ? (
          <p className="text-sm leading-relaxed text-ink-2">Finish a workout and it shows up here, along with records and milestones.</p>
        ) : (
          <ul className="border-t border-line">
            {data.activity.map((a) => {
              const body = (
                <>
                  <span className={cn("mt-1.5 size-1.5 shrink-0", a.kind === "personal_record" ? "bg-signal" : "bg-iron-500")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{a.title}</span>
                    {a.detail ? <span className="block truncate text-[12px] text-ink-2">{a.detail}</span> : null}
                  </span>
                  <time className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3 tnum" dateTime={a.occurredAt.toISOString()}>
                    {timeAgo(a.occurredAt.getTime())}
                  </time>
                </>
              );
              return (
                <li key={a.id} className="border-b border-line">
                  {a.href ? (
                    <Link href={a.href} className="-mx-2 flex items-start gap-3 rounded-xs px-2 py-3 transition-colors hover:bg-surface-2">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex items-start gap-3 py-3">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading today's workout">
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-3 h-20 w-64" />
      <Skeleton className="mt-6 h-[560px]" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    </div>
  );
}
