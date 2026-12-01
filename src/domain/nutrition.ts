/**
 * Pure nutrition maths: totals, remaining / over, weekly averages and the bodyweight
 * based target estimate. No I/O; the service and UI layers call into this.
 */

export type Macros = { calories: number; proteinG: number; carbsG: number; fatG: number };

export const ZERO_MACROS: Macros = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };

export const DEFAULT_MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;

/** Validation bounds shared by server actions and form hints. */
export const LIMITS = {
  targetCalories: { min: 800, max: 10_000 },
  targetProtein: { min: 0, max: 600 },
  targetCarbs: { min: 0, max: 1_500 },
  targetFat: { min: 0, max: 500 },
  entryCalories: { min: 0, max: 10_000 },
  entryMacro: { min: 0, max: 1_000 },
  servings: { min: 0.05, max: 50 },
  nameMax: 120,
  mealNameMax: 40,
  servingLabelMax: 40,
} as const;

/** Strict YYYY-MM-DD check that also rejects impossible dates such as 2026-02-31. */
export function isISODate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Earliest date the log accepts. */
export const MIN_LOG_DATE = "2000-01-01";

export function isDefaultMeal(name: string): boolean {
  const n = name.trim().toLowerCase();
  return DEFAULT_MEALS.some((m) => m.toLowerCase() === n);
}

export function sumMacros(items: readonly Macros[]): Macros {
  return items.reduce<Macros>(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      proteinG: acc.proteinG + m.proteinG,
      carbsG: acc.carbsG + m.carbsG,
      fatG: acc.fatG + m.fatG,
    }),
    { ...ZERO_MACROS },
  );
}

/** Multiply per-serving values by a servings count (kept to 2 dp; display rounds further). */
export function scaleMacros(m: Macros, factor: number): Macros {
  return {
    calories: round2(m.calories * factor),
    proteinG: round2(m.proteinG * factor),
    carbsG: round2(m.carbsG * factor),
    fatG: round2(m.fatG * factor),
  };
}

/**
 * Rescale an entry whose stored values are totals for `fromServings` to `toServings`.
 * Used when the entry has no live saved food to recompute from (quick adds, deleted foods).
 */
export function rescaleEntry(totals: Macros, fromServings: number, toServings: number): Macros {
  const from = fromServings > 0 ? fromServings : 1;
  return scaleMacros(totals, toServings / from);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Energy implied by macros (4 / 4 / 9 kcal per gram). */
export function macroCalories(m: Pick<Macros, "proteinG" | "carbsG" | "fatG">): number {
  return Math.round(m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9);
}

export type TargetProgress = {
  value: number;
  target: number;
  /** Positive when under target, 0 when exactly on it. */
  remaining: number;
  /** Positive when over target. */
  over: number;
  /** 0..1+ (not clamped). */
  ratio: number;
};

export function progressAgainst(value: number, target: number): TargetProgress {
  const v = Math.max(0, value);
  return {
    value: v,
    target,
    remaining: Math.max(0, target - v),
    over: Math.max(0, v - target),
    ratio: target > 0 ? v / target : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Weekly                                                              */
/* ------------------------------------------------------------------ */

export type DayIntake = { date: string; logged: boolean } & Macros;

export type WeekSummary = {
  loggedDays: number;
  totalDays: number;
  avgCalories: number | null;
  avgProteinG: number | null;
  /** Sum of (intake - target) over logged days. Null without a target. */
  calorieBalance: number | null;
};

export function summarizeWeek(days: readonly DayIntake[], targetCalories: number | null): WeekSummary {
  const logged = days.filter((d) => d.logged);
  const n = logged.length;
  const total = sumMacros(logged);
  return {
    loggedDays: n,
    totalDays: days.length,
    avgCalories: n ? Math.round(total.calories / n) : null,
    avgProteinG: n ? Math.round(total.proteinG / n) : null,
    calorieBalance: n && targetCalories != null ? Math.round(total.calories - targetCalories * n) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Target estimate                                                     */
/* ------------------------------------------------------------------ */

export type TargetEstimate = Macros & { basisKg: number; proteinPerKg: number };

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/**
 * A starting point, not a prescription. Protein: 1.6 g/kg, where meta-analyses show
 * resistance-training gains in lean mass plateau; 2.2 g/kg when the goal is fat loss, to
 * protect lean mass in a deficit (see docs/EVIDENCE.md). Fat about 0.9 g/kg; carbs fill
 * the remaining energy. Calories keep the current target when there is one, otherwise a
 * rough maintenance figure for a lifter (about 33 kcal/kg).
 */
export function proteinPerKg(goal?: string | null): number {
  return goal === "lose_fat" ? 2.2 : 1.6;
}

export function estimateTargets(bodyweightKg: number, currentCalories: number | null, goal?: string | null): TargetEstimate {
  const perKg = proteinPerKg(goal);
  const calories = currentCalories ?? roundTo(bodyweightKg * 33, 50);
  const proteinG = roundTo(bodyweightKg * perKg, 5);
  const fatG = roundTo(bodyweightKg * 0.9, 5);
  const carbsG = Math.max(0, roundTo((calories - proteinG * 4 - fatG * 9) / 4, 5));
  return { calories, proteinG, carbsG, fatG, basisKg: bodyweightKg, proteinPerKg: perKg };
}
