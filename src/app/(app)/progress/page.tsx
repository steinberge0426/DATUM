import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowUpRight, Trophy } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { progressOverview, strengthSeries, trainedLifts } from "@/server/services/analytics";
import { weightSeries } from "@/server/services/body";
import { addDays, dateInTz, formatDateLabel } from "@/domain/dates";
import { changeOver, dateToMs, trailingAverage } from "@/domain/trends";
import { formatNumber, formatVolume, formatWeightValue, fromKg, weightUnit, formatBodyweightValue } from "@/domain/units";
import { BarList } from "@/components/charts/charts";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, ProgressBar, Section, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { CountColumns, VolumeColumns, WeightTrendChart } from "@/features/progress/charts";
import { NavSelect } from "@/features/history/nav-select";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Progress" };

export default function ProgressPage(props: PageProps<"/progress">) {
  return (
    <>
      <PageHeader
        eyebrow="Performance report — last 12 weeks"
        title="Progress"
        className="border-b border-line"
        action={
          <ButtonLink href="/progress/records" variant="secondary" icon={<Trophy className="size-4" />}>
            Records
          </ButtonLink>
        }
      />
      <Suspense fallback={<ProgressSkeleton />}>
        <Progress searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const unitClass = "ml-1.5 text-[12px] font-bold uppercase text-ink-2";
const unitStyle = { fontStretch: "100%" } as const;

async function Progress({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [overview, lifts] = await Promise.all([progressOverview(user.id), trainedLifts(user.id)]);
  const { settings, today } = overview;
  const units = settings.units;
  const unit = weightUnit(units);
  const tz = settings.timezone;

  const requested = typeof sp.exercise === "string" ? sp.exercise : null;
  const lift = lifts.find((l) => l.slug === requested) ?? lifts[0] ?? null;
  const [strength, body] = await Promise.all([
    lift ? strengthSeries(user.id, lift.id, settings) : Promise.resolve(null),
    weightSeries(user.id, addDays(today, -89)),
  ]);

  if (overview.totalWorkouts === 0 && !body.length) {
    return (
      <div className="py-10 sm:py-14">
        <div aria-hidden className="flex h-24 items-end gap-2.5 border-b border-line opacity-35">
          {[55, 70, 62, 30, 78, 44].map((h, i) => (
            <span key={i} className={cn("w-6", i === 5 ? "bg-signal/60" : "bg-surface-3")} style={{ height: `${h}%` }} />
          ))}
        </div>
        <h2 className="text-display mt-7 text-[44px] text-ink">
          Nothing
          <br />
          to chart yet
        </h2>
        <p className="mt-3.5 max-w-[30ch] text-sm leading-relaxed text-ink-2">Finish a workout and your strength, volume and consistency show up here. Log a weigh-in to track bodyweight.</p>
        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
          <ButtonLink href="/workout" variant="primary" size="xl" className="w-full sm:w-auto">
            Start a workout
          </ButtonLink>
          <Link href="/body" className="inline-flex h-11 items-center gap-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
            Log bodyweight <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    );
  }

  const ms = overview.muscleSets;
  const weekVol = overview.weeklyVolume;
  const thisWeekVol = weekVol[weekVol.length - 1].value;
  const lastWeekVol = weekVol[weekVol.length - 2].value;
  const c = overview.consistency;
  const bodyPoints = body.map((b) => ({ date: b.date, value: b.weightKg }));
  const bodyAvg = trailingAverage(bodyPoints, 7);
  const bodyChange = changeOver(bodyPoints, today, 30);
  const latestBody = body[body.length - 1] ?? null;
  const barMax = Math.max(0, ...ms.thisWeek.map((d) => d.value), ...ms.lastWeek.map((d) => d.value));
  const sectionClass = "mt-0 border-b border-line py-7";

  return (
    <div className="animate-[var(--animate-rise)]">
      {/* Strength */}
      <Section
        title="01 — Strength"
        className={sectionClass}
        action={
          lift && strength ? (
            <NavSelect
              label="Lift"
              hideLabel
              className="w-full max-w-xs sm:w-72"
              value={lift.slug}
              options={lifts.map((l) => ({ value: l.slug, label: l.name, href: `/progress?exercise=${encodeURIComponent(l.slug)}` }))}
            />
          ) : null
        }
      >
        {lift && strength ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-10">
            <div>
              <p className="text-label mt-2 text-ink-2">Est. 1RM</p>
              <p className="mt-1.5 font-tight text-[80px] font-black leading-[0.82] text-ink tnum sm:text-[96px]">
                {strength.currentE1rmKg != null ? formatWeightValue(strength.currentE1rmKg, units) : "—"}
                <span className="ml-2 text-[18px] font-bold uppercase text-ink-2" style={unitStyle}>
                  {unit}
                </span>
              </p>
              <p className={cn("mt-2.5 text-[13px] font-bold uppercase tracking-[0.02em] tnum", strength.changeKg ? "text-signal-soft" : "text-ink-2")}>
                {strength.changeKg != null ? (
                  strength.changeKg === 0 ? (
                    "No change in 4 weeks"
                  ) : (
                    <>
                      {strength.changeKg > 0 ? "+" : "−"}
                      {formatNumber(Math.abs(fromKg(strength.changeKg, units)), 1)} {unit} in 4 weeks
                    </>
                  )
                ) : (
                  "Train it for a few more weeks to see the trend"
                )}
              </p>
              <StatGrid className="mt-6">
                <StatCell>
                  <dt className="text-label text-ink-2">Best e1RM</dt>
                  <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-ink tnum">{strength.bestE1rmKg != null ? formatWeightValue(strength.bestE1rmKg, units) : "—"}</dd>
                </StatCell>
                <StatCell>
                  <dt className="text-label text-ink-2">Last top set</dt>
                  <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] text-ink tnum">
                    {strength.currentTop?.weightKg != null ? `${formatWeightValue(strength.currentTop.weightKg, units)} × ${strength.currentTop.reps ?? "—"}` : "—"}
                  </dd>
                  {strength.currentTop ? <dd className="mt-1.5 text-[11px] font-semibold text-ink-3">{formatDateLabel(dateInTz(strength.currentTop.at, tz), { month: "short", day: "numeric" })}</dd> : null}
                </StatCell>
              </StatGrid>
              <Link href={`/exercises/${lift.slug}`} className="mt-3 inline-flex min-h-11 items-center gap-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
                Full history for {lift.name} <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            <div className="lg:pt-2">
              <WeightTrendChart
                series={[
                  { id: "e1rm", name: "Estimated 1RM", points: strength.e1rm },
                  { id: "top", name: "Top set weight", points: strength.top },
                ]}
                units={units}
                timeZone={tz}
                height={260}
                title={`${lift.name}: estimated 1RM and top set weight per session, ${unit}`}
                summary={<p className="text-label text-ink-2">Per session · {unit}</p>}
              />
            </div>
          </div>
        ) : (
          <div className="py-6">
            <p className="text-display text-[32px] text-ink">No loaded lifts yet</p>
            <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">Log a weighted exercise and its estimated 1RM trend appears here.</p>
          </div>
        )}
      </Section>

      {/* Volume */}
      <Section title="02 — Volume" className={sectionClass}>
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
          <div>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-label text-ink-2">This week</dt>
                <dd className="mt-1.5 font-condensed text-[48px] font-black leading-[0.85] text-ink tnum">
                  {formatVolume(thisWeekVol, units).split(" ")[0]}
                  <span className={unitClass} style={unitStyle}>
                    {unit}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-label text-ink-2">Last week</dt>
                <dd className="mt-1.5 font-condensed text-[48px] font-black leading-[0.85] text-ink-2 tnum">{formatVolume(lastWeekVol, units).split(" ")[0]}</dd>
              </div>
            </dl>
            <div className="mt-5">
              <VolumeColumns data={weekVol} units={units} title={`Weekly volume, last 12 weeks, ${unit}`} summary={<p className="text-label text-ink-2">Working sets · {unit} · 12 weeks</p>} emptyText="No volume logged in the last 12 weeks." />
            </div>
          </div>
          <div>
            <p className="text-label text-ink-2">Hard sets per muscle</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-3">A set counts fully for the muscles it targets and half for muscles it works indirectly. Aim for 10 or more a week.</p>
            {ms.thisWeek.length ? (
              <div className="mt-4 grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="mb-2.5 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink">
                    This week <span className="font-semibold text-ink-3 tnum">· {ms.totalThis} sets</span>
                  </p>
                  <BarList data={ms.thisWeek} title="Sets per muscle group this week" max={barMax} />
                </div>
                <div>
                  <p className="mb-2.5 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2">
                    Last week <span className="font-semibold text-ink-3 tnum">· {ms.totalLast} sets</span>
                  </p>
                  <BarList data={ms.lastWeek} title="Sets per muscle group last week" max={barMax} />
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-ink-2">No working sets this week or last week.</p>
            )}
          </div>
        </div>

        <div className="mt-8">
          <p className="text-label text-ink-2">Monthly totals</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] border-t border-line text-left text-sm">
              <thead>
                <tr className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-3">
                  <th scope="col" className="py-2 font-bold">
                    Month
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-bold">
                    Workouts
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-bold">
                    Working sets
                  </th>
                  <th scope="col" className="py-2 pl-2 text-right font-bold">
                    Volume
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...overview.monthly].reverse().map((m) => (
                  <tr key={m.key} className={cn("border-t border-line", m.workouts ? "" : "text-ink-3")}>
                    <th scope="row" className="py-2.5 text-[13px] font-bold uppercase tracking-[0.04em] text-ink-2">
                      {m.longLabel}
                    </th>
                    <td className="px-2 py-2.5 text-right font-semicondensed text-[16px] font-extrabold tnum">{m.workouts}</td>
                    <td className="px-2 py-2.5 text-right font-semicondensed text-[16px] font-extrabold tnum">{m.sets}</td>
                    <td className="py-2.5 pl-2 text-right font-semicondensed text-[16px] font-extrabold text-ink tnum">{m.volumeKg ? formatVolume(m.volumeKg, units) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* Body */}
      <Section
        title="03 — Bodyweight"
        className={sectionClass}
        action={
          <Link href="/body" className="inline-flex min-h-11 items-center gap-1 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2 hover:text-ink">
            Log <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        }
      >
        {body.length ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-10">
            <div className="flex items-end justify-between gap-3 lg:flex-col lg:items-start lg:justify-start lg:gap-5">
              <div>
                <p className="font-condensed text-[56px] font-black leading-[0.85] text-ink tnum">
                  {latestBody ? formatBodyweightValue(latestBody.weightKg, units) : "—"}
                  <span className={unitClass} style={unitStyle}>
                    {unit}
                  </span>
                </p>
                {latestBody ? <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{formatDateLabel(latestBody.date, { month: "short", day: "numeric" })}</p> : null}
              </div>
              <p className={cn("text-right text-[13px] font-bold uppercase tracking-[0.02em] tnum lg:text-left", bodyChange ? "text-signal-soft" : "text-ink-2")}>
                {bodyChange == null ? "Needs two weigh-ins" : `${bodyChange > 0 ? "+" : bodyChange < 0 ? "−" : ""}${formatNumber(Math.abs(fromKg(bodyChange, units)), 1)} ${unit} / 30 days`}
              </p>
            </div>
            <WeightTrendChart
              series={[
                { id: "weight", name: "Weigh-in", points: bodyPoints.map((p) => ({ x: dateToMs(p.date), y: p.value })) },
                ...(bodyPoints.length > 2 ? [{ id: "avg", name: "7-day average", points: bodyAvg.map((p) => ({ x: dateToMs(p.date), y: p.value })) }] : []),
              ]}
              units={units}
              timeZone="UTC"
              title={`Bodyweight, last 90 days, ${unit}`}
              summary={<p className="text-label text-ink-2">Last 90 days · {unit}</p>}
            />
          </div>
        ) : (
          <div className="flex flex-col items-start gap-4 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-display text-[32px] text-ink">No weigh-ins yet</p>
              <p className="mt-2 max-w-[32ch] text-sm leading-relaxed text-ink-2">Log your bodyweight to see the trend next to your training.</p>
            </div>
            <ButtonLink href="/body" variant="secondary" size="lg">
              Log bodyweight
            </ButtonLink>
          </div>
        )}
      </Section>

      {/* Consistency */}
      <Section title="04 — Consistency" className={cn(sectionClass, "border-b-0")}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10">
          <div>
            <dl className="grid grid-cols-3 gap-3">
              <div className="flex flex-col-reverse gap-1.5">
                <dt className="text-label text-ink-2">Week streak</dt>
                <dd className="font-condensed text-[48px] font-black leading-[0.85] text-ink tnum">{String(c.streakWeeks).padStart(2, "0")}</dd>
              </div>
              <div className="flex flex-col-reverse gap-1.5">
                <dt className="text-label text-ink-2">This week</dt>
                <dd className="font-condensed text-[48px] font-black leading-[0.85] text-ink tnum">{String(c.thisWeek).padStart(2, "0")}</dd>
              </div>
              <div className="flex flex-col-reverse gap-1.5">
                <dt className="text-label text-ink-2">Weeks trained</dt>
                <dd className="font-condensed text-[48px] font-black leading-[0.85] text-ink tnum">
                  {Math.round((c.trainedWeeks / Math.max(c.weeks, 1)) * 100)}
                  <span className="text-[16px]">%</span>
                </dd>
              </div>
            </dl>
            <div className="mt-6">
              <CountColumns
                data={overview.weeklyCount}
                title="Workouts per week, last 12 weeks"
                summary={
                  <p className="text-label text-ink-2">
                    Sessions a week · {c.trainedWeeks} of {c.weeks} weeks · {formatNumber(c.avgPerWeek, 1)} avg
                  </p>
                }
                emptyText="No workouts in the last 12 weeks."
              />
            </div>
          </div>
          <div>
            <p className="text-label text-ink-2">Program</p>
            {overview.program ? (
              <div className="mt-3">
                <div className="flex items-end justify-between gap-3">
                  <Link href={`/programs/${overview.program.slug}`} className="-my-2.5 min-w-0 truncate py-2.5 font-condensed text-[30px] font-black uppercase leading-[0.9] text-ink hover:text-signal-soft">
                    {overview.program.name}
                  </Link>
                  <span className="font-condensed text-[30px] font-black leading-[0.9] text-ink tnum">{overview.program.percent}%</span>
                </div>
                <ProgressBar className="mt-3" value={overview.program.completed} max={overview.program.total} label={`${overview.program.name} completion`} />
                <p className="mt-2 text-label text-ink-2 tnum">
                  {overview.program.completed} of {overview.program.total} sessions · week {overview.program.currentWeek} of {overview.program.durationWeeks}
                  {overview.program.missed ? ` · ${overview.program.missed} missed` : ""}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-ink-2">
                Not following a program.{" "}
                <Link href="/programs" className="font-extrabold text-ink hover:text-signal-soft">
                  Browse programs
                </Link>{" "}
                to track completion here.
              </p>
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}

function ProgressSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading progress" className="divide-y divide-line">
      <div className="py-7">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="mt-6 h-20 w-48" />
        <Skeleton className="mt-6 h-56" />
      </div>
      <div className="py-7">
        <Skeleton className="h-3 w-24" />
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
      <div className="py-7">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-5 h-48" />
      </div>
    </div>
  );
}
