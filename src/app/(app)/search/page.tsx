import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowUpRight, SearchX, Trophy } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { searchEverything } from "@/server/services/search";
import { getSettings } from "@/server/services/settings";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import { formatVolume } from "@/domain/units";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { Chip, EmptyState, Skeleton } from "@/components/ui/primitives";
import { SearchInput, SearchInputFallback } from "@/features/search/search-input";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-3xl animate-[var(--animate-rise)]">
      <h1 className="sr-only">Search</h1>
      <header className="-mx-5 flex items-center gap-2.5 border-b border-line px-5 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        <Suspense fallback={<SearchInputFallback />}>
          <SearchInput />
        </Suspense>
        <Link href="/" className="inline-flex h-11 shrink-0 items-center rounded-soft px-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
          Cancel
        </Link>
      </header>
      <Suspense fallback={<ResultsSkeleton />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

const SUGGESTIONS = ["Bench", "Squat", "Deadlift", "Pull-up", "Strength"];

const rowClass = "grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 transition-colors hover:bg-surface";
const titleClass = "block truncate text-[15px] font-extrabold text-ink";
const metaClass = "mt-0.5 block truncate text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2 tnum";

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const [sp, user] = await Promise.all([searchParams, requireUser()]);
  const raw = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const q = (raw ?? "").trim().slice(0, 100);

  if (!q) {
    return (
      <div className="mt-6">
        <p className="text-label text-ink-2">Try a lift, a program or a workout name</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <Link
                href={`/search?q=${encodeURIComponent(s.toLowerCase())}`}
                className="inline-flex min-h-11 items-center rounded-soft border border-line px-3 text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
              >
                {s}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-prose text-[12px] leading-relaxed text-ink-3">Search looks across the exercise library, programs and your workout history.</p>
      </div>
    );
  }

  const [r, settings] = await Promise.all([searchEverything(user.id, q), getSettings(user.id)]);
  if (!r) return null;
  const total = r.exercises.total + r.programs.total + r.workouts.total;

  if (total === 0) {
    return (
      <EmptyState
        className="mt-6"
        icon={<SearchX className="size-6" aria-hidden />}
        title={`Nothing for “${q}”`}
        body="Check the spelling, or search for one word, like a lift (“squat”) or part of a workout name."
      />
    );
  }

  return (
    <div className="space-y-2">
      <p className="sr-only" role="status">
        {total} results for {q}
      </p>

      {r.exercises.total ? (
        <ResultSection
          id="exercises"
          title="Exercises"
          count={r.exercises.total}
          more={r.exercises.total > r.exercises.items.length ? { href: `/exercises?q=${encodeURIComponent(q)}`, label: `All ${r.exercises.total}` } : null}
        >
          {r.exercises.items.map((e) => (
            <li key={e.id} className="border-b border-line">
              <Link href={`/exercises/${e.slug}`} className={rowClass}>
                <span className="min-w-0">
                  <span className={titleClass}>{e.name}</span>
                  <span className={metaClass}>{[...e.primaryMuscles.slice(0, 2).map((m) => MUSCLE_LABELS[m] ?? m), EQUIPMENT_LABEL[e.equipment] ?? e.equipment].join(" · ")}</span>
                </span>
                {e.isCustom ? <Chip tone="signal">Yours</Chip> : <span />}
              </Link>
            </li>
          ))}
        </ResultSection>
      ) : null}

      {r.programs.total ? (
        <ResultSection id="programs" title="Programs" count={r.programs.total}>
          {r.programs.items.map(({ program: p }) => (
            <li key={p.id} className="border-b border-line">
              <Link href={`/programs/${p.slug}`} className={rowClass}>
                <span className="min-w-0">
                  <span className={titleClass}>{p.name}</span>
                  <span className={metaClass}>
                    {GOAL_LABEL[p.goal]} · {LEVEL_LABEL[p.difficulty]} · {p.durationWeeks} weeks · {p.daysPerWeek} days a week
                  </span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-ink-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ResultSection>
      ) : null}

      {r.workouts.total ? (
        <ResultSection
          id="workouts"
          title="Your workouts"
          count={r.workouts.total}
          countLabel={r.workouts.more ? `${r.workouts.total}+` : undefined}
          more={r.workouts.more ? { href: "/history", label: "All history" } : null}
        >
          {r.workouts.items.map((w) => {
            const when = (w.completedAt ?? w.startedAt).getTime();
            return (
              <li key={w.id} className="border-b border-line">
                <Link href={`/workout/${w.id}/summary`} className={rowClass}>
                  <span className="min-w-0">
                    <span className={titleClass}>{w.name}</span>
                    <span className={metaClass}>
                      {formatDateLabel(dateInTz(when, settings.timezone), { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                      {w.totalSets != null ? ` · ${w.totalSets} sets` : ""}
                      {w.totalVolumeKg ? ` · ${formatVolume(w.totalVolumeKg, settings.units)}` : ""}
                    </span>
                  </span>
                  {w.prCount ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-condensed text-[20px] font-black leading-none text-signal tnum">
                      <Trophy className="size-4" strokeWidth={2.2} aria-hidden /> {w.prCount}
                      <span className="sr-only"> {w.prCount === 1 ? "PR" : "PRs"}</span>
                    </span>
                  ) : (
                    <span />
                  )}
                </Link>
              </li>
            );
          })}
        </ResultSection>
      ) : null}
    </div>
  );
}

function ResultSection({
  id,
  title,
  count,
  countLabel,
  more,
  children,
}: {
  id: string;
  title: string;
  count: number;
  countLabel?: string;
  more?: { href: string; label: string } | null;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`r-${id}`}>
      <div className="flex items-baseline justify-between gap-3 pb-2 pt-5">
        <h2 id={`r-${id}`} className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          {title}
          <span className="ml-2 font-bold tracking-normal text-ink-2 tnum">{countLabel ?? count}</span>
        </h2>
        {more ? (
          <Link href={more.href} className="inline-flex h-11 items-center gap-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
            {more.label} <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
      <ol className="border-t border-line">{children}</ol>
    </section>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Searching" className="space-y-2">
      {Array.from({ length: 2 }, (_, i) => (
        <div key={i}>
          <Skeleton className="mb-2 mt-6 h-4 w-32" />
          <div className="border-t border-line">
            {Array.from({ length: 3 }, (_, j) => (
              <div key={j} className="flex min-h-[60px] flex-col justify-center gap-2 border-b border-line py-2.5">
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-3 w-32" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
