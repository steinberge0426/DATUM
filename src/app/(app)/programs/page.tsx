import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { currentEnrollment, libraryPrograms, type LibraryFilters } from "@/server/services/program-library";
import { formatDateLabel } from "@/domain/dates";
import { GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { EmptyState, PhotoPanel, Skeleton } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { ProgramCard } from "@/features/programs/program-card";
import { ProgramFilters, type FilterValues } from "@/features/programs/filters";

export const metadata: Metadata = { title: "Programs" };

export default function ProgramsPage(props: PageProps<"/programs">) {
  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="pb-5">
        <p className="text-label text-ink-2">Plans built week by week</p>
        <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">Programs</h1>
      </header>
      <Suspense fallback={<LibrarySkeleton />}>
        <Library searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

/** Unknown or malformed values are ignored rather than producing an error page. */
function parseFilters(sp: Record<string, string | string[] | undefined>): { values: FilterValues; filters: LibraryFilters } {
  const values: FilterValues = {};
  const filters: LibraryFilters = {};
  const goal = one(sp.goal);
  if (goal && goal in GOAL_LABEL) values.goal = filters.goal = goal;
  const level = one(sp.level);
  if (level && level in LEVEL_LABEL) values.level = filters.level = level;
  const days = Number(one(sp.days));
  if (Number.isInteger(days) && days >= 2 && days <= 6) {
    values.days = String(days);
    filters.days = days;
  }
  const equipment = one(sp.equipment);
  if (equipment === "minimal" || equipment === "full") values.equipment = filters.equipment = equipment;
  const weeks = Number(one(sp.weeks));
  if ([6, 8, 12].includes(weeks)) {
    values.weeks = String(weeks);
    filters.maxWeeks = weeks;
  }
  return { values, filters };
}

async function Library({ searchParams }: { searchParams: PageProps<"/programs">["searchParams"] }) {
  const [sp, user] = await Promise.all([searchParams, requireUser()]);
  const { values, filters } = parseFilters(sp);
  const [rows, current] = await Promise.all([libraryPrograms(filters), currentEnrollment(user.id)]);
  const filtered = Object.keys(values).length > 0;

  return (
    <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <ProgramFilters current={values} />
      <div className="min-w-0">
        {current && !filtered ? (
          <Link href={`/programs/${current.slug}`} className="group mb-7 block rounded-xs border border-line shadow-[var(--shadow-float)]">
            <PhotoPanel label="Lifter walking out a squat">
              <div className="flex min-h-[300px] flex-col justify-between p-5">
                <span className="inline-flex h-6 items-center self-start rounded-xs bg-signal px-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-signal-ink">Current</span>
                <span className="block">
                  <span className="block break-words text-display text-[52px] text-ink group-hover:text-signal-soft">{current.name}</span>
                  <span className="mt-3 block text-[12px] font-bold uppercase tracking-[0.08em] text-ink-2">Started {formatDateLabel(current.startDate, { month: "short", day: "numeric" })}</span>
                </span>
              </div>
            </PhotoPanel>
          </Link>
        ) : null}
        <p className="text-label text-ink-2 tnum" aria-live="polite">
          {rows.length} {rows.length === 1 ? "program" : "programs"}
          {filtered ? " match your filters" : ""}
          {current && filtered ? (
            <>
              <span className="text-ink-3"> · </span>
              You are following{" "}
              <Link href={`/programs/${current.slug}`} className="text-ink hover:text-signal-soft">
                {current.name}
              </Link>
            </>
          ) : null}
        </p>
        {rows.length === 0 ? (
          <EmptyState
            className="mt-4"
            title="No programs match these filters"
            body="Try fewer filters, or widen the duration or days per week. Every program can be started on the days that suit you."
            action={
              <Link href="/programs" scroll={false} className={buttonClass("secondary", "md")}>
                Clear filters
              </Link>
            }
          />
        ) : (
          <ul className="mt-3 border-t border-line">
            {rows.map(({ program, coach }) => (
              <ProgramCard key={program.id} program={program} coachName={coach?.name} isCurrent={current?.programId === program.id} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading programs" className="grid grid-cols-1 gap-x-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="hidden space-y-6 lg:block">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <div>
        <Skeleton className="mb-3 h-11 lg:hidden" />
        <Skeleton className="mb-6 h-12 lg:hidden" />
        <Skeleton className="mb-4 h-3 w-40" />
        <div className="space-y-px">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      </div>
    </div>
  );
}
