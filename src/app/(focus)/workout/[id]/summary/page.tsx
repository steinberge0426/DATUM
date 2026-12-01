import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getCompletionSummary, WorkoutError } from "@/server/services/workouts";
import { formatMinutes, formatVolume, formatWeight, formatWeightValue, weightUnit, fromKg } from "@/domain/units";
import { relativeDay } from "@/lib/format";
import { todayInTz } from "@/domain/dates";
import { getSettings } from "@/server/services/settings";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton, Stat, StatCell, StatGrid } from "@/components/ui/primitives";
import { ShareButton } from "@/features/workout/share-button";
import { Logo } from "@/components/shell/logo";
import { nowDate } from "@/server/clock";

export const metadata: Metadata = { title: "Workout complete" };

const pad2 = (n: number) => String(n).padStart(2, "0");

async function Summary({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  let s;
  try {
    s = await getCompletionSummary(user.id, id);
  } catch (e) {
    if (e instanceof WorkoutError) notFound();
    throw e;
  }
  const settings = await getSettings(user.id);
  const today = todayInTz(settings.timezone, await nowDate());
  const unit = weightUnit(s.units);
  const volume = Math.round(fromKg(s.volumeKg, s.units));
  const shareText = [
    s.name.toUpperCase(),
    s.muscleGroups.join(" / "),
    `${Math.round(s.durationSec / 60)} min`,
    `${s.sets} sets`,
    `${volume.toLocaleString("en-US")} ${unit}`,
    s.records.length ? `${s.records.length} PR${s.records.length === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const completedOn = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "2-digit", day: "2-digit" }).format(s.completedAt).replace(",", "").replace("/", ".");

  /** "285 × 8" / "12 reps" — the figure that made the record. */
  const recordLine = (r: (typeof s.records)[number]) =>
    r.kind === "max_reps" ? `${r.reps} reps` : r.weightKg ? `${formatWeight(r.weightKg, s.units).replace(` ${unit}`, "")} × ${r.reps}` : `${r.reps}`;
  /** "was 354 lb · +7" */
  const recordWas = (r: (typeof s.records)[number]) => {
    if (r.previousValue == null) return null;
    const diff = r.value - r.previousValue;
    return r.kind === "max_reps" ? `was ${r.previousValue} · +${diff}` : `was ${formatWeight(r.previousValue, s.units)} · +${formatWeightValue(diff, s.units)}`;
  };
  const [headline, ...moreRecords] = s.records;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-[max(env(safe-area-inset-top),3.5rem)]">
      <div className="animate-[var(--animate-rise)]">
        <p className="text-[13px] font-extrabold uppercase tracking-[0.14em] text-signal">Training complete</p>
        <h1 className="text-display mt-3.5 text-[64px] [overflow-wrap:anywhere] sm:text-[80px]">{s.name}</h1>
        <p className="mt-4 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2">
          {s.muscleGroups.length ? `${s.muscleGroups.join(" / ")} — ` : ""}
          {completedOn}
        </p>
      </div>

      <StatGrid cols={4} className="mt-7">
        <StatCell className="py-4.5">
          <Stat size="lg" label="Duration" value={String(Math.round(s.durationSec / 60))} unit="MIN" />
        </StatCell>
        <StatCell className="py-4.5">
          <Stat size="lg" label="Sets" value={String(s.sets)} />
        </StatCell>
        <StatCell className="py-4.5">
          <Stat size="lg" label="Volume" value={volume.toLocaleString("en-US")} unit={unit.toUpperCase()} />
        </StatCell>
        <StatCell className="py-4.5">
          <Stat size="lg" label="Records" value={pad2(s.records.length)} unit={s.records.length ? "PR" : undefined} tone={s.records.length > 0 ? "accent" : "ink"} />
        </StatCell>
      </StatGrid>

      {headline ? (
        <section className="mt-8" aria-labelledby="pr-heading">
          <div className="relative rounded-xs border border-line bg-surface px-5 pb-6 pt-5 shadow-[var(--shadow-raise)]">
            <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-signal" />
            <h2 id="pr-heading" className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-signal">
              New PR
            </h2>
            <Link href={`/exercises/${headline.exerciseSlug}`} className="mt-3 block text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink hover:text-signal-soft">
              {headline.exerciseName}
            </Link>
            <p className="text-display mt-1.5 text-[64px] tnum sm:text-[84px]">{recordLine(headline)}</p>
            <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-3.5">
              <div>
                <p className="text-label text-ink-2">{headline.kind === "est_1rm" ? "Est. 1RM" : headline.label}</p>
                {headline.kind === "est_1rm" ? <p className="mt-1.5 font-condensed text-[40px] font-black leading-[0.9] tnum">{formatWeight(headline.value, s.units)}</p> : null}
              </div>
              {recordWas(headline) ? <p className="text-[13px] font-semibold text-ink-2">{recordWas(headline)}</p> : null}
            </div>
          </div>
          {moreRecords.map((r) => (
            <div key={r.exerciseId + r.kind} className="mt-2 flex items-center justify-between gap-4 rounded-xs border border-line px-5 py-3.5">
              <span className="min-w-0">
                <Link href={`/exercises/${r.exerciseSlug}`} className="block truncate text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink hover:text-signal-soft">
                  {r.exerciseName}
                </Link>
                <span className="mt-1 block text-[12px] text-ink-2">
                  {r.label}
                  {r.kind === "est_1rm" ? ` ${formatWeight(r.value, s.units)}` : ""}
                  {recordWas(r) ? ` · ${recordWas(r)}` : ""}
                </span>
              </span>
              <span className="shrink-0 font-semicondensed text-[22px] font-black leading-none tnum">
                {recordLine(r)} <span className="text-label text-signal">PR</span>
              </span>
            </div>
          ))}
        </section>
      ) : null}

      {s.program ? (
        <section className="mt-8 border-t border-line pt-4.5">
          <p className="text-label text-ink-2">{s.program.name}</p>
          <p className="mt-2 text-[15px] font-extrabold">
            {s.program.programCompleted
              ? "Program complete. Every session is done."
              : s.program.weekCompleted
                ? `Week ${s.program.weekNumber} complete.`
                : `Week ${s.program.weekNumber}, day ${s.program.dayNumber} done.`}
          </p>
          {s.next ? (
            <div className="mt-5 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-label text-ink-2">Next session</p>
                <p className="text-display mt-2 text-[40px] [overflow-wrap:anywhere]">{s.next.name}</p>
              </div>
              <p className="shrink-0 text-right text-[13px] font-bold uppercase tracking-[0.06em]">
                {relativeDay(s.next.date, today)}
                <span className="mt-1 block font-semibold text-ink-2 tnum">
                  Week {pad2(s.next.weekNumber)} / Day {pad2(s.next.dayNumber)}
                </span>
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-label mb-3 text-ink-2">Share card</h2>
        <div className="mx-auto aspect-[4/5] max-w-sm rounded-xs border border-line bg-surface-2 p-7 shadow-[var(--shadow-raise)]">
          <div className="flex h-full flex-col justify-between">
            <Logo />
            <div>
              <p className="text-display text-[48px] [overflow-wrap:anywhere]">{s.name}</p>
              <dl className="mt-6 grid grid-cols-2 gap-y-4">
                <ShareStat label="Time" value={formatMinutes(s.durationSec)} />
                <ShareStat label="Sets" value={String(s.sets)} />
                <ShareStat label="Volume" value={formatVolume(s.volumeKg, s.units)} />
                <ShareStat label="Records" value={String(s.records.length)} />
              </dl>
            </div>
            <p className="text-label text-ink-3">{new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(s.completedAt)}</p>
          </div>
        </div>
        <div className="mx-auto mt-3 max-w-sm">
          <ShareButton text={shareText} />
        </div>
      </section>

      <div className="mt-8 grid gap-2.5">
        <ButtonLink href="/" variant="primary" size="xl">
          Finish
        </ButtonLink>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <ButtonLink href={s.records[0] ? `/exercises/${s.records[0].exerciseSlug}` : "/progress"} variant="secondary" size="lg">
            {s.records[0] ? "See the new record" : "View progress"}
          </ButtonLink>
          <ButtonLink href={`/history/${s.workoutId}`} variant="secondary" size="lg">
            Review every set
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

function ShareStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-ink-3">{label}</dt>
      <dd className="mt-1 font-condensed text-[28px] font-black leading-none tnum">{value}</dd>
    </div>
  );
}

export default function SummaryPage({ params }: PageProps<"/workout/[id]/summary">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-5 pt-14" aria-busy="true">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="mt-4 h-16 w-3/4" />
          <Skeleton className="mt-4 h-3 w-56" />
          <Skeleton className="mt-7 h-40 w-full" />
        </div>
      }
    >
      <Summary params={params} />
    </Suspense>
  );
}
