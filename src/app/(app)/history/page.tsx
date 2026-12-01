import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowUpRight } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { enrollmentHistory, listWorkouts, programFilterOptions, workoutsInMonth, type EnrollmentHistoryItem } from "@/server/services/history";
import { dateInTz, formatDateLabel, todayInTz } from "@/domain/dates";
import { isMonth, shiftMonth } from "@/domain/trends";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, PageHeader, ProgressBar, Skeleton } from "@/components/ui/primitives";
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

  const [list, days, enrollments] = await Promise.all([
    listWorkouts(user.id, { timezone: settings.timezone, programId, limit: show }),
    workoutsInMonth(user.id, month, { timezone: settings.timezone, programId }),
    enrollmentHistory(user.id),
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

  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        eyebrow="Training journal"
        title="History"
        action={
          <ButtonLink href="/progress" variant="secondary" icon={<ArrowUpRight className="size-4" />}>
            Progress
          </ButtonLink>
        }
      />

      {programs.length ? (
        <NavSelect
          label="Program"
          className="mb-6 max-w-xs"
          value={programId ?? ""}
          options={[{ value: "", label: "All workouts", href: href({ program: null }) }, ...programs.map((p) => ({ value: p.id, label: p.name, href: href({ program: p.id }) }))]}
        />
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10 lg:items-start">
        <section aria-labelledby="workouts-title" className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <h2 id="workouts-title" className="sr-only">
            {filtered ? `Workouts in ${filtered}` : "Workouts"}
          </h2>
          {list.items.length ? (
            <>
              <WorkoutList items={list.items} units={settings.units} today={today} />
              {list.hasMore ? (
                <div className="mt-5">
                  <ButtonLink href={href({ show: show + PAGE })} scroll={false} variant="secondary" size="lg" className="w-full sm:w-auto">
                    Show more
                  </ButtonLink>
                </div>
              ) : null}
            </>
          ) : (
            <EmptyJournal
              month={formatDateLabel(`${month}-01`, { month: "long", year: "numeric" })}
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
              body={filtered ? `Workouts you finish while following ${filtered} are listed here.` : "Finish your first workout and it lands here with date, duration, sets, volume and every rep."}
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

        <Card className="p-5 lg:col-start-2 lg:row-start-1">
          <MonthCalendar
            month={month}
            today={today}
            weekStartsOn={settings.weekStartsOn}
            days={days}
            prevHref={href({ month: shiftMonth(month, -1) })}
            nextHref={month < currentMonth ? href({ month: shiftMonth(month, 1) }) : null}
          />
        </Card>

        <Card className="p-5 lg:col-start-2 lg:row-start-2">
          <h2 className="text-label mb-4 text-ink">Programs</h2>
          <ProgramHistory items={enrollments} timeZone={settings.timezone} />
        </Card>
      </div>
    </div>
  );
}

/** The journal with nothing in it: the month rule, a faint row, and what to do next. */
function EmptyJournal({ month, title, body, action }: { month: string; title: React.ReactNode; body: string; action: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 border-t-2 border-chalk py-3.5">
        <span className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-ink">{month}</span>
        <span className="text-[12px] font-semibold uppercase text-ink-2">0 sessions</span>
      </div>
      <div className="border-t border-line py-10 sm:py-14">
        <div aria-hidden className="grid grid-cols-[76px_minmax(0,1fr)] gap-3 opacity-35">
          <span className="h-7 bg-surface-3" />
          <span>
            <span className="block h-7 w-3/5 bg-surface-3" />
            <span className="mt-2.5 block h-3.5 w-4/5 bg-surface-2" />
          </span>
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
      <div className="text-sm text-ink-2">
        <p>You have not followed a program yet.</p>
        <Link href="/programs" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
          Browse programs <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((e) => (
        <li key={e.id} className="py-4 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3">
            <Link href={`/programs/${e.programSlug}`} className="-my-3 min-w-0 truncate py-3 font-semicondensed text-[20px] font-black uppercase leading-none text-ink hover:text-signal-soft">
              {e.programName}
            </Link>
            <Chip tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Chip>
          </div>
          <p className="mt-1.5 text-xs text-ink-3">
            Started {formatDateLabel(e.startDate, { month: "short", day: "numeric", year: "numeric" })}
            {e.completedAt ? ` · finished ${formatDateLabel(dateInTz(e.completedAt, timeZone), { month: "short", day: "numeric", year: "numeric" })}` : ""}
          </p>
          <ProgressBar className="mt-3" value={e.sessionsDone} max={e.sessionsTotal} label={`${e.programName} completion`} />
          <p className="mt-1.5 text-label text-ink-2 tnum">
            {e.sessionsDone} of {e.sessionsTotal} sessions · {e.percent}%
          </p>
        </li>
      ))}
    </ul>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading history">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-4 h-12 w-52" />
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
        <div>
          <Skeleton className="h-11" />
          <div className="mt-2 space-y-2">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        </div>
        <div className="space-y-8">
          <Skeleton className="h-80" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </div>
  );
}
