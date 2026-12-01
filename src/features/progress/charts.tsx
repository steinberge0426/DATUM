"use client";

/**
 * Unit- and timezone-aware wrappers around the shared charts. Server components pass
 * canonical values (kg, ms, ISO dates) plus the user's units and timezone; formatting
 * functions are built here because they cannot cross the server/client boundary.
 */
import type { ReactNode } from "react";
import { ColumnChart, LineChart, compact } from "@/components/charts/charts";
import { fromKg, type UnitSystem } from "@/domain/units";

const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function dayFormatter(timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone });
  return (ms: number) => f.format(ms);
}

export type KgSeries = { id: string; name: string; points: { x: number; y: number }[] };

/** Weight over time. `x` is an instant (ms) for workouts, or midnight UTC for date-only values. */
export function WeightTrendChart({
  series,
  units,
  timeZone,
  title,
  summary,
  height,
  emptyText,
}: {
  series: KgSeries[];
  units: UnitSystem;
  /** Use "UTC" for date-only data such as bodyweight. */
  timeZone: string;
  title: string;
  summary?: ReactNode;
  height?: number;
  emptyText?: string;
}) {
  const converted = series.map((s) => ({ ...s, points: s.points.map((p) => ({ x: p.x, y: fromKg(p.y, units) })) }));
  return (
    <LineChart
      series={converted}
      title={title}
      summary={summary}
      height={height}
      emptyText={emptyText}
      xFormat={dayFormatter(timeZone)}
      yFormat={(v) => nf1.format(v)}
    />
  );
}

/** A plain number over time (reps, seconds, metres). */
export function NumberTrendChart({
  points,
  name,
  timeZone,
  title,
  summary,
  digits = 0,
  height,
}: {
  points: { x: number; y: number }[];
  name: string;
  timeZone: string;
  title: string;
  summary?: ReactNode;
  digits?: 0 | 1;
  height?: number;
}) {
  return (
    <LineChart
      series={[{ id: "v", name, points }]}
      title={title}
      summary={summary}
      height={height}
      zeroBased
      xFormat={dayFormatter(timeZone)}
      yFormat={(v) => (digits ? nf1 : nf0).format(v)}
    />
  );
}

/** Volume columns: values arrive in kg and display in the user's unit. */
export function VolumeColumns({
  data,
  units,
  title,
  summary,
  emptyText,
  height,
}: {
  data: { key: string; label: string; value: number; sub?: string }[];
  units: UnitSystem;
  title: string;
  summary?: ReactNode;
  emptyText?: string;
  height?: number;
}) {
  return (
    <ColumnChart
      data={data.map((d) => ({ ...d, value: fromKg(d.value, units) }))}
      title={title}
      summary={summary}
      emptyText={emptyText}
      height={height}
      yFormat={(v) => compact(Math.round(v))}
    />
  );
}

/** Whole-number columns (workouts per week). */
export function CountColumns({
  data,
  title,
  summary,
  emptyText,
  height,
}: {
  data: { key: string; label: string; value: number; sub?: string }[];
  title: string;
  summary?: ReactNode;
  emptyText?: string;
  height?: number;
}) {
  // Fractional ticks (0.5) would read as a duplicate "1"; counts only label whole numbers.
  return <ColumnChart data={data} title={title} summary={summary} emptyText={emptyText} height={height} yFormat={(v) => (Number.isInteger(v) ? nf0.format(v) : "")} />;
}
