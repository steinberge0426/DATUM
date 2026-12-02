import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Dumbbell, Plus } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { searchExercises } from "@/server/services/exercises";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip, EmptyState, PageHeader, Section, Skeleton } from "@/components/ui/primitives";
import { ExerciseFilters } from "@/features/exercises/exercise-filters";

export const metadata: Metadata = { title: "Exercises" };

const MUSCLE_OPTIONS = Object.entries(MUSCLE_LABELS).map(([value, label]) => ({ value, label }));
const EQUIPMENT_OPTIONS = Object.entries(EQUIPMENT_LABEL).map(([value, label]) => ({ value, label }));

export default function ExercisesPage(props: PageProps<"/exercises">) {
  return (
    <>
      <PageHeader
        eyebrow="Library"
        title="Exercises"
        className="pb-5"
        action={
          <ButtonLink href="/exercises/new" variant="secondary" icon={<Plus className="size-4" />}>
            New<span className="sr-only"> exercise</span>
          </ButtonLink>
        }
      />
      <Suspense fallback={<LibrarySkeleton />}>
        <Library searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function one(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

async function Library({ searchParams }: { searchParams: PageProps<"/exercises">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 80);
  const muscle = Object.hasOwn(MUSCLE_LABELS, one(sp.muscle)) ? one(sp.muscle) : "";
  const equipment = Object.hasOwn(EQUIPMENT_LABEL, one(sp.equipment)) ? one(sp.equipment) : "";
  const source = one(sp.source) === "mine" ? "mine" : "";
  const results = await searchExercises(user.id, { q, muscle: muscle || undefined, equipment: equipment || undefined, mine: source === "mine" }, 500);
  const filtered = !!(q || muscle || equipment || source);

  return (
    <div>
      <ExerciseFilters initial={{ q, muscle, equipment, source }} muscles={MUSCLE_OPTIONS} equipment={EQUIPMENT_OPTIONS} />
      <p className="mb-2.5 mt-5 text-[12px] font-bold uppercase tracking-[0.08em] text-ink-2 tnum" aria-live="polite">
        {results.length} {filtered ? "result" : "exercise"}
        {results.length === 1 ? "" : "s"}
        {q ? (
          <>
            {" "}
            for <span className="text-ink">“{q}”</span>
          </>
        ) : null}
      </p>
      {results.length ? (
        <ol className="border-t border-line lg:grid lg:grid-cols-2 lg:gap-x-10">
          {results.map((e) => (
            <li key={e.id} className="border-b border-line">
              <Link
                href={`/exercises/${e.slug}`}
                className="grid min-h-[84px] grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3.5 py-3 transition-colors hover:bg-surface"
              >
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-soft border border-line bg-surface-2 text-ink-2">
                  {e.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.thumbnailUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                  ) : (
                    <Dumbbell className="size-[26px]" strokeWidth={1.6} aria-hidden />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-extrabold leading-[1.15] text-ink">{e.name}</span>
                  <span className="mt-1 block truncate text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2">
                    {e.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(", ")}
                    <span aria-hidden> · </span>
                    <span className="sr-only">, </span>
                    {EQUIPMENT_LABEL[e.equipment] ?? e.equipment}
                  </span>
                </span>
                <span className="text-right">{e.isCustom ? <Chip tone="signal">Yours</Chip> : null}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : filtered ? (
        <EmptyState
          title={source === "mine" && !q && !muscle && !equipment ? "No custom exercises yet" : "No exercises match"}
          body={
            source === "mine" && !q && !muscle && !equipment
              ? "Create one for a machine or variation your gym has that the library does not."
              : "Try a shorter search or clear the filters. If the movement is missing, add it as a custom exercise."
          }
          action={
            <ButtonLink href={q ? `/exercises/new?name=${encodeURIComponent(q)}` : "/exercises/new"} variant="secondary" icon={<Plus className="size-4" />}>
              {q ? `Create “${q}”` : "New exercise"}
            </ButtonLink>
          }
        />
      ) : (
        <EmptyState title="The library is empty" body="Add your first exercise to start building workouts around it." action={<ButtonLink href="/exercises/new" variant="primary">New exercise</ButtonLink>} />
      )}

      {!filtered && results.length ? (
        <Section title="Browse by muscle" className="mt-7">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {MUSCLE_OPTIONS.map((m) => (
              <li key={m.value}>
                <Link
                  href={`/exercises?muscle=${encodeURIComponent(m.value)}`}
                  className="flex h-14 items-center rounded-soft border border-line bg-surface px-3.5 text-[14px] font-extrabold uppercase tracking-[0.04em] text-ink transition-colors hover:border-line-strong"
                >
                  {m.label}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading exercises">
      <Skeleton className="h-14" />
      <div className="mt-3 flex gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-24" />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:max-w-md">
        <Skeleton className="h-[66px]" />
        <Skeleton className="h-[66px]" />
      </div>
      <Skeleton className="mb-2.5 mt-6 h-4 w-32" />
      <div className="border-t border-line lg:grid lg:grid-cols-2 lg:gap-x-10">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex min-h-[84px] items-center gap-3.5 border-b border-line py-3">
            <Skeleton className="size-14" />
            <div className="flex-1">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-2 h-3 w-28" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
