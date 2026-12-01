import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getActiveWorkoutId } from "@/server/services/workouts";
import { getToday } from "@/server/services/today";
import { formatDateLabel } from "@/domain/dates";
import { Card, Skeleton } from "@/components/ui/primitives";
import { StartWorkoutButton } from "@/features/home/start-button";
import { ButtonLink } from "@/components/ui/button";
import { relativeDay, relativeDayPhrase } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Workout" };

const pad = (n: number) => String(n).padStart(2, "0");

/** /workout: resume the live session, or choose between today's plan and an open session. */
async function Body() {
  const user = await requireUser();
  const active = await getActiveWorkoutId(user.id);
  if (active) redirect(`/workout/${active}`);
  const t = await getToday(user.id);
  const totalSets = t.day ? t.day.exercises.reduce((a, e) => a + (e.prescription?.sets ?? e.sets.length), 0) : 0;
  return (
    <>
      <header className="pb-6">
        <p className="text-label text-ink-2 tnum">
          {formatDateLabel(t.today, { weekday: "long" })} {t.today.slice(5, 7)}.{t.today.slice(8, 10)}
        </p>
        <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">Workout</h1>
      </header>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-start">
        {t.day && t.enrollment ? (
          <Card className="border-signal p-5 shadow-[var(--shadow-float)] sm:p-6">
            <p className="text-label text-signal">Planned · {relativeDay(t.day.date, t.today)}</p>
            <h2 className="mt-2.5 break-words text-display text-[52px] text-ink">
              {t.day.name.split(" — ").map((part, i) => (
                <span key={i} className="block">
                  {part}
                </span>
              ))}
            </h2>
            <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2 tnum">
              {t.enrollment.programName} · Week {pad(t.day.weekNumber)} / Day {pad(t.day.dayNumber)}
            </p>
            <dl className="mt-4 grid grid-cols-3 border-t border-line pt-3.5">
              <Figure label="Time" value={String(t.day.estimatedMinutes)} unit="min" />
              <Figure label="Exercises" value={pad(t.day.exercises.length)} />
              <Figure label="Sets" value={String(totalSets)} />
            </dl>
            {t.kind === "done_today" ? (
              <p className="mt-4 text-sm leading-relaxed text-ink-2">Today&apos;s session is done{t.nextUp ? `. Next: ${t.nextUp.name}, ${relativeDayPhrase(t.nextUp.date, t.today)}.` : "."}</p>
            ) : (
              <StartWorkoutButton kind="program" enrollmentId={t.enrollment.id} weekNumber={t.day.weekNumber} dayNumber={t.day.dayNumber} size="xl" className="mt-4 w-full" label="Start planned session" />
            )}
          </Card>
        ) : (
          <Card className="p-5 sm:p-6">
            <p className="text-label text-ink-2">Planned session</p>
            <h2 className="mt-2.5 text-display text-[36px] text-ink">No program yet</h2>
            <p className="mt-2.5 text-[13px] leading-[1.45] text-ink-2">You are not following a program yet.</p>
            <ButtonLink href="/programs" variant="primary" size="xl" className="mt-4 w-full">
              Choose a program
            </ButtonLink>
          </Card>
        )}
        <Card className="bg-transparent p-5 shadow-none sm:p-6">
          <p className="text-label text-ink-2">Open session</p>
          <h2 className="mt-2.5 text-display text-[36px] text-ink">
            <span className="block">Build it</span>
            <span className="block">as you go</span>
          </h2>
          <p className="mt-2.5 text-[13px] leading-[1.45] text-ink-2">An empty workout. Add exercises as you go; loads are still suggested from your history. Doesn&apos;t count toward the program.</p>
          <StartWorkoutButton kind="empty" name="Open session" label="Start open session" variant="secondary" size="lg" className="mt-4 w-full border-chalk" />
        </Card>
      </div>
      <p className="mt-6 text-[12px] leading-relaxed text-ink-3">Missed a day? The make-up session shows on the home screen.</p>
    </>
  );
}

function Figure({ label, value, unit, className }: { label: string; value: string; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1">
        <span className="font-condensed text-[24px] font-black leading-none text-ink tnum">{value}</span>
        {unit ? <span className="text-[11px] font-bold uppercase text-ink-2">{unit}</span> : null}
      </dd>
    </div>
  );
}

export default function WorkoutIndex() {
  return (
    <Suspense
      fallback={
        <div aria-busy="true" aria-label="Loading">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="mt-3 h-14 w-56" />
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            <Skeleton className="h-72" />
            <Skeleton className="h-56" />
          </div>
        </div>
      }
    >
      <Body />
    </Suspense>
  );
}
