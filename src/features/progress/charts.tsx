"use client";

/**
 * Unit- and timezone-aware wrappers around the shared charts. Server components pass
 * canonical values (kg, ms, ISO dates) plus the user's units and timezone; formatting
 * functions are built here because they cannot cross the server/client boundary.
 */
import type { ReactNode } from "react";
import { ColumnChart, LineChart, compact, type ChartTable } from "@/components/charts/charts";
import { fromKg, type UnitSystem } from "@/domain/units";

const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function dayFormatter(timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone,
  });
  return (ms: number) => f.format(ms);
}

export type KgSeries = {
  id: string;
  name: string;
  points: { x: number; y: number }[];
};

type FrameProps = {
  title: string;
  /** The right-hand note in the caption ("lb per workout"). */
  caption?: ReactNode;
  /** @deprecated alias of `caption`. */
  summary?: ReactNode;
  /** The numbers behind the chart, already formatted for display. */
  table?: ChartTable;
  height?: number;
  emptyText?: string;
};

/** Weight over time. `x` is an instant (ms) for workouts, or midnight UTC for date-only values. */
export function WeightTrendChart({
  series,
  units,
  timeZone,
  legend,
  xDomain,
  ...frame
}: FrameProps & {
  series: KgSeries[];
  units: UnitSystem;
  /** Use "UTC" for date-only data such as bodyweight. */
  timeZone: string;
  legend?: boolean;
  /** ISO-date or ms bounds the x axis must span (the 12-week window). */
  xDomain?: [number, number];
}) {
  const converted = series.map((s) => ({
    ...s,
    points: s.points.map((p) => ({ x: p.x, y: fromKg(p.y, units) })),
  }));
  return <LineChart series={converted} legend={legend} xDomain={xDomain} xFormat={dayFormatter(timeZone)} yFormat={(v) => nf1.format(v)} {...frame} />;
}

/** A plain number over time (reps, seconds, metres). */
export function NumberTrendChart({
  points,
  name,
  timeZone,
  digits = 0,
  ...frame
}: FrameProps & {
  points: { x: number; y: number }[];
  name: string;
  timeZone: string;
  digits?: 0 | 1;
}) {
  return <LineChart series={[{ id: "v", name, points }]} zeroBased xFormat={dayFormatter(timeZone)} yFormat={(v) => (digits ? nf1 : nf0).format(v)} {...frame} />;
}

/** Volume columns: values arrive in kg and display in the user's unit. */
export function VolumeColumns({
  data,
  units,
  ...frame
}: FrameProps & {
  data: { key: string; label: string; value: number; sub?: string }[];
  units: UnitSystem;
}) {
  return <ColumnChart data={data.map((d) => ({ ...d, value: fromKg(d.value, units) }))} yFormat={(v) => compact(Math.round(v))} {...frame} />;
}
