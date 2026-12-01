import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { programPage } from "@/server/services/program-library";
import { formatDateLabel, weekdayName } from "@/domain/dates";
import { weekdayOrder } from "@/domain/schedule";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { Card, CardHeader, PhotoPanel, Skeleton } from "@/components/ui/primitives";
import { EnrollPanel } from "@/features/programs/enroll-panel";
import { LeaveProgramButton } from "@/features/programs/leave-program";
import { WeekDetail, WeekDetailSkeleton, WeekList } from "@/features/programs/week-structure";
import { LOCATION_LABEL } from "@/features/programs/labels";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Program" };

const pad = (n: number) => String(n).padStart(2, "0");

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
  const { program: p, coach, weeks, settings, active, enrolledHere, progress } = data;
  const weekParam = Number(Array.isArray(sp.week) ? sp.week[0] : sp.week);
  const openWeek = weeks.some((w) => w.weekNumber === weekParam) ? weekParam : null;
  const equipment = (p.equipment ?? []).filter((e) => e !== "bodyweight");
  const deloads = weeks.filter((w) => w.isDeload).map((w) => w.weekNumber);
  const missed = progress?.weeks.reduce((a, w) => a + w.missed, 0) ?? 0;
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

  return (
    <div className="animate-[var(--animate-rise)]">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-8">
          <header className="-mx-5 border-b border-line sm:mx-0 sm:rounded-xs sm:border sm:bg-surface sm:shadow-[var(--shadow-raise)]">
            <PhotoPanel label="Loaded bar in a rack, low angle" className="h-[260px]">
              <Link href="/programs" className="absolute left-2 top-3 inline-flex h-11 items-center gap-1.5 rounded-xs px-3 text-[12px] font-extrabold uppercase tracking-[0.06em] text-ink hover:text-signal-soft">
                <ArrowLeft className="size-4" aria-hidden /> Programs
              </Link>
            </PhotoPanel>
            <div className="relative -mt-22 px-5 pb-6 sm:px-6">
              <p className="text-label text-signal">{enrolledHere ? "Current program" : "Program"}</p>
              <h1 className="mt-2.5 break-words text-display text-[60px] text-ink sm:text-[72px]">{p.name}</h1>

              <dl className="mt-5 grid grid-cols-3 border-y border-line">
                <Fact label="Length" value={String(p.durationWeeks)} unit="weeks" className="border-r border-line pr-3" />
                <Fact label="Frequency" value={String(p.daysPerWeek)} unit="/ week" className="border-r border-line px-3.5" />
                <Fact label="Level" text={LEVEL_LABEL[p.difficulty] ?? p.difficulty} className="pl-3.5" />
              </dl>

              <p className="mt-4.5 text-[13px] font-extrabold uppercase tracking-[0.08em] text-ink">
                {GOAL_LABEL[p.goal] ?? p.goal} <span className="text-ink-3">/</span> {LOCATION_LABEL[p.location] ?? p.location}
              </p>
              {p.tagline ? <p className="mt-2.5 text-[15px] font-semibold text-ink">{p.tagline}</p> : null}
              {p.description ? <p className="mt-2.5 max-w-[36ch] whitespace-pre-line text-sm leading-relaxed text-ink-2">{p.description}</p> : null}
              <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-2">
                <span className="text-ink-3">Deload</span> {deloads.length ? deloads.map((d) => `wk ${d}`).join(", ") : "none"}
                <span className="text-ink-3"> · Equipment</span> {equipment.length ? equipment.map((e) => EQUIPMENT_LABEL[e] ?? e).join(", ") : "Bodyweight only"}
              </p>
            </div>
          </header>

          {enrolledHere && progress && active ? (
            <section aria-labelledby="progress-heading">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="progress-heading" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
                  Progress
                </h2>
                <p className="flex items-baseline gap-2 tnum">
                  <span className="font-condensed text-[26px] font-black leading-none text-ink">
                    {progress.percent}
                    <span className="text-[14px]">%</span>
                  </span>
                  <span className="text-[12px] font-semibold text-ink-2">
                    {progress.completed} / {progress.total}
                  </span>
                </p>
              </div>
              <p className="sr-only">
                Week {progress.currentWeek} of {p.durationWeeks} · {progress.completed} of {progress.total} sessions done
                {missed ? ` · ${missed} missed` : ""}
              </p>
              <ol className="mt-3.5 flex gap-[3px]" aria-label="Weeks completed">
                {progress.weeks.map((w) => (
                  <li key={w.weekNumber} aria-label={`Week ${w.weekNumber}: ${w.completed} of ${w.total} done${w.missed ? `, ${w.missed} missed` : ""}`} className="flex min-w-0 flex-1 flex-col gap-[2px]">
                    {Array.from({ length: w.total }, (_, d) => (
                      <span key={d} aria-hidden className={cn("h-2.5", d < w.completed ? "bg-chalk" : d < w.completed + w.missed ? "bg-iron-400" : "bg-surface-3")} />
                    ))}
                    <span aria-hidden className={cn("mt-1 text-center text-[10px] font-bold tnum", w.isCurrent ? "text-signal" : "text-ink-3")}>
                      {pad(w.weekNumber)}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-4 border-t border-line pt-4 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-2">
                Started {formatDateLabel(active.startDate, { month: "short", day: "numeric", year: "numeric" })} · trains{" "}
                {[...active.trainingWeekdays]
                  .sort((a, b) => weekdayOrder(a, settings.weekStartsOn) - weekdayOrder(b, settings.weekStartsOn))
                  .map((d) => weekdayName(d))
                  .join(", ")}
              </p>
              <div className="mt-3">
                <LeaveProgramButton enrollmentId={active.enrollmentId} programName={p.name} />
              </div>
            </section>
          ) : null}

          <section aria-labelledby="structure-heading">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="structure-heading" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
                Week by week
              </h2>
              <span className="text-[12px] text-ink-3">Open a week to see each day</span>
            </div>
            <WeekList slug={p.slug} weeks={weeks} openWeek={openWeek} progress={progress?.weeks ?? null}>
              {openWeek ? (
                <Suspense key={openWeek} fallback={<WeekDetailSkeleton />}>
                  <WeekDetail programId={p.id} weekNumber={openWeek} effortScale={settings.effortScale} />
                </Suspense>
              ) : null}
            </WeekList>
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-10">
          {enrolledHere ? (
            <Card as="div">
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink [&::-webkit-details-marker]:hidden">
                  Restart or change training days
                  <span className="text-label text-ink-2 group-open:hidden">Show</span>
                  <span className="hidden text-label text-ink-2 group-open:inline">Hide</span>
                </summary>
                <div className="border-t border-line p-5">{enrollPanel}</div>
              </details>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Start this program" sub={`Choose the ${p.daysPerWeek} days you train. Day 1 lands on the first day you pick each week.`} />
              <div className="p-5">{enrollPanel}</div>
            </Card>
          )}

          {coach ? (
            <Card>
              <CardHeader title="Coach" />
              <div className="flex items-start gap-3 p-5 pt-3">
                <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xs border border-line bg-surface-3 font-condensed text-[20px] font-black uppercase text-ink">
                  {coach.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">{coach.name}</p>
                  {coach.bio ? <p className="mt-1 text-sm leading-relaxed text-ink-2">{coach.bio}</p> : null}
                </div>
              </div>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/** A cell of the hairline fact row: label on top, a condensed figure (or a short word) under it. */
function Fact({ label, value, unit, text, className }: { label: string; value?: string; unit?: string; text?: string; className?: string }) {
  return (
    <div className={cn("min-w-0 py-3", className)}>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1">
        {value ? <span className="font-condensed text-[28px] font-black leading-none text-ink tnum">{value}</span> : null}
        {unit ? <span className="text-[12px] font-bold uppercase text-ink-2">{unit}</span> : null}
        {text ? <span className="break-words font-semicondensed text-[16px] font-black uppercase leading-[1.1] tracking-[0.02em] text-ink">{text}</span> : null}
      </dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading program">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <Skeleton className="h-[560px]" />
          <Skeleton className="h-80" />
        </div>
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
