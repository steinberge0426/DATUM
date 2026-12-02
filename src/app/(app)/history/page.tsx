import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { getActiveEnrollment } from "@/server/services/today";
import { enrollmentHistory, listWorkouts, programFilterOptions, workoutCountsByMonth, workoutsInMonth, type EnrollmentHistoryItem } from "@/server/services/history";
import { dateInTz, formatDateLabel, todayInTz } from "@/domain/dates";
import { programProgress } from "@/domain/schedule";
import { isMonth, shiftMonth } from "@/domain/trends";
import { workoutsDone } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, ProgressBar, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { RowList, SoftRow } from "@/components/ui/rows";
import { MonthCalendar } from "@/features/history/calendar";
import { WorkoutList } from "@/features/history/workout-list";
import { NavSelect } from "@/features/history/nav-select";
import { nowDate } from "@/server/clock";

export const metadata: Metadata = { title: "History" };

const PAGE = 20;

export default function HistoryPage(props: PageProps<"/history">) {
  return (
    <Suspense fallback={<HistorySkeleton />}>
      <History searchParams={props.searchParams} />
    </Suspense>
  );
}

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

async function History({ searchParams }: { searchParams: PageProps<"/history">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const settings = await getSettings(user.id);
  const today = todayInTz(settings.timezone, await nowDate());
  const currentMonth = today.slice(0, 7);
  const requested = one(sp.month);
  const month = isMonth(requested) && requested <= currentMonth ? requested : currentMonth;
  const show = Math.min(Math.max(Number(one(sp.show)) || PAGE, PAGE), 500);

  const programs = await programFilterOptions(user.id);
  const programParam = one(sp.program);
  const programId = programs.some((p) => p.id === programParam) ? programParam! : null;

  const [list, counts, days, enrollments, active] = await Promise.all([
    listWorkouts(user.id, {
      timezone: settings.timezone,
      programId,
      limit: show,
    }),
    workoutCountsByMonth(user.id, { timezone: settings.timezone, programId }),
    workoutsInMonth(user.id, month, { timezone: settings.timezone, programId }),
    enrollmentHistory(user.id),
    getActiveEnrollment(user.id, settings),
  ]);

  const href = (p: { month?: string; program?: string | null; show?: number }) => {
    const q = new URLSearchParams();
    const m = p.month ?? month;
    if (m !== currentMonth) q.set("month", m);
    const prog = p.program === undefined ? programId : p.program;
    if (prog) q.set("program", prog);
    if (p.show && p.show > PAGE) q.set("show", String(p.show));
    const s = q.toString();
    return s ? `/history?${s}` : "/history";
  };

  const filtered = programId ? programs.find((p) => p.id === programId)?.name : null;
  // The one fact the title lacks: where the lifter is in their program (D-1).
  const programLine = active ? `${active.program.name}, week ${programProgress(active.schedule, active.program.daysPerWeek, today, active.completed).currentWeek} of ${active.program.durationWeeks}.` : null;

  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="flex items-end justify-between gap-3 border-b border-line-faint pt-1.5 pb-[22px]">
        <div className="min-w-0">
          <h1 className="text-display text-[48px] text-ink">History</h1>
          {programLine ? <p className="mt-2 text-meta text-ink-2">{programLine}</p> : null}
        </div>
        <Link href="/progress" className="-mb-3 inline-flex h-11 shrink-0 items-center text-hint text-ink-2 hover:text-ink">
          Progress
        </Link>
      </header>

      {programs.length ? (
        <NavSelect
          label="Program"
          className="mt-[22px]"
          value={programId ?? ""}
          options={[
            { value: "", label: "All workouts", href: href({ program: null }) },
            ...programs.map((p) => ({
              value: p.id,
              label: p.name,
              href: href({ program: p.id }),
            })),
          ]}
        />
      ) : null}

      <div className="lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <section aria-labelledby="workouts-title" className="mt-[26px] lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <h2 id="workouts-title" className="sr-only">
            {filtered ? `Workouts in ${filtered}` : "Workouts"}
          </h2>
          {list.items.length ? (
            <>
              <WorkoutList items={list.items} units={settings.units} monthCounts={counts} />
              {list.hasMore ? (
                <ButtonLink href={href({ show: show + PAGE })} scroll={false} variant="secondary" size="lg" className="mt-4 w-full text-ink-2 tracking-[0.06em]">
                  Show older
                </ButtonLink>
              ) : null}
            </>
          ) : (
            <EmptyJournal
              month={formatDateLabel(`${month}-01`, {
                month: "long",
                year: "numeric",
              })}
              title={
                filtered ? (
                  <>
                    Nothing
                    <br />
                    in this program
                  </>
                ) : (
                  <>
                    Nothing
                    <br />
                    logged yet
                  </>
                )
              }
              body={filtered ? `Workouts you finish while following ${filtered} are listed here.` : "Finish your first workout and it lands here with its date, minutes, sets, weight lifted and every rep."}
              action={
                filtered ? (
                  <ButtonLink href={href({ program: null })} variant="secondary" size="lg" className="w-full sm:w-auto">
                    Show all workouts
                  </ButtonLink>
                ) : (
                  <ButtonLink href="/workout" variant="primary" size="xl" className="w-full sm:w-auto">
                    Start a workout
                  </ButtonLink>
                )
              }
            />
          )}
        </section>

        {/* Reference on the right at desktop widths only: the month at a glance and past programs. */}
        <Card className="hidden p-5 lg:col-start-2 lg:row-start-1 lg:mt-[26px] lg:block">
          <MonthCalendar month={month} today={today} weekStartsOn={settings.weekStartsOn} days={days} prevHref={href({ month: shiftMonth(month, -1) })} nextHref={month < currentMonth ? href({ month: shiftMonth(month, 1) }) : null} />
        </Card>

        <Card className="hidden p-5 lg:col-start-2 lg:row-start-2 lg:block">
          <SectionHeading title="Programs" rule={false} />
          <ProgramHistory items={enrollments} timeZone={settings.timezone} />
        </Card>
      </div>
    </div>
  );
}

/** The journal with nothing in it: the month heading, a faint row, and what to do next. */
function EmptyJournal({ month, title, body, action }: { month: string; title: React.ReactNode; body: string; action: React.ReactNode }) {
  return (
    <div>
      <SectionHeading as="h3" title={month} hint="0 workouts" />
      <div className="py-10 sm:py-14">
        <div aria-hidden className="grid grid-cols-[26px_minmax(0,1fr)_48px] gap-1.5 opacity-35">
          <span className="h-[52px] rounded-soft bg-surface-3" />
          <span className="h-[52px] rounded-soft bg-surface-3" />
          <span className="h-[52px] rounded-soft bg-surface-2" />
        </div>
        <h3 className="text-display mt-7 text-[44px] text-ink">{title}</h3>
        <p className="mt-3.5 max-w-[30ch] text-sm leading-relaxed text-ink-2">{body}</p>
        <div className="mt-6">{action}</div>
      </div>
    </div>
  );
}

const STATUS: Record<EnrollmentHistoryItem["status"], { label: string; tone: "signal" | "ok" | "warn" | "neutral" }> = {
  active: { label: "In progress", tone: "signal" },
  completed: { label: "Completed", tone: "ok" },
  paused: { label: "Paused", tone: "warn" },
  abandoned: { label: "Stopped", tone: "neutral" },
};

function ProgramHistory({ items, timeZone }: { items: EnrollmentHistoryItem[]; timeZone: string }) {
  if (!items.length) {
    return (
      <p className="mt-3 text-sm text-ink-2">
        You have not followed a program yet.{" "}
        <Link href="/programs" className="-my-3.5 inline-block py-3.5 font-bold text-ink hover:text-signal-strong">
          Browse programs
        </Link>
        .
      </p>
    );
  }
  return (
    <RowList className="mt-3.5">
      {items.map((e) => (
        <SoftRow key={e.id}>
          <div className="flex items-start justify-between gap-3">
            <Link href={`/programs/${e.programSlug}`} className="min-w-0 truncate text-[13px] font-bold text-ink hover:text-signal-strong">
              {e.programName}
            </Link>
            <Chip tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Chip>
          </div>
          <p className="mt-1 text-[11px] font-medium text-ink-3">
            Started{" "}
            {formatDateLabel(e.startDate, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
            {e.completedAt ? `, finished ${formatDateLabel(dateInTz(e.completedAt, timeZone), { month: "short", day: "numeric", year: "numeric" })}` : ""}.
          </p>
          <ProgressBar className="mt-3" value={e.sessionsDone} max={e.sessionsTotal} label={`${e.programName} completion`} />
          <p className="mt-1.5 text-meta text-ink-2 tnum">{workoutsDone(e.sessionsDone, e.sessionsTotal)}</p>
        </SoftRow>
      ))}
    </RowList>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading history">
      <Skeleton className="h-12 w-52" />
      <Skeleton className="mt-3 h-3 w-44" />
      <Skeleton className="mt-8 h-12" />
      <div className="mt-8 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
        <div>
          <Skeleton className="h-3 w-40" />
          <div className="mt-6 space-y-1.5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[52px]" />
            ))}
          </div>
        </div>
        <div className="hidden space-y-8 lg:block">
          <Skeleton className="h-80" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </div>
  );
}
