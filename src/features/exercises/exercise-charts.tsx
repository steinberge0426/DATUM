"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/tabs";
import { NumberTrendChart, WeightTrendChart } from "@/features/progress/charts";
import { VolumeColumns } from "@/features/progress/charts";
import { weightUnit, type UnitSystem } from "@/domain/units";

export type ExerciseChartPoint = {
  at: number;
  e1rmKg: number | null;
  topKg: number | null;
  volumeKg: number;
  maxReps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  calories: number | null;
};

type Metric = "e1rm" | "top" | "volume";

/** Per-session charts for one exercise. Loaded lifts switch between e1RM, top set and volume. */
export function ExerciseCharts({
  points,
  trackingType,
  units,
  timeZone,
  loaded,
}: {
  points: ExerciseChartPoint[];
  trackingType: string;
  units: UnitSystem;
  timeZone: string;
  loaded: boolean;
}) {
  const [metric, setMetric] = useState<Metric>("e1rm");
  const unit = weightUnit(units);
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone });

  if (!loaded) {
    const def =
      trackingType === "duration"
        ? { name: "Longest set (seconds)", pick: (p: ExerciseChartPoint) => p.durationSec }
        : trackingType === "distance"
          ? { name: units === "imperial" ? "Distance (miles)" : "Distance (metres)", pick: (p: ExerciseChartPoint) => (p.distanceM == null ? null : units === "imperial" ? p.distanceM / 1609.344 : p.distanceM) }
          : trackingType === "calories"
            ? { name: "Calories", pick: (p: ExerciseChartPoint) => p.calories }
            : { name: "Most reps in a set", pick: (p: ExerciseChartPoint) => p.maxReps };
    const pts = points.map((p) => ({ x: p.at, y: def.pick(p) })).filter((p): p is { x: number; y: number } => p.y != null);
    return <NumberTrendChart points={pts} name={def.name} title={def.name} timeZone={timeZone} digits={trackingType === "distance" ? 1 : 0} summary={<p className="text-sm text-ink-2">{def.name} per session</p>} />;
  }

  const e1rm = points.filter((p) => p.e1rmKg != null).map((p) => ({ x: p.at, y: p.e1rmKg! }));
  const top = points.filter((p) => p.topKg != null).map((p) => ({ x: p.at, y: p.topKg! }));

  return (
    <div>
      <Segmented<Metric>
        label="Chart"
        value={metric}
        onChange={setMetric}
        options={[
          { value: "e1rm", label: "Estimated 1RM" },
          { value: "top", label: "Top set" },
          { value: "volume", label: "Volume" },
        ]}
        className="mb-4"
      />
      {metric === "e1rm" ? (
        <WeightTrendChart series={[{ id: "e1rm", name: `Estimated 1RM (${unit})`, points: e1rm }]} units={units} timeZone={timeZone} title={`Estimated 1RM per session, ${unit}`} summary={<p className="text-sm text-ink-2">Best estimated 1RM per session, {unit}</p>} />
      ) : metric === "top" ? (
        <WeightTrendChart series={[{ id: "top", name: `Top set (${unit})`, points: top }]} units={units} timeZone={timeZone} title={`Heaviest set per session, ${unit}`} summary={<p className="text-sm text-ink-2">Heaviest working set per session, {unit}</p>} />
      ) : (
        <VolumeColumns
          data={points.map((p) => ({ key: String(p.at), label: fmt.format(p.at), sub: fmt.format(p.at), value: p.volumeKg }))}
          units={units}
          title={`Volume per session, ${unit}`}
          summary={<p className="text-sm text-ink-2">Working-set volume per session, {unit}</p>}
          emptyText="No loaded working sets yet."
        />
      )}
    </div>
  );
}
