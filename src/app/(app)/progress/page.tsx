import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { progressOverview, strengthSeries, trainedLifts } from "@/server/services/analytics";
import { weightSeries } from "@/server/services/body";
import { addDays, dateInTz, formatDateLabel, parseISODate } from "@/domain/dates";
import { changeOver } from "@/domain/trends";
import { formatEstimateValue, formatNumber, fromKg, weightUnit, formatBodyweightValue, type UnitSystem } from "@/domain/units";
import { TABLE_DATE, TABLE_FIGURE, type ChartTable } from "@/components/charts/charts";
import { ButtonLink } from "@/components/ui/button";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { PlasmaBlob } from "@/components/ui/plasma";
import { SectionHeading, Skeleton, StatCell, StatRow } from "@/components/ui/primitives";
import { Pill, PillRow } from "@/components/ui/rows";
import { VolumeColumns, WeightTrendChart } from "@/features/progress/charts";
import { NavSelect } from "@/features/history/nav-select";
import { setLineWords, workoutsDone } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Progress" };

export default function ProgressPage(props: PageProps<"/progress">) {
  return (
    <Suspense fallback={<ProgressSkeleton />}>
      <Progress searchParams={props.searchParams} />
    </Suspense>
  );
}

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const longDay = (d: string) => formatDateLabel(d, { month: "long", day: "numeric" });
const shortDay = (d: string) => formatDateLabel(d, { month: "short", day: "numeric" });
/** The small unit after a figure: "LB" in the quiet grey at the text's own width. */
const unitClass = "text-[12px] font-semibold text-ink-2 font-expanded";

/** Signed change in the display unit: "+0.7 lb" / "−2.2 lb" / "No change". */
function deltaWords(kg: number, units: UnitSystem): string {
  if (kg === 0) return "No change";
  return `${kg > 0 ? "+" : "−"}${formatNumber(Math.abs(fromKg(kg, units)), 1)} ${weightUnit(units)}`;
}

async function Progress({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [overview, lifts] = await Promise.all([progressOverview(user.id), trainedLifts(user.id)]);
  const { settings, today } = overview;
  const units = settings.units;
  const unit = weightUnit(units);
  const UNIT = unit.toUpperCase();
  const tz = settings.timezone;

  const requested = typeof sp.exercise === "string" ? sp.exercise : null;
  const lift = lifts.find((l) => l.slug === requested) ?? lifts[0] ?? null;
  const [strength, body] = await Promise.all([lift ? strengthSeries(user.id, lift.id, settings) : Promise.resolve(null), weightSeries(user.id, addDays(today, -89))]);

  const windowLine = `Last 12 weeks, ${longDay(overview.window.from)} to ${longDay(overview.window.to)}.`;

  if (overview.totalWorkouts === 0 && !body.length) {
    return (
      <div className="animate-[var(--animate-rise)]">
        <Head sub={windowLine} />
        <div className="py-10 sm:py-14">
          <div aria-hidden className="flex h-24 items-end gap-2.5 border-b border-line opacity-35">
            {[55, 70, 62, 30, 78, 44].map((h, i) => (
              <span key={i} className={cn("w-6 rounded-bar", i === 5 ? "bg-signal/60" : "bg-surface-3")} style={{ height: `${h}%` }} />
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
            <Link href="/body" className="inline-flex h-11 items-center text-hint text-ink-2 hover:text-ink">
              Log a weigh-in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const ms = overview.muscleSets;
  const weekVol = overview.weeklyVolume;
  const thisWeekVol = weekVol[weekVol.length - 1].value;
  const lastWeekVol = weekVol[weekVol.length - 2].value;
  const c = overview.consistency;
  const program = overview.program;
  const daysPerWeek = program ? Math.round(program.total / Math.max(program.durationWeeks, 1)) : null;
  const bodyPoints = body.map((b) => ({ date: b.date, value: b.weightKg }));
  const bodyChange = changeOver(bodyPoints, today, 30);
  const latestBody = body[body.length - 1] ?? null;
  const noon = 12 * 3_600_000; // noon UTC: the same calendar day in every timezone the x axis is labelled in
  const xDomain: [number, number] = [parseISODate(overview.window.from).getTime() + noon, parseISODate(overview.window.to).getTime() + noon];

  /* The numbers behind the strength chart: one row per workout that trained the lift. */
  const strengthTable: ChartTable | null =
    lift && strength
      ? {
          label: `${lift.name}, workout by workout`,
          columns: [
            { key: "date", head: "Workout" },
            { key: "max", head: "1-rep max" },
            { key: "top", head: "Top set" },
          ],
          rows: strength.rows.map((r, i) => ({
            key: `${r.at}-${i}`,
            cells: [
              <span key="d" className={TABLE_DATE}>
                {shortDay(r.at)}
              </span>,
              <span key="m" className={TABLE_FIGURE}>
                {r.e1rmKg != null ? formatEstimateValue(r.e1rmKg, units) : "—"}
              </span>,
              <span key="t" className="text-[13px] font-bold font-cta tnum">
                {r.topKg != null ? setLineWords(r.topKg, r.topReps, units) : "—"}
              </span>,
            ],
          })),
        }
      : null;

  /* Behind the volume chart: weeks done are greyed, this week carries the hot-row treatment. */
  const volumeTable: ChartTable = {
    label: "Weight lifted, week by week",
    columns: [
      { key: "week", head: "Week of" },
      { key: "n", head: "Workouts" },
      { key: "lifted", head: `Lifted, ${unit}` },
    ],
    rows: weekVol
      .map((w, i) => ({ ...w, now: i === weekVol.length - 1 }))
      .filter((w) => w.workouts > 0 || w.now)
      .map((w) => ({
        key: w.key,
        state: w.now ? ("now" as const) : ("done" as const),
        cells: [
          <span key="d" className="text-[13px] font-semibold tnum">
            {w.label}
          </span>,
          <span key="n" className={TABLE_FIGURE}>
            {w.now && daysPerWeek ? `${w.workouts} of ${daysPerWeek}` : w.workouts}
          </span>,
          <span key="v" className={TABLE_FIGURE}>
            {nf0.format(fromKg(w.value, units))}
          </span>,
        ],
      })),
  };

  const muscleCols: Column[] = [
    { key: "muscle", head: "Muscle", align: "left" },
    { key: "this", head: "This week", track: "84px" },
    { key: "last", head: "Last week", track: "84px" },
  ];
  const muscleRows = ms.thisWeek.map((m, i) => ({
    key: m.key,
    label: m.label,
    thisWeek: m.value,
    lastWeek: ms.lastWeek[i]?.value ?? 0,
  }));

  return (
    <div className="animate-[var(--animate-rise)]">
      <Head sub={windowLine} />

      <div className="flex flex-col lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10">
        <div className="contents lg:block">
          {/* Strength: the one lit thing on the screen, so the emitter sits here. */}
          <section aria-labelledby="strength-title" className="relative isolate order-1 mt-[22px] overflow-hidden [transform:translateZ(0)]">
            <PlasmaBlob className="-left-12 top-28" />
            <div className="relative">
              <SectionHeading id="strength-title" title="Strength" />
              {lift && strength ? (
                <>
                  <NavSelect
                    label="Lift"
                    className="mt-3.5"
                    value={lift.slug}
                    options={lifts.map((l) => ({
                      value: l.slug,
                      label: l.name,
                      href: `/progress?exercise=${encodeURIComponent(l.slug)}`,
                    }))}
                  />
                  <dl className="m-0 mt-[18px]">
                    <dt className="text-label text-ink-2">Estimated 1-rep max</dt>
                    <dd className="text-display mt-1.5 text-[84px] text-ink text-lit tnum">
                      {strength.currentE1rmKg != null ? formatEstimateValue(strength.currentE1rmKg, units) : "—"}
                      <span className={cn(unitClass, "ml-2 text-[16px]")} style={{ textShadow: "none" }}>
                        {UNIT}
                      </span>
                    </dd>
                  </dl>
                  <p className={cn("mt-2 text-[13px] font-bold tnum", strength.changeKg ? "text-signal-strong" : "text-ink-2")}>
                    {strength.changeKg != null ? `${deltaWords(strength.changeKg, units)} in 4 weeks` : "Train it for a few more weeks to see the trend"}
                  </p>
                  <PillRow className="mt-3.5">
                    <Pill tone="hot" size="md" label="Best 1-rep max" value={strength.bestE1rmKg != null ? formatEstimateValue(strength.bestE1rmKg, units) : "—"} unit={UNIT} />
                    <Pill
                      label="Last top set"
                      value={strength.currentTop?.weightKg != null ? setLineWords(strength.currentTop.weightKg, strength.currentTop.reps, units) : "—"}
                      valueClassName="text-[22px] font-cta"
                      sub={strength.currentTop ? shortDay(dateInTz(strength.currentTop.at, tz)) : undefined}
                    />
                  </PillRow>
                  <div className="mt-4">
                    <WeightTrendChart
                      series={[
                        {
                          id: "e1rm",
                          name: "Estimated 1-rep max",
                          points: strength.e1rm,
                        },
                        {
                          id: "top",
                          name: "Top set weight",
                          points: strength.top,
                        },
                      ]}
                      units={units}
                      timeZone={tz}
                      height={200}
                      xDomain={xDomain}
                      title={`${lift.name}, estimated 1-rep max and top set weight per workout over the last 12 weeks, in ${unit}`}
                      caption={`${unit} per workout`}
                      table={strengthTable ?? undefined}
                    />
                  </div>
                </>
              ) : (
                <div className="py-6">
                  <p className="text-display text-[32px] text-ink">No loaded lifts yet</p>
                  <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">Log a weighted exercise and its estimated 1-rep max trend appears here.</p>
                </div>
              )}
            </div>
          </section>

          {/* Bodyweight: the number and its 30-day change; the chart lives on Body. */}
          <section aria-labelledby="body-title" className="order-3 mt-[26px]">
            <SectionHeading
              id="body-title"
              title="Bodyweight"
              hint={
                <Link href="/body" className="-my-4 inline-flex items-center py-4 hover:text-ink">
                  Log a weigh-in
                </Link>
              }
            />
            {latestBody ? (
              <PillRow className="mt-3.5">
                <Pill grow={1.3} label={`Weighed ${shortDay(latestBody.date)}`} value={formatBodyweightValue(latestBody.weightKg, units)} unit={UNIT} valueClassName="text-[40px] font-black leading-none font-condensed text-ink" />
                <Pill
                  label="Last 30 days"
                  value={bodyChange == null ? "Needs two weigh-ins" : deltaWords(bodyChange, units)}
                  valueClassName={cn("text-[22px] font-cta", bodyChange ? "text-signal-strong" : "text-ink-2", bodyChange == null && "text-[13px] font-semibold whitespace-normal")}
                />
              </PillRow>
            ) : (
              <p className="mt-3.5 text-sm leading-relaxed text-ink-2">
                No weigh-ins yet.{" "}
                <Link href="/body" className="font-bold text-ink hover:text-signal-strong">
                  Log your bodyweight
                </Link>{" "}
                to see it next to your training.
              </p>
            )}
          </section>
        </div>

        <div className="contents lg:block">
          {/* Volume */}
          <section aria-labelledby="volume-title" className="order-2 mt-[26px]">
            <SectionHeading id="volume-title" title="Volume" hint="Weight lifted in working sets" />
            <PillRow className="mt-3.5">
              <Pill label="This week" value={nf0.format(fromKg(thisWeekVol, units))} unit={UNIT} valueClassName="text-[26px] font-black leading-none font-condensed text-ink" />
              <Pill label="Last week" value={nf0.format(fromKg(lastWeekVol, units))} unit={UNIT} valueClassName="text-[26px] font-black leading-none font-condensed text-iron-200" />
            </PillRow>
            <div className="mt-4">
              <VolumeColumns
                data={weekVol}
                units={units}
                height={164}
                title={`Weight lifted in working sets per week, last 12 weeks, in ${unit}`}
                caption={`Per week, in ${unit}. This week in blue.`}
                table={volumeTable}
                emptyText="No weight lifted in the last 12 weeks."
              />
            </div>

            <SectionHeading as="h3" className="mt-4" title="Hard sets per muscle" hint={<span className="tnum">{`${ms.totalThis} sets this week, ${ms.totalLast} last week`}</span>} />
            <p className="mt-2.5 text-[12px] leading-[1.5] text-ink-2">
              Hard sets are the sets you finish that are not warm-ups. A set counts fully for the muscles it targets and half for muscles it works indirectly. Aim for 10 or more a week.
            </p>
            {muscleRows.length ? (
              <DataTable label="Hard sets per muscle, this week and last week" columns={muscleCols} className="mt-3.5">
                {muscleRows.map((m) => (
                  <TableRow key={m.key} columns={muscleCols} className="min-h-[50px] whitespace-nowrap">
                    <Cell column={muscleCols[0]} className="truncate text-[13px] font-bold text-ink">
                      {m.label}
                    </Cell>
                    <Cell column={muscleCols[1]} className={cn(TABLE_FIGURE, !m.thisWeek && "text-ink-3")}>
                      {formatNumber(m.thisWeek, 1)}
                    </Cell>
                    <Cell column={muscleCols[2]} className={cn(TABLE_FIGURE, "text-iron-200")}>
                      {formatNumber(m.lastWeek, 1)}
                    </Cell>
                  </TableRow>
                ))}
              </DataTable>
            ) : (
              <p className="mt-3.5 text-sm text-ink-2">No working sets this week or last week.</p>
            )}
          </section>

          {/* Consistency */}
          <section aria-labelledby="consistency-title" className="order-4 mt-[26px]">
            <SectionHeading id="consistency-title" title="Consistency" />
            <StatRow className="mt-1 border-t-0">
              <StatCell>
                <dt className="text-label text-ink-2">Streak</dt>
                <dd className="mt-1.5 text-figure text-[26px] text-ink">
                  {c.streakWeeks}
                  <span className={cn(unitClass, "text-[11px]")}> {c.streakWeeks === 1 ? "WEEK" : "WEEKS"}</span>
                </dd>
              </StatCell>
              <StatCell>
                <dt className="text-label text-ink-2">This week</dt>
                <dd className="mt-1.5 text-figure text-[26px] text-ink">
                  {c.thisWeek}
                  {daysPerWeek ? <span className={cn(unitClass, "text-[11px]")}> OF {daysPerWeek}</span> : null}
                </dd>
              </StatCell>
              <StatCell grow={1.2}>
                <dt className="text-label text-ink-2">Weeks trained</dt>
                <dd className="mt-1.5 text-figure text-[26px] text-ink">
                  {c.trainedWeeks}
                  <span className={cn(unitClass, "text-[11px]")}> OF {c.weeks}</span>
                </dd>
              </StatCell>
            </StatRow>
            <p className="mt-2.5 text-[12px] leading-[1.5] text-ink-2 tnum">
              {formatNumber(c.avgPerWeek, 1)} workouts a week on average.
              {program ? (
                <>
                  {" "}
                  {workoutsDone(program.completed, program.total)}, week {program.currentWeek} of {program.durationWeeks} in{" "}
                  <Link href={`/programs/${program.slug}`} className="-my-3.5 inline-block py-3.5 font-bold text-ink hover:text-signal-strong">
                    {program.name}
                  </Link>
                  .
                </>
              ) : (
                <>
                  {" "}
                  Not following a program.{" "}
                  <Link href="/programs" className="-my-3.5 inline-block py-3.5 font-bold text-ink hover:text-signal-strong">
                    Browse programs
                  </Link>
                  .
                </>
              )}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

/** PROGRESS, the 12-week window under it, Records on the right: the board's page head. */
function Head({ sub }: { sub: string }) {
  return (
    <header className="flex items-end justify-between gap-3 border-b border-line-faint pt-1.5 pb-[22px]">
      <div className="min-w-0">
        <h1 className="text-display text-[48px] text-ink">Progress</h1>
        <p className="mt-2 text-meta text-ink-2">{sub}</p>
      </div>
      <Link href="/progress/records" className="-mb-3 inline-flex h-11 shrink-0 items-center text-hint text-ink-2 hover:text-ink">
        Records
      </Link>
    </header>
  );
}

function ProgressSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading progress">
      <Skeleton className="h-12 w-52" />
      <Skeleton className="mt-3 h-3 w-64" />
      <div className="mt-8">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-4 h-12" />
        <Skeleton className="mt-5 h-20 w-48" />
        <Skeleton className="mt-4 h-[74px]" />
        <Skeleton className="mt-4 h-56" />
      </div>
      <div className="mt-8">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-4 h-[74px]" />
        <Skeleton className="mt-4 h-44" />
      </div>
    </div>
  );
}
