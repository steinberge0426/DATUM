import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { currentEnrollment, currentProgramHero, libraryPrograms, type LibraryFilters, type ProgramHero } from "@/server/services/program-library";
import { GOAL_LABEL, LEVEL_LABEL, weekPhrase, workoutsDone } from "@/lib/format";
import { Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { RowList } from "@/components/ui/rows";
import { SessionGrid, type SessionCell } from "@/components/ui/timeline";
import { Emitter, PlasmaBlob } from "@/components/ui/plasma";
import { buttonClass } from "@/components/ui/button";
import { ProgramRow } from "@/features/programs/program-row";
import { ProgramFilters, type FilterValues } from "@/features/programs/filters";
import { GoalTile } from "@/features/programs/goal-icon";
import { nextUpWords } from "@/features/programs/labels";

export const metadata: Metadata = { title: "Programs" };

export default function ProgramsPage(props: PageProps<"/programs">) {
  return (
    <div className="animate-[var(--animate-rise)]">
      <header className="border-b border-line-faint pb-6 pt-1.5">
        <h1 className="text-display text-[56px] text-ink sm:text-[64px]">Programs</h1>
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
  const filtered = Object.keys(values).length > 0;
  const [rows, current, hero] = await Promise.all([libraryPrograms(filters), currentEnrollment(user.id), filtered ? null : currentProgramHero(user.id)]);
  // With the hero on screen the current program is not listed again; a filtered list shows it in place.
  const listed = hero && current ? rows.filter((r) => r.program.id !== current.programId) : rows;
  const countLine = filtered
    ? `${listed.length} ${listed.length === 1 ? "program matches" : "programs match"} your filters`
    : hero
      ? `${listed.length} other ${listed.length === 1 ? "program" : "programs"}`
      : `${listed.length} ${listed.length === 1 ? "program" : "programs"}`;

  return (
    <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="min-w-0 lg:col-start-2">{hero && current ? <CurrentProgram hero={hero} goal={rows.find((r) => r.program.id === current.programId)?.program.goal ?? null} /> : null}</div>
      <div className="mt-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0">
        <ProgramFilters current={values} count={listed.length} countLine={countLine} />
      </div>
      <div className="min-w-0 lg:col-start-2">
        <p className={`hidden text-meta text-ink-2 tnum lg:block ${hero && current ? "mt-6" : ""}`} aria-live="polite">
          {countLine}
        </p>
        {listed.length === 0 ? (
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
          <RowList as="ul" aria-label="All programs" className="mt-3.5">
            {listed.map(({ program }) => (
              <ProgramRow key={program.id} program={program} isCurrent={current?.programId === program.id} />
            ))}
          </RowList>
        )}
      </div>
    </div>
  );
}

/**
 * The current program as the first thing on the screen: the goal tile and name, the week and
 * workouts done, the sessions grid with its key, what is up next and OPEN PROGRAM. This is the
 * page's one emitter.
 */
function CurrentProgram({ hero, goal }: { hero: ProgramHero; goal: string | null }) {
  // Every workout still to do this week is outlined, not only the next one.
  const perWeek = hero.totalWeeks ? Math.round(hero.cells.length / hero.totalWeeks) : 0;
  const cells: SessionCell[] = hero.cells.map((c, i) => (c === "done" ? "done" : Math.floor(i / perWeek) + 1 === hero.currentWeek ? "now" : "later"));
  const next = hero.nextUp ? `Up next, ${hero.nextUp.relativeDay}: ${nextUpWords(hero.nextUp.dayName)}` : "Every workout is done. Nice work.";
  return (
    <Card as="section" tone="hot" aria-labelledby="current-program-label" className="mt-[22px] lg:mt-0">
      <Emitter>
        <PlasmaBlob style={{ left: 60, top: 140, width: 260, height: 180 }} />
        <Link href={`/programs/${hero.slug}`} className="group relative block p-5 text-ink">
          <p id="current-program-label" className="text-label tracking-[0.1em] text-signal-strong">
            Current program
          </p>
          <span className="mt-3 flex items-start gap-3">
            {goal ? <GoalTile goal={goal} className="mt-0.5" /> : null}
            <span className="block min-w-0 break-words text-display text-[52px]">{hero.name}</span>
          </span>
          <span className="mt-3.5 block text-[13px] leading-[1.45] text-iron-200">
            {weekPhrase(hero.currentWeek, hero.totalWeeks)} {workoutsDone(hero.done, hero.total)}.
          </span>
          <SessionGrid
            className="mt-4"
            weeks={hero.totalWeeks}
            perWeek={perWeek}
            cells={cells}
            currentWeek={hero.currentWeek}
            legend
            label={`Program grid: ${hero.totalWeeks} weeks of ${perWeek} workouts, ${hero.done} done, this week in progress`}
          />
          <span className="mt-4 block text-[13px] leading-[1.45] text-iron-200">{next}</span>
          <span className={buttonClass("primary", "xl", "mt-4 flex w-full group-hover:bg-signal-strong")}>Open program</span>
        </Link>
      </Emitter>
    </Card>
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
        <Skeleton className="mt-[22px] h-[480px] lg:mt-0" />
        <Skeleton className="mt-6 h-11 lg:hidden" />
        <Skeleton className="mt-4 h-3 w-40" />
        <div className="mt-3.5 space-y-1.5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      </div>
    </div>
  );
}
