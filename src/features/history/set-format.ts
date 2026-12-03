/** Display helpers for logged sets across every tracking type. Client-safe. */
import { formatNumber, formatWeightValue, weightUnit, type UnitSystem } from "@/domain/units";

export type LoggedSet = {
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  calories?: number | null;
};

export function formatSeconds(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}:${String(r).padStart(2, "0")} min` : `${m} min`;
}

export function formatDistance(m: number, units: UnitSystem): string {
  // Carries are logged in metres in both systems; "0.01 mi" for a 15 m carry says nothing.
  if (units === "imperial" && m >= 400) return `${formatNumber(m / 1609.344, 2)} mi`;
  return m >= 1000 ? `${formatNumber(m / 1000, 2)} km` : `${formatNumber(m)} m`;
}

/** "225 × 8", "+25 × 8", "12 reps", "45 s", "400 m in 1:40 min", "18 cal". Unit shown once elsewhere. */
export function setLabel(s: LoggedSet, trackingType: string, units: UnitSystem): string {
  switch (trackingType) {
    case "duration":
      return s.durationSec != null ? formatSeconds(s.durationSec) : s.reps != null ? `${s.reps} reps` : "—";
    case "distance": {
      if (s.distanceM == null) return s.durationSec != null ? formatSeconds(s.durationSec) : "—";
      const dist = s.durationSec ? `${formatDistance(s.distanceM, units)} in ${formatSeconds(s.durationSec)}` : formatDistance(s.distanceM, units);
      // A loaded carry: "100 kg for 15 m".
      return s.weightKg && s.weightKg > 0 ? `${formatWeightValue(s.weightKg, units)} ${weightUnit(units)} for ${dist}` : dist;
    }
    case "calories":
      return s.calories != null ? `${formatNumber(s.calories)} cal` : "—";
    case "reps":
      return s.reps != null ? `${s.reps} reps` : "—";
    case "bodyweight_reps":
      if (s.reps == null) return "—";
      return s.weightKg && s.weightKg > 0 ? `+${formatWeightValue(s.weightKg, units)} × ${s.reps}` : `${s.reps} reps`;
    default:
      if (s.reps == null) return s.durationSec != null ? formatSeconds(s.durationSec) : "—";
      return s.weightKg && s.weightKg > 0 ? `${formatWeightValue(s.weightKg, units)} × ${s.reps}` : `${s.reps} reps`;
  }
}

/** The best set of a session for its tracking type: longest hold, furthest (then heaviest) carry, most calories, heaviest then most reps. */
export function bestSet<T extends LoggedSet>(sets: T[], trackingType: string): T | undefined {
  const key = (s: T): [number, number] => {
    if (trackingType === "duration") return [s.durationSec ?? 0, s.weightKg ?? 0];
    if (trackingType === "distance") return [s.distanceM ?? 0, s.weightKg ?? 0];
    if (trackingType === "calories") return [s.calories ?? 0, 0];
    return [s.weightKg ?? 0, s.reps ?? 0];
  };
  return [...sets].sort((a, b) => key(b)[0] - key(a)[0] || key(b)[1] - key(a)[1])[0];
}

/** Whether a tracking type carries load (so weight unit, e1RM and volume apply). */
export function isLoaded(trackingType: string): boolean {
  return trackingType === "weight_reps" || trackingType === "bodyweight_reps";
}

export function unitHint(trackingType: string, units: UnitSystem): string | null {
  if (trackingType === "weight_reps") return weightUnit(units);
  if (trackingType === "bodyweight_reps") return `added ${weightUnit(units)}`;
  return null;
}

export const TRACKING_LABEL: Record<string, string> = {
  weight_reps: "Weight and reps",
  bodyweight_reps: "Bodyweight reps",
  reps: "Reps only",
  duration: "Time",
  distance: "Distance",
  calories: "Calories",
};
