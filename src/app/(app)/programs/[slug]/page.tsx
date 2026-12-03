import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, Play } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { currentProgramHero, programPage, shortDayName } from "@/server/services/program-library";
import { getActiveWorkoutId } from "@/server/services/workouts";
import { formatDateLabel, weekdayName } from "@/domain/dates";
import { weekdayOrder } from "@/domain/schedule";
import { weekPhrase, workoutsDone } from "@/lib/format";
import { Card, Eyebrow, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { RowList, SoftRow } from "@/components/ui/rows";
import { Timeline12 } from "@/components/ui/timeline";
import { Emitter, PlasmaBlob } from "@/components/ui/plasma";
import { ButtonLink } from "@/components/ui/button";
import { StartWorkoutButton } from "@/features/home/start-button";
import { EnrollPanel } from "@/features/programs/enroll-panel";
import { LeaveProgramButton } from "@/features/programs/leave-program";
import { DayTable, WeekDetail, WeekDetailSkeleton, WeekList } from "@/features/programs/week-structure";
import { forLine, listWords, phaseBlocks } from "@/features/programs/labels";
import { GoalTile } from "@/features/programs/goal-icon";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Program" };

export default function ProgramDetailPage(props: PageProps<"/programs/[slug]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Detail params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Detail({ params, searchParams }: { params: PageProps<"/programs/[slug]">["params"]; searchParams: PageProps<"/programs/[slug]">["searchParams"] }) {
  const [{ slug }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const data = await programPage(user.id, slug);
  if (!data) notFound();
  const { program: p, coach, weeks, settings, active, enrolledHere, progress, todaySlot, currentWeek } = data;
  const [hero, activeWorkoutId] = await Promise.all([enrolledHere ? currentProgramHero(user.id) : null, enrolledHere ? getActiveWorkoutId(user.id) : null]);
  const weekParam = Number(Array.isArray(sp.week) ? sp.week[0] : sp.week);
  const openWeek = weeks.some((w) => w.weekNumber === weekParam) ? weekParam : null;
  const blocks = phaseBlocks(weeks);
  const here = enrolledHere && active && progress ? { active, progress } : null;

  const trainingDays = here
    ? [...here.active.trainingWeekdays].sort((a, b) => weekdayOrder(a, settings.weekStartsOn) - weekdayOrder(b, settings.weekStartsOn)).map((d) => weekdayName(d, true))
    : [];
  const facts = here
    ? `${p.durationWeeks} weeks, ${p.daysPerWeek} days a week: ${listWords(trainingDays)}. Started ${formatDateLabel(here.active.startDate, { month: "long", day: "numeric" })}.`
    : `${p.durationWeeks} weeks, ${p.daysPerWeek} days a week. ${forLine(p.goal, p.difficulty)}`;

  const enrollPanel = (
    <EnrollPanel
      programId={p.id}
      programName={p.name}
      daysPerWeek={p.daysPerWeek}
      defaultWeekdays={enrolledHere && active ? active.trainingWeekdays : p.defaultWeekdays}
      weekStartsOn={settings.weekStartsOn}
      today={data.today}
      current={active ? { name: active.programName, isThisProgram: enrolledHere } : null}
    />
  );

  // This week: the day to do now (today's, or the make-up offered today) as the hot card, every other
  // day as a row. Once today's workout is done (or on a rest day) there is nothing to start, so no card.
  const toDo = todaySlot?.kind === "scheduled" || todaySlot?.kind === "makeup";
  const todayDay = toDo && todaySlot?.dayNumber != null && currentWeek ? (currentWeek.days.find((d) => d.dayNumber === todaySlot.dayNumber) ?? null) : null;
  const cw = here?.progress.currentWeek ?? null;
  const dayState = (dayNumber: number) => (hero && cw ? (hero.cells[(cw - 1) * p.daysPerWeek + (dayNumber - 1)] ?? "later") : "later");
  const dayMeta = (dayNumber: number) => {
    const weekday = todaySlot?.weekdayByDay[dayNumber] ?? `Day ${dayNumber}`;
    if (todayDay && todayDay.dayNumber === dayNumber) return todaySlot?.kind === "makeup" ? `${weekday}, missed. Make it up today.` : `${weekday}. Today.`;
    return dayState(dayNumber) === "done" ? `${weekday}. Done.` : `${weekday}.`;
  };

  return (
    <div className="animate-[var(--animate-rise)]">
      <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <header className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Link href="/programs" className="-ml-2 inline-flex h-11 items-center gap-1 pl-1 pr-3 text-hint text-ink-2 hover:text-ink">
            <ChevronLeft className="size-5" strokeWidth={1.8} aria-hidden />
            Programs
          </Link>
          <Eyebrow className="mt-3">{enrolledHere ? "Current program" : "Program"}</Eyebrow>
          <div className="mt-3.5 flex items-start gap-3 border-b border-line-faint pb-[22px]">
            <GoalTile goal={p.goal} className="mt-1" />
            <h1 className="min-w-0 break-words text-display text-[56px] text-ink sm:text-[64px]">{p.name}</h1>
          </div>
          <p className="mt-5 text-[14px] font-semibold leading-[1.45] text-ink">{facts}</p>
          {!enrolledHere && p.tagline ? <p className="mt-2 text-[13px] leading-[1.45] text-ink-2">{p.tagline}</p> : null}
          {!enrolledHere && p.description ? <p className="mt-2 max-w-[56ch] whitespace-pre-line text-[13px] leading-[1.5] text-ink-2">{p.description}</p> : null}
        </header>

        <aside className={cn("mt-6 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:sticky lg:top-10", enrolledHere && "order-last lg:order-none")} aria-label="Enrollment">
          {enrolledHere ? (
            <Card as="div">
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-heading text-ink [&::-webkit-details-marker]:hidden">
                  Restart or change training days
                  <span className="text-hint text-ink-2 group-open:hidden">Show</span>
                  <span className="hidden text-hint text-ink-2 group-open:inline">Hide</span>
                </summary>
                <div className="border-t border-line p-4 sm:p-5">{enrollPanel}</div>
              </details>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5">
              <SectionHeading title="Start this program" rule={false} />
              <p className="mt-1.5 text-meta text-ink-2">
                Choose the {p.daysPerWeek} days you train. Day 1 lands on the first day you pick each week.
              </p>
              <div className="mt-5">{enrollPanel}</div>
            </Card>
          )}
        </aside>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          {here && currentWeek ? (
            <section aria-labelledby="this-week-heading" className="mt-6">
              <SectionHeading id="this-week-heading" title="This week" hint={`${weekPhrase(here.progress.currentWeek, p.durationWeeks)} ${workoutsDone(here.progress.completed, here.progress.total)}.`} />
              <Timeline12 className="mt-3.5" blocks={blocks} currentWeek={here.progress.currentWeek} weeks={p.durationWeeks} label={`The ${p.durationWeeks} weeks in blocks`} />
              {todayDay ? (
                <Card as="article" tone="hot" aria-label={`Today, ${shortDayName(todayDay.name)}`} className="mt-3.5 bg-surface-2">
                  <Emitter className="p-3.5">
                    <PlasmaBlob motion="breathe" blur={26} className="opacity-[var(--glow-halo)]" style={{ right: -40, top: -50, width: 180, height: 120 }} />
                    <div className="relative flex items-center justify-between gap-3">
                      <h3 className="min-w-0 text-display text-[26px] text-ink">{shortDayName(todayDay.name)}</h3>
                      <span className="relative -top-px shrink-0 text-meta leading-none text-signal-strong">{dayMeta(todayDay.dayNumber)}</span>
                    </div>
                    <div className="relative mt-1">
                      <DayTable exercises={todayDay.exercises} label={`${shortDayName(todayDay.name)} exercises`} />
                      {activeWorkoutId ? (
                        <ButtonLink href={`/workout/${activeWorkoutId}`} variant="primary" size="xl" className="mt-3.5 w-full" icon={<Play className="size-4" fill="currentColor" strokeWidth={0} aria-hidden />}>
                          Resume workout
                        </ButtonLink>
                      ) : (
                        <StartWorkoutButton
                          kind="program"
                          enrollmentId={here.active.enrollmentId}
                          weekNumber={here.progress.currentWeek}
                          dayNumber={todayDay.dayNumber}
                          className="mt-3.5 w-full"
                          label={todaySlot?.kind === "makeup" ? "Start make-up session" : "Start workout"}
                        />
                      )}
                    </div>
                  </Emitter>
                </Card>
              ) : null}
              <RowList as="ol" className="mt-1.5" aria-label={todayDay ? "Other days this week" : "Days this week"}>
                {currentWeek.days
                  .filter((d) => !todayDay || d.dayNumber !== todayDay.dayNumber)
                  .map((d) => (
                    <SoftRow key={d.id} as="li" className="p-0">
                      <Link
                        href={`/programs/${p.slug}?week=${here.progress.currentWeek}#week-${here.progress.currentWeek}-day-${d.dayNumber}`}
                        scroll={false}
                        aria-label={`${shortDayName(d.name)}, ${dayMeta(d.dayNumber)} Tap to see the exercises`}
                        className="flex h-[50px] items-center justify-between gap-3 px-3.5"
                      >
                        <span className="min-w-0 truncate text-display text-[18px] text-ink">{shortDayName(d.name)}</span>
                        <span className="shrink-0 whitespace-nowrap text-meta text-ink-2">{dayMeta(d.dayNumber)}</span>
                      </Link>
                    </SoftRow>
                  ))}
              </RowList>
            </section>
          ) : null}

          <section aria-labelledby="structure-heading" className="mt-[26px]">
            <SectionHeading id="structure-heading" title="Week by week" hint={here ? "Tap a week for its days, or what you lifted" : "Tap a week for its days"} />
            <WeekList slug={p.slug} weeks={weeks} openWeek={openWeek} progress={progress?.weeks ?? null} cells={hero?.cells ?? null} currentWeek={cw} daysPerWeek={p.daysPerWeek}>
              {openWeek ? (
                <Suspense key={openWeek} fallback={<WeekDetailSkeleton />}>
                  <WeekDetail programId={p.id} weekNumber={openWeek} />
                </Suspense>
              ) : null}
            </WeekList>
          </section>

          {here ? (
            <section aria-label="Leave" className="mt-4">
              <LeaveProgramButton enrollmentId={here.active.enrollmentId} programName={p.name} />
            </section>
          ) : null}

          {coach ? (
            <section aria-labelledby="coach-heading" className="mt-[18px]">
              <SectionHeading id="coach-heading" title="Coach" />
              <div className="mt-3.5 flex items-start gap-3">
                <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-soft border border-line bg-surface-2 text-[20px] font-black uppercase text-ink font-condensed">
                  {coach.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-ink">{coach.name}</p>
                  {coach.bio ? <p className="mt-1 text-[13px] leading-[1.5] text-ink-2">{coach.bio}</p> : null}
                </div>
              </div>
            </section>
          ) : null}

          {/* Credit where the method comes from, and the health note (see docs/LEGAL_REVIEW.md). */}
          <section aria-label="About this program" className="mt-[26px] border-t border-line-faint pt-4 text-[12px] leading-[1.5] text-ink-3">
            {p.basedOn ? (
              <p>
                <span className="text-ink-2">Based on {p.basedOn}.</span> DATUM is not affiliated with or endorsed by the people or organisations named here.
              </p>
            ) : null}
            <p className={p.basedOn ? "mt-2" : undefined}>
              General training information, not medical advice. Check with a doctor before you start if you have an injury, a health condition or are pregnant, and stop if something hurts.{" "}
              <Link href="/terms#health" className="-my-3 inline-block py-3 text-ink-2 underline underline-offset-2 hover:text-ink">
                Health note
              </Link>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading program">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Skeleton className="h-64" />
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-80" />
        </div>
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
