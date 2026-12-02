import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { recordsOverview, type BestRecord, type ExerciseRecords } from "@/server/services/analytics";
import { dateInTz, formatDateLabel } from "@/domain/dates";
import type { RecordKind } from "@/domain/records";
import type { UnitSystem } from "@/domain/units";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { recordHeadline, recordPrevious, recordSource } from "@/features/progress/record-format";

export const metadata: Metadata = { title: "Records" };

export default function RecordsPage() {
  return (
    <>
      <Link href="/progress" className="-ml-2 -mt-2 inline-flex h-11 items-center gap-1.5 rounded-soft px-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
        <ArrowLeft className="size-4" aria-hidden /> Progress
      </Link>
      <PageHeader eyebrow="Bests by exercise" title="Records" className="mt-2 border-b border-line" />
      <Suspense fallback={<RecordsSkeleton />}>
        <Records />
      </Suspense>
    </>
  );
}

/** "2026-12-01" → "12.01". */
const stamp = (iso: string) => iso.slice(5).replace("-", ".");

const KINDS = [
  { name: "E1RM", desc: "Best estimated one-rep max" },
  { name: "Weight", desc: "Heaviest load lifted" },
  { name: "Reps", desc: "Most reps, for bodyweight moves" },
];

async function Records() {
  const user = await requireUser();
  const [settings, data] = await Promise.all([getSettings(user.id), recordsOverview(user.id, { timelineLimit: 40 })]);
  const units = settings.units;
  const tz = settings.timezone;
  const fmtDate = (ms: number, year = false) => formatDateLabel(dateInTz(ms, tz), { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

  if (!data.perExercise.length) {
    return (
      <div className="py-10 sm:py-14">
        <div aria-hidden className="max-w-sm border border-t-[3px] border-line bg-surface p-4 opacity-60">
          <span className="block h-2.5 w-14 bg-surface-3" />
          <span className="mt-3 block h-10 w-[70%] bg-surface-2" />
        </div>
        <h2 className="text-display mt-7 text-[44px] text-ink">
          No PRs yet.
          <br />
          They&apos;re coming.
        </h2>
        <p className="mt-3.5 max-w-[30ch] text-sm leading-relaxed text-ink-2">Your first session sets the baseline. Beat it, by weight, reps or estimated max, and the record appears here.</p>
        <dl className="mt-6 grid max-w-md grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <div key={k.name} className="border border-line p-3">
              <dt className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-signal-soft">{k.name}</dt>
              <dd className="mt-1.5 text-[12px] leading-[1.4] text-ink-2">{k.desc}</dd>
            </div>
          ))}
        </dl>
        <ButtonLink href="/workout" variant="primary" size="xl" className="mt-6 w-full sm:w-auto">
          Start a workout
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="animate-[var(--animate-rise)] pt-6">
      <StatGrid cols={3}>
        <StatCell>
          <dt className="text-label whitespace-nowrap text-ink-2">Records</dt>
          <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-ink tnum">{data.totalPrs}</dd>
        </StatCell>
        <StatCell>
          <dt className="text-label whitespace-nowrap text-ink-2">Last 90 d</dt>
          <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-signal tnum">{data.prs90d}</dd>
        </StatCell>
        <StatCell>
          <dt className="text-label whitespace-nowrap text-ink-2">Lifts</dt>
          <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-ink tnum">{data.perExercise.length}</dd>
        </StatCell>
      </StatGrid>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="bests-title">
          <h2 id="bests-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
            Current bests
          </h2>
          <ul className="mt-3 border-t border-line">
            {data.perExercise.map((r) => (
              <ExerciseBests key={r.exercise.id} r={r} units={units} fmtDate={fmtDate} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="timeline-title">
          <h2 id="timeline-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
            Recent
          </h2>
          {data.timeline.length ? (
            <ol className="mt-3 border-t border-line">
              {data.timeline.map((t) => {
                const d = dateInTz(t.achievedAt, tz);
                const inner = (
                  <>
                    <time dateTime={d} className="pl-3 font-semicondensed text-[18px] font-black text-ink-2 tnum">
                      <span aria-hidden>{stamp(d)}</span>
                      <span className="sr-only">{fmtDate(t.achievedAt, true)}</span>
                    </time>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-extrabold text-ink">{t.exercise.name}</span>
                      <span className="mt-0.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-signal-soft">{t.label}</span>
                    </span>
                    <span className="pr-0.5 text-right">
                      <span className="block font-condensed text-[24px] font-black leading-none text-ink tnum">{recordHeadline(t, units)}</span>
                      {recordPrevious(t, units) ? <span className="mt-1 block text-[11px] text-ink-3 tnum">was {recordPrevious(t, units)}</span> : null}
                    </span>
                  </>
                );
                const rowClass = "grid min-h-[68px] grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3";
                return (
                  <li key={t.id} className="border-b border-line">
                    {t.workoutId ? (
                      <Link href={`/history/${t.workoutId}`} className={`${rowClass} transition-colors hover:bg-surface`}>
                        {inner}
                      </Link>
                    ) : (
                      <div className={rowClass}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="mt-3 border-t border-line py-6">
              <p className="text-display text-[32px] text-ink">No improvements yet</p>
              <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">Your first sessions set the baseline. Beat one of them and it shows up here.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ExerciseBests({ r, units, fmtDate }: { r: ExerciseRecords; units: UnitSystem; fmtDate: (ms: number, year?: boolean) => string }) {
  const loaded = r.exercise.trackingType === "weight_reps" || r.exercise.trackingType === "bodyweight_reps";
  const cells: { label: string; kind: RecordKind; best: BestRecord | null }[] = [
    ...(loaded
      ? [
          { label: "Est. 1RM", kind: "est_1rm" as const, best: r.est1rm },
          { label: "Heaviest", kind: "max_weight" as const, best: r.maxWeight },
          { label: "Best set", kind: "best_set_volume" as const, best: r.bestSet },
        ]
      : []),
    ...(r.maxReps || !loaded ? [{ label: "Most reps", kind: "max_reps" as const, best: r.maxReps }] : []),
  ].filter((c) => c.best);
  return (
    <li className="border-b border-line py-5">
      {r.exercise.deleted ? (
        <p className="font-condensed text-[26px] font-black uppercase leading-[0.9] text-ink">
          {r.exercise.name} <span className="text-[12px] font-bold normal-case tracking-normal text-ink-3 [font-stretch:100%]">(deleted exercise)</span>
        </p>
      ) : (
        <Link href={`/exercises/${r.exercise.slug}`} className="-my-3 inline-block py-3 font-condensed text-[26px] font-black uppercase leading-[0.9] text-ink hover:text-signal-soft">
          {r.exercise.name}
        </Link>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {cells.map((c) => {
          const b = c.best!;
          const source = recordSource({ kind: c.kind, weightKg: b.weightKg, reps: b.reps }, units);
          return (
            <div key={c.kind} className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-2">{c.label}</dt>
              <dd className="mt-1.5 font-condensed text-[24px] font-black leading-none text-ink tnum">{recordHeadline({ kind: c.kind, value: b.value, weightKg: b.weightKg, reps: b.reps }, units)}</dd>
              <dd className="mt-1 truncate text-[11px] text-ink-3 tnum">
                {source ? `${source} · ` : ""}
                {b.workoutId ? (
                  <Link href={`/history/${b.workoutId}`} className="hover:text-ink">
                    {fmtDate(b.achievedAt, true)}
                  </Link>
                ) : (
                  fmtDate(b.achievedAt, true)
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </li>
  );
}

function RecordsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading records" className="pt-6">
      <Skeleton className="h-20" />
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <Skeleton className="h-3 w-28" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </div>
        <div>
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-4 h-96" />
        </div>
      </div>
    </div>
  );
}
