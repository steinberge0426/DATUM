/**
 * Common foods: the built-in USDA catalogue (see docs/COMMON-FOODS.md). Pure functions only; the
 * server loads the data file (`src/server/data/common-foods.json`) and passes the foods in.
 *
 * Values are per 100 g. A logged entry is stored as N x one serving label: either a household
 * serving with its weight ("1 large egg (50 g)") or `GRAMS_UNIT` ("100 g"), the same unit a
 * scanned product uses, so the grams behind any entry can always be recovered from its label.
 */
import { macrosFor } from "./barcode";
import type { Macros } from "./nutrition";
import { formatNumber } from "./units";

export type CommonServing = { label: string; grams: number; from?: "usda" | "unit" | "typical" };

export type CommonFood = {
  key: string;
  name: string;
  group: string;
  state: "raw" | "cooked" | null;
  aliases: string[];
  per100: Macros & { fibreG: number | null };
  servings: CommonServing[];
  source: { dataset: string; fdcId: number; description: string };
};

/** The credit USDA asks for, shown on a common food's screen. */
export const COMMON_FOODS_CREDIT = "Values from USDA FoodData Central";

/** The grams unit: an entry of N x "100 g" is N x 100 grams. */
export const GRAMS_UNIT = "100 g";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "1 large egg (50 g)". */
export function commonServingLabel(s: Pick<CommonServing, "label" | "grams">): string {
  return `${s.label} (${formatNumber(round1(s.grams), 1)} g)`;
}

/** The grams one serving label stands for, or null when the label is not one of this food's. */
export function gramsForLabel(food: Pick<CommonFood, "servings">, label: string): number | null {
  if (label === GRAMS_UNIT) return 100;
  const hit = food.servings.find((s) => commonServingLabel(s) === label);
  return hit ? hit.grams : null;
}

/** Per-100 g values scaled to `servings` x `grams` (whole kcal, macros to 0.1 g, as scanned products). */
export function commonMacros(food: { per100: Macros }, grams: number, servings: number): Macros {
  return macrosFor(food.per100, grams, servings);
}

/** How an entry's amount reads in the meal list: "200 g" for the grams unit, else "3 × 1 large egg (50 g)". */
export function displayServing(servings: number, label: string | null): string {
  if (label === GRAMS_UNIT) return `${formatNumber(round1(servings * 100), 1)} g`;
  return `${formatNumber(servings, 2)} × ${label ?? "serving"}`;
}

/** A serving label without its weight, for tight columns: "1 large egg (50 g)" -> "1 large egg", "100 g" stays. */
export function shortServing(servings: number, label: string | null): string {
  if (label === GRAMS_UNIT) return displayServing(servings, label);
  const short = label ? label.replace(/\s*\([\d.,]+\s*(?:g|ml)\)$/i, "") || label : label;
  // A dish's portion reads "1 portion", "1.5 portions" rather than "1 × 1 portion".
  if (short === "1 portion") return `${formatNumber(servings, 2)} ${servings === 1 ? "portion" : "portions"}`;
  return displayServing(servings, short);
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

/** Lower case, accents dropped, anything but letters, digits and % turned into spaces. */
export function normalizeQuery(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();
}

const words = (s: string) => normalizeQuery(s).split(" ").filter(Boolean);

/** A query word and its singular forms ("eggs" -> egg, "tomatoes" -> tomato). */
function forms(w: string): string[] {
  const out = [w];
  if (w.length > 3 && w.endsWith("s")) out.push(w.slice(0, -1));
  if (w.length > 4 && w.endsWith("es")) out.push(w.slice(0, -2));
  return out;
}

const everyWordStarts = (query: string[][], target: string[]) => query.every((fs) => fs.some((f) => target.some((t) => t.startsWith(f))));

/**
 * Catalogue matches for a query, best first:
 * 4 the name starts with the query; 3 every query word starts a word of the name;
 * 2 every query word starts a word of the name or an alias; 1 the name contains the query.
 * Ties keep the catalogue's order, which lists the everyday choice first (raw before cooked).
 */
export function searchCommonFoods<T extends Pick<CommonFood, "name" | "aliases">>(query: string, foods: readonly T[], limit = 25): T[] {
  const q = normalizeQuery(query.slice(0, 80));
  if (!q) return [];
  const qWords = q.split(" ").map(forms);
  const scored: { food: T; score: number; i: number }[] = [];
  foods.forEach((food, i) => {
    const name = normalizeQuery(food.name);
    const nameWords = name.split(" ");
    let score = 0;
    if (name.startsWith(q)) score = 4;
    else if (everyWordStarts(qWords, nameWords)) score = 3;
    else if (everyWordStarts(qWords, [...nameWords, ...food.aliases.flatMap(words)])) score = 2;
    else if (name.includes(q)) score = 1;
    if (score) scored.push({ food, score, i });
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, Math.max(1, limit)).map((s) => s.food);
}
