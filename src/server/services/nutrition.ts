/**
 * Nutrition data access. Every query is scoped by `userId`; IDs that come from the
 * client are only used together with that scope, so another user's row behaves the
 * same as a missing one. Meals and entries are soft-deleted via `deletedAt`.
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { bodyMetrics, foods, meals, nutritionEntries, nutritionTargets } from "@/server/db/schema";
import { addDays } from "@/domain/dates";
import {
  DEFAULT_MEALS,
  isDefaultMeal,
  scaleMacros,
  sumMacros,
  type DayIntake,
  type Macros,
} from "@/domain/nutrition";
import { macrosFor, macrosForServings, type ServingBasis, type ServingUnit } from "@/domain/barcode";
import { commonMacros, gramsForLabel, type CommonFood } from "@/domain/common-foods";
import type { EntrySource, FoodCandidate } from "./food-sources";
import { getCommonFood } from "./common-foods";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type NutritionTargets = Macros & { updatedAt: Date };

export type NutritionEntryView = Macros & {
  id: string;
  name: string;
  servings: number;
  servingLabel: string | null;
  source: EntrySource;
  /** Set on the foods of a logged saved meal: they show together under `groupName`. */
  groupId: string | null;
  groupName: string | null;
  /** What a servings edit recomputes from, so the edit sheet previews exactly what is saved (E-18). */
  basis: ServingBasis;
};

export type MealView = {
  /** Stable key for rendering: the meal id, or `default:<name>` before it exists. */
  key: string;
  id: string | null;
  name: string;
  isDefault: boolean;
  entries: NutritionEntryView[];
  totals: Macros;
  /** Offered when this meal is empty and the previous day's meal of the same name is not. */
  copyFrom: { date: string; entries: number; calories: number } | null;
};

export type NutritionDay = {
  date: string;
  meals: MealView[];
  /** Entries without a meal (not created by this app, but supported by the schema). */
  unassigned: NutritionEntryView[];
  totals: Macros;
  entryCount: number;
};

export type NutritionWeek = {
  start: string;
  end: string;
  days: DayIntake[];
  bodyweight: { date: string; weightKg: number }[];
};

export class NutritionNotFoundError extends Error {
  constructor(what = "That item") {
    super(`${what} was not found.`);
  }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/* ------------------------------------------------------------------ */
/* Targets & bodyweight                                                */
/* ------------------------------------------------------------------ */

export async function getTargets(userId: string): Promise<NutritionTargets | null> {
  const row = (await db.select().from(nutritionTargets).where(eq(nutritionTargets.userId, userId)).limit(1))[0];
  return row ? { calories: row.calories, proteinG: row.proteinG, carbsG: row.carbsG, fatG: row.fatG, updatedAt: row.updatedAt } : null;
}

export async function upsertTargets(userId: string, t: Macros): Promise<void> {
  const values = {
    calories: Math.round(t.calories),
    proteinG: Math.round(t.proteinG),
    carbsG: Math.round(t.carbsG),
    fatG: Math.round(t.fatG),
    updatedAt: new Date(),
  };
  await db
    .insert(nutritionTargets)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: nutritionTargets.userId, set: values });
}

export async function getLatestBodyweight(userId: string): Promise<{ date: string; weightKg: number } | null> {
  const row = (
    await db
      .select({ date: bodyMetrics.date, weightKg: bodyMetrics.weightKg })
      .from(bodyMetrics)
      .where(and(eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt), sql`${bodyMetrics.weightKg} is not null`))
      .orderBy(desc(bodyMetrics.date), desc(bodyMetrics.updatedAt))
      .limit(1)
  )[0];
  return row?.weightKg != null ? { date: row.date, weightKg: row.weightKg } : null;
}

/* ------------------------------------------------------------------ */
/* Day view                                                            */
/* ------------------------------------------------------------------ */

async function loadDays(userId: string, dates: string[]) {
  const mealRows = await db
    .select({ id: meals.id, date: meals.date, name: meals.name, position: meals.position, createdAt: meals.createdAt })
    .from(meals)
    .where(and(eq(meals.userId, userId), inArray(meals.date, dates), isNull(meals.deletedAt)))
    .orderBy(asc(meals.position), asc(meals.createdAt));

  const entryRows = await db
    .select({
      id: nutritionEntries.id,
      mealId: nutritionEntries.mealId,
      date: nutritionEntries.date,
      name: nutritionEntries.name,
      servings: nutritionEntries.servings,
      calories: nutritionEntries.calories,
      proteinG: nutritionEntries.proteinG,
      carbsG: nutritionEntries.carbsG,
      fatG: nutritionEntries.fatG,
      source: nutritionEntries.source,
      groupId: nutritionEntries.groupId,
      groupName: nutritionEntries.groupName,
      servingLabel: foods.servingLabel,
      entryServingLabel: nutritionEntries.servingLabel,
      foodKey: nutritionEntries.foodKey,
      food: {
        source: foods.source,
        calories: foods.calories,
        proteinG: foods.proteinG,
        carbsG: foods.carbsG,
        fatG: foods.fatG,
        productServingLabel: foods.productServingLabel,
        productServingGrams: foods.productServingGrams,
        deletedAt: foods.deletedAt,
      },
    })
    .from(nutritionEntries)
    // Serving label only; the food row is joined on the same owner so nothing leaks.
    .leftJoin(foods, and(eq(foods.id, nutritionEntries.foodId), eq(foods.ownerUserId, userId)))
    .where(and(eq(nutritionEntries.userId, userId), inArray(nutritionEntries.date, dates), isNull(nutritionEntries.deletedAt)))
    .orderBy(asc(nutritionEntries.createdAt));

  return { mealRows, entryRows };
}

export async function getNutritionDay(userId: string, date: string): Promise<NutritionDay> {
  const prev = addDays(date, -1);
  const { mealRows, entryRows } = await loadDays(userId, [date, prev]);

  const liveMealIds = new Set(mealRows.map((m) => m.id));
  const byMeal = new Map<string, NutritionEntryView[]>();
  const unassigned: NutritionEntryView[] = [];
  for (const e of entryRows) {
    const view: NutritionEntryView = {
      id: e.id,
      name: e.name,
      servings: e.servings,
      // A scanned entry carries the serving it was logged in ("1 pot (170 g)"); others use the food's.
      servingLabel: e.entryServingLabel ?? e.servingLabel ?? null,
      calories: e.calories,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
      source: e.source,
      groupId: e.groupId,
      groupName: e.groupName,
      basis: servingBasis(e.food?.source != null && !e.food.deletedAt ? e.food : null, e.foodKey, e.entryServingLabel),
    };
    if (e.mealId && liveMealIds.has(e.mealId)) {
      const list = byMeal.get(e.mealId) ?? [];
      list.push(view);
      byMeal.set(e.mealId, list);
    } else if (!e.mealId && e.date === date) {
      unassigned.push(view);
    }
  }

  const todays = mealRows.filter((m) => m.date === date);
  const yesterdays = mealRows.filter((m) => m.date === prev);

  // Default meals always show, in a fixed order; custom meals follow in creation order.
  const ordered: { id: string | null; name: string; isDefault: boolean }[] = [];
  const used = new Set<string>();
  for (const name of DEFAULT_MEALS) {
    const existing = todays.find((m) => sameName(m.name, name));
    if (existing) used.add(existing.id);
    ordered.push({ id: existing?.id ?? null, name: existing?.name ?? name, isDefault: true });
  }
  for (const m of todays) {
    if (!used.has(m.id)) ordered.push({ id: m.id, name: m.name, isDefault: false });
  }

  const mealViews: MealView[] = ordered.map((m) => {
    const entries = m.id ? byMeal.get(m.id) ?? [] : [];
    let copyFrom: MealView["copyFrom"] = null;
    if (!entries.length) {
      const source = yesterdays.find((y) => sameName(y.name, m.name));
      const sourceEntries = source ? byMeal.get(source.id) ?? [] : [];
      if (sourceEntries.length) {
        copyFrom = { date: prev, entries: sourceEntries.length, calories: Math.round(sumMacros(sourceEntries).calories) };
      }
    }
    return {
      key: m.id ?? `default:${m.name}`,
      id: m.id,
      name: m.name,
      isDefault: m.isDefault,
      entries,
      totals: sumMacros(entries),
      copyFrom,
    };
  });

  const all = [...mealViews.flatMap((m) => m.entries), ...unassigned];
  return { date, meals: mealViews, unassigned, totals: sumMacros(all), entryCount: all.length };
}

/* ------------------------------------------------------------------ */
/* Week view                                                           */
/* ------------------------------------------------------------------ */

export async function getNutritionWeek(userId: string, end: string, days = 7): Promise<NutritionWeek> {
  const start = addDays(end, -(days - 1));
  const rows = await db
    .select({
      date: nutritionEntries.date,
      n: sql<number>`count(*)`,
      calories: sql<number>`coalesce(sum(${nutritionEntries.calories}), 0)`,
      proteinG: sql<number>`coalesce(sum(${nutritionEntries.proteinG}), 0)`,
      carbsG: sql<number>`coalesce(sum(${nutritionEntries.carbsG}), 0)`,
      fatG: sql<number>`coalesce(sum(${nutritionEntries.fatG}), 0)`,
    })
    .from(nutritionEntries)
    .leftJoin(meals, eq(meals.id, nutritionEntries.mealId))
    .where(
      and(
        eq(nutritionEntries.userId, userId),
        gte(nutritionEntries.date, start),
        lte(nutritionEntries.date, end),
        isNull(nutritionEntries.deletedAt),
        // Entries in a removed meal do not count.
        sql`(${nutritionEntries.mealId} is null or (${meals.userId} = ${userId} and ${meals.deletedAt} is null))`,
      ),
    )
    .groupBy(nutritionEntries.date);
  const byDate = new Map(rows.map((r) => [r.date, r]));

  const out: DayIntake[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const r = byDate.get(d);
    out.push({
      date: d,
      logged: !!r && Number(r.n) > 0,
      calories: Number(r?.calories ?? 0),
      proteinG: Number(r?.proteinG ?? 0),
      carbsG: Number(r?.carbsG ?? 0),
      fatG: Number(r?.fatG ?? 0),
    });
  }

  const bw = await db
    .select({ date: bodyMetrics.date, weightKg: bodyMetrics.weightKg })
    .from(bodyMetrics)
    .where(
      and(
        eq(bodyMetrics.userId, userId),
        gte(bodyMetrics.date, start),
        lte(bodyMetrics.date, end),
        isNull(bodyMetrics.deletedAt),
        sql`${bodyMetrics.weightKg} is not null`,
      ),
    )
    .orderBy(asc(bodyMetrics.date), desc(bodyMetrics.updatedAt));
  const seen = new Set<string>();
  const bodyweight: NutritionWeek["bodyweight"] = [];
  for (const r of bw) {
    if (seen.has(r.date) || r.weightKg == null) continue;
    seen.add(r.date);
    bodyweight.push({ date: r.date, weightKg: r.weightKg });
  }

  return { start, end, days: out, bodyweight };
}

/* ------------------------------------------------------------------ */
/* Meals                                                               */
/* ------------------------------------------------------------------ */

export async function getOwnedMeal(userId: string, mealId: string) {
  return (
    await db
      .select()
      .from(meals)
      .where(and(eq(meals.id, mealId), eq(meals.userId, userId), isNull(meals.deletedAt)))
      .limit(1)
  )[0] ?? null;
}

async function findMealByName(userId: string, date: string, name: string) {
  const rows = await db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, userId), eq(meals.date, date), isNull(meals.deletedAt)))
    .orderBy(asc(meals.position), asc(meals.createdAt));
  return { match: rows.find((m) => sameName(m.name, name)) ?? null, count: rows.length };
}

function defaultPosition(name: string): number {
  const i = DEFAULT_MEALS.findIndex((m) => sameName(m, name));
  return i >= 0 ? i : -1;
}

/** Returns the user's meal for (date, name), creating it if needed. */
export async function ensureMeal(userId: string, date: string, name: string) {
  const { match, count } = await findMealByName(userId, date, name);
  if (match) return match;
  const canonical = DEFAULT_MEALS.find((m) => sameName(m, name)) ?? name.trim();
  const pos = defaultPosition(canonical);
  const row = {
    id: crypto.randomUUID(),
    userId,
    date,
    name: canonical,
    position: pos >= 0 ? pos : DEFAULT_MEALS.length + count,
  };
  await db.insert(meals).values(row);
  return (await getOwnedMeal(userId, row.id))!;
}

/** Resolve the meal an entry goes into: an owned meal id, or a name to create lazily. */
export async function resolveMealTarget(userId: string, target: { mealId?: string | null; date: string; mealName: string }) {
  if (target.mealId) {
    const meal = await getOwnedMeal(userId, target.mealId);
    if (!meal) throw new NutritionNotFoundError("That meal");
    return meal;
  }
  return ensureMeal(userId, target.date, target.mealName);
}

export class DuplicateMealError extends Error {
  constructor(name: string) {
    super(`There is already a meal called ${name} on this day.`);
  }
}

export async function createCustomMeal(userId: string, date: string, name: string) {
  const { match } = await findMealByName(userId, date, name);
  if (match || isDefaultMeal(name)) throw new DuplicateMealError(match?.name ?? name.trim());
  return ensureMeal(userId, date, name);
}

/** Soft-deletes a meal and its entries together so totals never count orphans. */
export async function deleteMeal(userId: string, mealId: string): Promise<{ date: string; name: string }> {
  const meal = await getOwnedMeal(userId, mealId);
  if (!meal) throw new NutritionNotFoundError("That meal");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(nutritionEntries)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(nutritionEntries.mealId, meal.id), eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt)));
    await tx.update(meals).set({ deletedAt: now }).where(and(eq(meals.id, meal.id), eq(meals.userId, userId)));
  });
  return { date: meal.date, name: meal.name };
}

/** Copies the entries of the same-named meal on `fromDate` into the meal on `date`. */
export async function copyMeal(userId: string, input: { date: string; fromDate: string; mealName: string; mealId?: string | null }) {
  const from = await findMealByName(userId, input.fromDate, input.mealName);
  if (!from.match) throw new NutritionNotFoundError("That meal");
  const source = await db
    .select()
    .from(nutritionEntries)
    .where(and(eq(nutritionEntries.mealId, from.match.id), eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt)))
    .orderBy(asc(nutritionEntries.createdAt));
  if (!source.length) throw new NutritionNotFoundError("Entries for that meal");

  const target = await resolveMealTarget(userId, { mealId: input.mealId, date: input.date, mealName: input.mealName });
  const now = Date.now();
  // A logged saved meal stays a group in the copy, under a new group id of its own.
  const groups = new Map<string, string>();
  const groupFor = (g: string | null) => {
    if (!g) return null;
    if (!groups.has(g)) groups.set(g, crypto.randomUUID());
    return groups.get(g)!;
  };
  await db.insert(nutritionEntries).values(
    source.map((e, i) => ({
      id: crypto.randomUUID(),
      userId,
      mealId: target.id,
      foodId: e.foodId,
      foodKey: e.foodKey,
      recipeId: e.recipeId,
      groupId: groupFor(e.groupId),
      groupName: e.groupName,
      groupRecipeId: e.groupRecipeId,
      date: target.date,
      name: e.name,
      servings: e.servings,
      servingLabel: e.servingLabel,
      calories: e.calories,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
      source: e.source,
      // Keep the original order within the meal.
      createdAt: new Date(now + i),
      updatedAt: new Date(now + i),
    })),
  );
  return { count: source.length, mealName: target.name };
}

/* ------------------------------------------------------------------ */
/* Entries                                                             */
/* ------------------------------------------------------------------ */

async function getOwnedEntry(userId: string, entryId: string, opts: { includeDeleted?: boolean } = {}) {
  return (
    await db
      .select()
      .from(nutritionEntries)
      .where(and(eq(nutritionEntries.id, entryId), eq(nutritionEntries.userId, userId), opts.includeDeleted ? undefined : isNull(nutritionEntries.deletedAt)))
      .limit(1)
  )[0] ?? null;
}

type MealRow = NonNullable<Awaited<ReturnType<typeof getOwnedMeal>>>;

async function insertEntry(
  userId: string,
  meal: MealRow,
  values: Macros & { name: string; servings: number; foodId: string | null; foodKey?: string | null; source: EntrySource; servingLabel?: string | null },
) {
  const id = crypto.randomUUID();
  await db.insert(nutritionEntries).values({
    id,
    userId,
    mealId: meal.id,
    // The date always comes from the owned meal, never from the client.
    date: meal.date,
    name: values.name,
    servings: values.servings,
    servingLabel: values.servingLabel ?? null,
    calories: values.calories,
    proteinG: values.proteinG,
    carbsG: values.carbsG,
    fatG: values.fatG,
    foodId: values.foodId,
    foodKey: values.foodKey ?? null,
    source: values.source,
  });
  return id;
}

/** Logs a candidate that was resolved server-side by its `FoodSource`. */
export async function addCandidateEntry(userId: string, meal: MealRow, candidate: FoodCandidate, servings: number) {
  const totals = scaleMacros(candidate, servings);
  return insertEntry(userId, meal, {
    ...totals,
    name: candidate.name,
    servings,
    foodId: candidate.foodId,
    source: candidate.entrySource,
  });
}

/**
 * Logs a scanned product (stored per 100 g) in the chosen unit: the maker's serving or 100 g.
 * The macros are computed here from the stored product, never taken from the client.
 */
export async function addBarcodeEntry(userId: string, meal: MealRow, foodId: string, unit: ServingUnit, servings: number) {
  const food = (
    await db
      .select()
      .from(foods)
      .where(and(eq(foods.id, foodId), eq(foods.ownerUserId, userId), eq(foods.source, "barcode"), isNull(foods.deletedAt)))
      .limit(1)
  )[0];
  if (!food) throw new NutritionNotFoundError("That product");
  const grams = unit === "product" ? food.productServingGrams : 100;
  const servingLabel = unit === "product" ? food.productServingLabel : "100 g";
  if (!grams || !servingLabel) throw new NutritionNotFoundError("That product's serving size");
  const totals = macrosFor(food, grams, servings);
  const id = await insertEntry(userId, meal, { ...totals, name: food.name, servings, servingLabel, foodId: food.id, source: "barcode" });
  return { id, name: food.name, servingLabel };
}

/**
 * Logs a built-in common food in one of its portions: a serving label it offers
 * ("1 large egg (50 g)") or "100 g". The macros come from the catalogue, never from the client.
 */
export async function addCommonEntry(userId: string, meal: MealRow, food: CommonFood, unit: string, servings: number) {
  const grams = gramsForLabel(food, unit);
  if (grams == null) throw new NutritionNotFoundError("That portion");
  const totals = commonMacros(food, grams, servings);
  const id = await insertEntry(userId, meal, { ...totals, name: food.name, servings, servingLabel: unit, foodId: null, foodKey: food.key, source: "common" });
  return { id, name: food.name };
}

export async function addManualEntry(userId: string, meal: MealRow, input: Macros & { name: string; foodId?: string | null }) {
  return insertEntry(userId, meal, {
    calories: input.calories,
    proteinG: input.proteinG,
    carbsG: input.carbsG,
    fatG: input.fatG,
    name: input.name,
    servings: 1,
    foodId: input.foodId ?? null,
    source: "manual",
  });
}

export async function createFood(userId: string, input: Macros & { name: string; servingLabel: string }) {
  const id = crypto.randomUUID();
  await db.insert(foods).values({
    id,
    ownerUserId: userId,
    name: input.name,
    servingLabel: input.servingLabel,
    calories: input.calories,
    proteinG: input.proteinG,
    carbsG: input.carbsG,
    fatG: input.fatG,
    source: "manual",
  });
  return id;
}

export async function updateEntryServings(userId: string, entryId: string, servings: number) {
  const entry = await getOwnedEntry(userId, entryId);
  if (!entry) throw new NutritionNotFoundError("That entry");
  // Recompute from the saved food or catalogue entry when it still exists, so repeated edits never
  // drift and 1 pot edited to 2 pots equals 2 pots logged at once (S-32); otherwise rescale the
  // entry's own snapshot. The edit sheet previews with the same basis (E-18).
  const food = entry.foodId
    ? (await db
        .select()
        .from(foods)
        .where(and(eq(foods.id, entry.foodId), eq(foods.ownerUserId, userId), isNull(foods.deletedAt)))
        .limit(1))[0]
    : undefined;
  const next = macrosForServings(entry, servingBasis(food ?? null, entry.foodKey, entry.servingLabel), servings);
  await db
    .update(nutritionEntries)
    .set({ ...next, servings, updatedAt: new Date() })
    .where(and(eq(nutritionEntries.id, entry.id), eq(nutritionEntries.userId, userId)));
  return { name: entry.name };
}

type BasisFood = Macros & Pick<typeof foods.$inferSelect, "source" | "productServingLabel" | "productServingGrams">;

/**
 * What an entry's servings are recomputed from (shared by the save and the edit sheet's preview, E-18).
 * A common food uses the catalogue in the portion it was logged in; if a data refresh dropped that
 * portion, the entry's own snapshot is rescaled instead. A live saved food logged in its own serving
 * scales per serving. A scanned product logged in "100 g" or its maker's serving ("1 pot (170 g)") is
 * recomputed from the per-100 g row and the grams that serving stands for (S-32).
 */
function servingBasis(food: BasisFood | null, foodKey: string | null, entryLabel: string | null): ServingBasis {
  const common = foodKey ? getCommonFood(foodKey) : null;
  const commonGrams = common && entryLabel ? gramsForLabel(common, entryLabel) : null;
  if (common && commonGrams != null) return { per100: common.per100, grams: commonGrams };
  if (!food) return null;
  const macros = { calories: food.calories, proteinG: food.proteinG, carbsG: food.carbsG, fatG: food.fatG };
  if (!entryLabel) return { perServing: macros };
  const grams = servingGrams(food, entryLabel);
  return grams ? { per100: macros, grams } : null;
}

/** The grams a scanned product's entry label stands for: the maker's serving or 100 g; null for any other label. */
function servingGrams(food: BasisFood, label: string): number | null {
  if (food.source !== "barcode") return null;
  if (label === "100 g") return 100;
  if (food.productServingLabel && label === food.productServingLabel && food.productServingGrams) return food.productServingGrams;
  return null;
}

export async function setEntryDeleted(userId: string, entryId: string, deleted: boolean) {
  const entry = await getOwnedEntry(userId, entryId, { includeDeleted: true });
  if (!entry) throw new NutritionNotFoundError("That entry");
  if (!deleted && entry.mealId) {
    // Restoring into a removed meal would hide it again; refuse instead.
    const meal = await getOwnedMeal(userId, entry.mealId);
    if (!meal) throw new NutritionNotFoundError("That meal");
  }
  const now = new Date();
  await db
    .update(nutritionEntries)
    .set({ deletedAt: deleted ? now : null, updatedAt: now })
    .where(and(eq(nutritionEntries.id, entry.id), eq(nutritionEntries.userId, userId)));
  return { name: entry.name };
}
