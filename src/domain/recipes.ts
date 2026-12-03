/**
 * Recipes: batch-cooked dishes and saved meals (see docs/RECIPES.md). Pure maths only.
 *
 * A dish's totals are the sum of its items' snapshots. One portion is totals / portions; when the
 * cooked weight is known, 100 g is totals / cookedGrams x 100, and one portion weighs
 * cookedGrams / portions. A dish logs in one of those units, as common foods do.
 */
import { GRAMS_UNIT } from "./common-foods";
import { round2, sumMacros, type Macros } from "./nutrition";
import { formatNumber } from "./units";

export const RECIPE_LIMITS = {
  nameMax: 80,
  items: 60,
  portions: { min: 1, max: 100 },
  cookedGrams: { min: 10, max: 50_000 },
} as const;

export type RecipeKind = "dish" | "meal";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Totals of a recipe's items, rounded like entries (whole kcal, 0.1 g). */
export function recipeTotals(items: readonly Macros[]): Macros {
  const t = sumMacros(items);
  return { calories: Math.round(t.calories), proteinG: r1(t.proteinG), carbsG: r1(t.carbsG), fatG: r1(t.fatG) };
}

const divide = (m: Macros, by: number): Macros => ({
  calories: round2(m.calories / by),
  proteinG: round2(m.proteinG / by),
  carbsG: round2(m.carbsG / by),
  fatG: round2(m.fatG / by),
});

export type DishPortion = { label: string; grams: number | null; macros: Macros };

/** The units a dish can be logged in: one portion (with its weight when known), and "100 g" when the cooked weight is known. */
export function dishUnits(total: Macros, portions: number, cookedGrams: number | null): { portion: DishPortion; per100: Macros | null } {
  const p = portions > 0 ? portions : 1;
  const portionGrams = cookedGrams && cookedGrams > 0 ? r1(cookedGrams / p) : null;
  return {
    portion: { label: dishPortionLabel(portionGrams), grams: portionGrams, macros: divide(total, p) },
    per100: cookedGrams && cookedGrams > 0 ? divide(total, cookedGrams / 100) : null,
  };
}

/** "1 portion (350 g)" or "1 portion". */
export function dishPortionLabel(grams: number | null): string {
  return grams ? `1 portion (${formatNumber(grams, 1)} g)` : "1 portion";
}

/** Macros for `servings` of a dish unit (its portion label or "100 g"), or null for an unknown unit. */
export function dishMacros(total: Macros, portions: number, cookedGrams: number | null, unit: string, servings: number): Macros | null {
  const u = dishUnits(total, portions, cookedGrams);
  const per = unit === GRAMS_UNIT ? u.per100 : unit === u.portion.label ? u.portion.macros : null;
  if (!per) return null;
  return {
    calories: Math.round(per.calories * servings),
    proteinG: r1(per.proteinG * servings),
    carbsG: r1(per.carbsG * servings),
    fatG: r1(per.fatG * servings),
  };
}
