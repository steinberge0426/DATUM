/**
 * Estimated one-rep max. Formula is user-configurable (settings.oneRmFormula).
 * All functions are unit-agnostic: pass kg, get kg.
 */
export type OneRmFormula = "epley" | "brzycki" | "lombardi" | "oconner";

export const ONE_RM_FORMULAS: Record<OneRmFormula, { label: string; describe: string }> = {
  epley: { label: "Epley", describe: "weight × (1 + reps / 30)" },
  brzycki: { label: "Brzycki", describe: "weight × 36 / (37 − reps)" },
  lombardi: { label: "Lombardi", describe: "weight × reps^0.10" },
  oconner: { label: "O'Conner", describe: "weight × (1 + reps / 40)" },
};

/** Estimates become unreliable at high reps; we cap the reps used in the estimate. */
export const MAX_REPS_FOR_ESTIMATE = 15;

export function estimateOneRm(
  weight: number | null | undefined,
  reps: number | null | undefined,
  formula: OneRmFormula = "epley",
): number | null {
  if (weight == null || reps == null) return null;
  if (!(weight > 0) || !(reps > 0)) return null;
  if (reps === 1) return weight;
  const r = Math.min(reps, MAX_REPS_FOR_ESTIMATE);
  switch (formula) {
    case "epley":
      return weight * (1 + r / 30);
    case "brzycki":
      return (weight * 36) / (37 - r);
    case "lombardi":
      return weight * Math.pow(r, 0.1);
    case "oconner":
      return weight * (1 + r / 40);
  }
}

/** Inverse: the load you should be able to move for `reps` given an estimated 1RM. */
export function weightForReps(oneRm: number, reps: number, formula: OneRmFormula = "epley"): number {
  if (reps <= 1) return oneRm;
  const r = Math.min(reps, MAX_REPS_FOR_ESTIMATE);
  switch (formula) {
    case "epley":
      return oneRm / (1 + r / 30);
    case "brzycki":
      return (oneRm * (37 - r)) / 36;
    case "lombardi":
      return oneRm / Math.pow(r, 0.1);
    case "oconner":
      return oneRm / (1 + r / 40);
  }
}

/**
 * Effort-adjusted reps: a set of 8 @ 2 RIR represents ~10 reps of capacity.
 * Used by the progression engine and for e1RM when RIR is recorded.
 */
export function repsInCapacity(reps: number, rir: number | null | undefined): number {
  return reps + Math.max(0, Math.min(rir ?? 0, 5));
}
