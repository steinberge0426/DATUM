"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ColumnChart, LineChart } from "@/components/charts/charts";
import { Card } from "@/components/ui/primitives";
import { formatDateLabel, parseISODate } from "@/domain/dates";
import { summarizeWeek, type DayIntake } from "@/domain/nutrition";
import { fromKg, weightUnit, type UnitSystem } from "@/domain/units";
import { cn } from "@/lib/cn";
import { fmtKcal } from "./format";

type Props = {
  start: string;
  end: string;
  days: DayIntake[];
  targetCalories: number | null;
  bodyweight: { date: string; weightKg: number }[];
  units: UnitSystem;
};

const DAY_MS = 86_400_000;
// Chart x values are UTC midnights of calendar dates; format them in UTC too.
const utcDay = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(ms);

export function WeekView({ start, end, days, targetCalories, bodyweight, units }: Props) {
  const s = summarizeWeek(days, targetCalories);
  const unit = weightUnit(units);

  const columns = days.map((d) => {
    const label = formatDateLabel(d.date, { weekday: "short" });
    const long = formatDateLabel(d.date, { weekday: "short", month: "short", day: "numeric" });
    let sub = `${long} · not logged`;
    if (d.logged) {
      if (targetCalories != null) {
        const diff = Math.round(d.calories - targetCalories);
        sub = `${long} · ${diff === 0 ? "on target" : `${fmtKcal(Math.abs(diff))} kcal ${diff > 0 ? "over" : "under"} target`}`;
      } else {
        sub = long;
      }
    }
    return { key: d.date, label, value: Math.round(d.calories), sub };
  });

  const bwPoints = bodyweight.map((b) => ({ x: parseISODate(b.date).getTime(), y: Math.round(fromKg(b.weightKg, units) * 10) / 10 }));
  const bwChange = bodyweight.length >= 2 ? fromKg(bodyweight[bodyweight.length - 1].weightKg - bodyweight[0].weightKg, units) : null;

  const range = `${formatDateLabel(start)} – ${formatDateLabel(end)}`;
  const balance = s.calorieBalance;

  return (
    <Card className="px-5 pb-6 pt-5" aria-labelledby="week-title">
      <div className="mb-5 flex items-baseline justify-between gap-3">
        <h2 id="week-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          Last 7 days
        </h2>
        <span className="text-[12px] font-semibold text-ink-2 tnum">{range}</span>
      </div>

      <dl className="grid grid-cols-3 gap-4">
        <WeekStat label="Average" value={s.avgCalories != null ? fmtKcal(s.avgCalories) : "—"} unit="kcal" hint={`${s.loggedDays} of ${s.totalDays} days logged`} />
        <WeekStat
          label="Balance"
          value={balance != null ? `${balance > 0 ? "+" : balance < 0 ? "−" : ""}${fmtKcal(Math.abs(balance))}` : "—"}
          unit="kcal"
          hint={balance == null ? (targetCalories == null ? "Set a target" : "Nothing logged") : balance > 0 ? "Over target" : balance < 0 ? "Under target" : "On target"}
          tone={balance != null && balance > 0 ? "warn" : undefined}
        />
        <WeekStat label="Avg protein" value={s.avgProteinG != null ? String(s.avgProteinG) : "—"} unit="g" hint="Per logged day" />
      </dl>

      <div className="mt-6">
        <ColumnChart
          title="Calories per day, last 7 days"
          data={columns}
          height={180}
          yFormat={(v) => fmtKcal(v)}
          emptyText="Nothing logged in these 7 days."
          target={targetCalories != null ? { value: targetCalories, label: `Target ${fmtKcal(targetCalories)}` } : undefined}
          summary={
            <p className="text-sm text-ink-2">
              Calories per day
              {targetCalories != null ? <span className="text-ink-3"> · target {fmtKcal(targetCalories)} kcal</span> : null}
            </p>
          }
        />
      </div>

      <div className="mt-6 border-t border-line pt-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-label text-ink">Bodyweight</h3>
          <Link href="/body" className="-mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
            Body <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        {bwPoints.length ? (
          <LineChart
            title={`Bodyweight in ${unit}, last 7 days`}
            series={[{ id: "bw", name: "Bodyweight", points: bwPoints }]}
            height={160}
            yFormat={(v) => `${Math.round(v * 10) / 10}`}
            xFormat={utcDay}
            summary={
              <p className="text-sm text-ink-2 tnum">
                Latest {Math.round(bwPoints[bwPoints.length - 1].y * 10) / 10} {unit}
                {bwChange != null ? (
                  <span className="text-ink-3">
                    {" "}
                    · {bwChange > 0 ? "+" : bwChange < 0 ? "−" : ""}
                    {Math.abs(Math.round(bwChange * 10) / 10)} {unit} over {Math.round((parseISODate(bodyweight[bodyweight.length - 1].date).getTime() - parseISODate(bodyweight[0].date).getTime()) / DAY_MS)} days
                  </span>
                ) : null}
              </p>
            }
          />
        ) : (
          <p className="rounded-soft border border-line px-4 py-3.5 text-sm leading-relaxed text-ink-2">
            No weigh-ins in these 7 days.{" "}
            <Link href="/body" className="font-medium text-ink underline underline-offset-2">
              Log your bodyweight
            </Link>{" "}
            to see it next to your intake.
          </p>
        )}
      </div>
    </Card>
  );
}

function WeekStat({ label, value, unit, hint, tone }: { label: string; value: string; unit: string; hint: string; tone?: "warn" }) {
  return (
    <div className="min-w-0">
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1.5 font-condensed text-[28px] font-black leading-[0.9] tnum text-ink sm:text-[32px]">
        {value}
        <span className="ml-1 text-[11px] font-bold uppercase text-ink-3" style={{ fontStretch: "100%" }}>
          {unit}
        </span>
      </dd>
      <dd className={cn("mt-1.5 text-[11px] font-semibold", tone === "warn" ? "text-warn" : "text-ink-3")}>{hint}</dd>
    </div>
  );
}
