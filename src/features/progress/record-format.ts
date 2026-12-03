/** How each personal-record kind reads in the UI. Client-safe. */
import { formatWeight, formatWeightValue, weightUnit, type UnitSystem, formatEstimate } from "@/domain/units";
import type { RecordKind } from "@/domain/records";

export function recordHeadline(r: { kind: RecordKind; value: number; weightKg: number | null; reps: number | null }, units: UnitSystem): string {
  switch (r.kind) {
    case "est_1rm":
      return formatEstimate(r.value, units);
    case "max_weight":
      return r.reps ? `${formatWeightValue(r.weightKg ?? r.value, units)} ${weightUnit(units)} × ${r.reps}` : formatWeight(r.weightKg ?? r.value, units);
    case "max_reps":
      return r.weightKg && r.weightKg > 0 ? `${r.reps ?? r.value} reps at +${formatWeight(r.weightKg, units)}` : `${r.reps ?? r.value} reps`;
    case "best_set_volume":
    case "session_volume":
      return r.weightKg && r.reps ? `${formatWeightValue(r.weightKg, units)} ${weightUnit(units)} × ${r.reps}` : formatWeight(r.value, units);
  }
}

/** The set behind a record, when it is not already the headline ("from 225 × 5"). */
export function recordSource(r: { kind: RecordKind; weightKg: number | null; reps: number | null }, units: UnitSystem): string | null {
  if (r.kind !== "est_1rm" || !r.weightKg || !r.reps) return null;
  return `from ${formatWeightValue(r.weightKg, units)} × ${r.reps}`;
}

export function recordPrevious(r: { kind: RecordKind; previousValue: number | null }, units: UnitSystem): string | null {
  if (r.previousValue == null) return null;
  return r.kind === "max_reps" ? `${r.previousValue} reps` : formatWeight(r.previousValue, units);
}
