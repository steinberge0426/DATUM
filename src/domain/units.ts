/**
 * Unit handling. Storage is canonical metric (kg, cm, m). Everything the user sees or
 * types passes through these helpers so conversion lives in exactly one place.
 */
export type UnitSystem = "metric" | "imperial";
export type WeightUnit = "kg" | "lb";

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;

export function weightUnit(system: UnitSystem): WeightUnit {
  return system === "imperial" ? "lb" : "kg";
}

/** kg -> display unit (unrounded). */
export function fromKg(kg: number, system: UnitSystem): number {
  return system === "imperial" ? kg / KG_PER_LB : kg;
}

/** display unit -> kg. */
export function toKg(value: number, system: UnitSystem): number {
  return system === "imperial" ? value * KG_PER_LB : value;
}

/** Round to a sensible display precision: whole lb, or 0.5 kg granularity shown to 1 dp. */
export function roundDisplayWeight(value: number, system: UnitSystem): number {
  if (system === "imperial") return Math.round(value * 2) / 2; // allow 2.5 lb micro-plates
  return Math.round(value * 4) / 4; // 0.25 kg change plates
}

export function displayWeight(kg: number | null | undefined, system: UnitSystem): number | null {
  if (kg == null || Number.isNaN(kg)) return null;
  return roundDisplayWeight(fromKg(kg, system), system);
}

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** "102.5" / "225" — no unit suffix. */
export function formatWeightValue(kg: number | null | undefined, system: UnitSystem): string {
  const v = displayWeight(kg, system);
  if (v == null) return "—";
  return Number.isInteger(v) ? nf0.format(v) : nf2.format(v);
}

/** "102.5 kg" / "225 lb". */
export function formatWeight(kg: number | null | undefined, system: UnitSystem): string {
  const v = formatWeightValue(kg, system);
  return v === "—" ? v : `${v} ${weightUnit(system)}`;
}

/**
 * Estimated 1-rep maxes are formula values, not weights you can load, so they are not rounded to
 * plate steps: one decimal, as the formula gives it ("46.7 kg", not "46.75 kg") (QA E-11).
 */
export function formatEstimateValue(kg: number | null | undefined, system: UnitSystem): string {
  if (kg == null || Number.isNaN(kg)) return "—";
  return nf1.format(Math.round(fromKg(kg, system) * 10) / 10);
}

/** "46.7 kg" / "103.2 lb". */
export function formatEstimate(kg: number | null | undefined, system: UnitSystem): string {
  const v = formatEstimateValue(kg, system);
  return v === "—" ? v : `${v} ${weightUnit(system)}`;
}

/** Large totals (volume): "8,450 lb". */
export function formatVolume(kg: number | null | undefined, system: UnitSystem): string {
  if (kg == null) return "—";
  return `${nf0.format(fromKg(kg, system))} ${weightUnit(system)}`;
}

export function formatNumber(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return "—";
  return digits === 0 ? nf0.format(n) : digits === 1 ? nf1.format(n) : nf2.format(n);
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalIn = cm / CM_PER_IN;
  let feet = Math.floor(totalIn / 12);
  let inches = Math.round(totalIn - feet * 12);
  if (inches === 12) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_IN;
}

export function formatHeight(cm: number | null | undefined, system: UnitSystem): string {
  if (cm == null) return "—";
  if (system === "imperial") {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}′${inches}″`;
  }
  return `${Math.round(cm)} cm`;
}

export function formatLength(cm: number | null | undefined, system: UnitSystem): string {
  if (cm == null) return "—";
  return system === "imperial" ? `${nf1.format(cm / CM_PER_IN)} in` : `${nf1.format(cm)} cm`;
}

export function formatDuration(totalSec: number | null | undefined): string {
  if (totalSec == null) return "—";
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatMinutes(totalSec: number | null | undefined): string {
  if (totalSec == null) return "—";
  const min = Math.max(1, Math.round(totalSec / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Bodyweight keeps 0.1 precision (plate rounding is only for loads). */
export function formatBodyweightValue(kg: number | null | undefined, system: UnitSystem): string {
  if (kg == null || Number.isNaN(kg)) return "—";
  return nf1.format(Math.round(fromKg(kg, system) * 10) / 10);
}

export function formatBodyweight(kg: number | null | undefined, system: UnitSystem): string {
  const v = formatBodyweightValue(kg, system);
  return v === "—" ? v : `${v} ${weightUnit(system)}`;
}
