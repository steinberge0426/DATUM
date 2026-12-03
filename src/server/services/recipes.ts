/**
 * Recipes: batch-cooked dishes and saved meals (docs/RECIPES.md).
 *
 * - A dish is a list of foods cooked together that makes N portions (and, optionally, weighs
 *   so many grams cooked). It logs as one entry ("1 portion (350 g)" or "100 g"), source "recipe".
 * - A saved meal is a list of foods eaten together. Logging it writes one entry per food, all
 *   sharing a `group_id` with the meal's name, so each can be edited or removed for that day
 *   alone. The saved meal itself is never touched by a day's edits.
 *
 * Every amount is computed here from the food's source (a saved food, a scanned product, the
 * common-food catalogue or a dish); numbers from the client are never stored. Items keep a
 * snapshot of their values, and entries are snapshots too: editing a recipe changes later logs,
 * never days already logged.
 */
import "server-only";
import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import { db } from "@/server/db";
import { foods, meals, nutritionEntries, recipeItems, recipes } from "@/server/db/schema";
import { macrosFor } from "@/domain/barcode";
import { commonMacros, gramsForLabel, GRAMS_UNIT } from "@/domain/common-foods";
import { rescaleEntry, scaleMacros, type Macros } from "@/domain/nutrition";
import { dishMacros, RECIPE_LIMITS, type RecipeKind } from "@/domain/recipes";
import { getCommonFood } from "./common-foods";
import { getOwnedRecipe, type RecipeItemRow, type RecipeWithItems } from "./recipe-store";
import { getOwnedMeal, NutritionNotFoundError } from "./nutrition";

export class RecipeError extends Error {}

/** Where a recipe item, or a food picked for one, comes from. */
export type PortionSourceId = "saved" | "barcode" | "common" | "recipe";
export type ItemSource = RecipeItemRow["source"];

export type PortionInput = { sourceId: PortionSourceId; ref: string; unit?: string | null; servings: number };

/** Everything an item or an entry stores about one food in one amount. */
export type Portion = Macros & {
  name: string;
  servings: number;
  servingLabel: string | null;
  source: ItemSource;
  foodId: string | null;
  foodKey: string | null;
  dishId: string | null;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const rounded = (m: Macros): Macros => ({ calories: Math.round(m.calories), proteinG: r1(m.proteinG), carbsG: r1(m.carbsG), fatG: r1(m.fatG) });

async function ownedFood(userId: string, id: string, barcodeOnly = false) {
  return (
    await db
      .select()
      .from(foods)
      .where(and(eq(foods.id, id), eq(foods.ownerUserId, userId), isNull(foods.deletedAt), barcodeOnly ? eq(foods.source, "barcode") : undefined))
      .limit(1)
  )[0];
}

/**
 * The values of one food in one amount, from its source, for this user only.
 * Units: a saved food logs in its own serving (no unit); a scanned product in "100 g" or its own
 * serving label; a common food in one of its serving labels or "100 g"; a dish in its portion
 * label or, when its cooked weight is known, "100 g". Throws `NutritionNotFoundError` for a food
 * that is missing or not this user's, and `RecipeError` for an amount it cannot be logged in.
 */
export async function computePortion(userId: string, input: PortionInput): Promise<Portion> {
  const servings = input.servings;
  const base = { servings, foodId: null, foodKey: null, dishId: null };
  switch (input.sourceId) {
    case "saved": {
      const food = await ownedFood(userId, input.ref);
      if (!food) throw new NutritionNotFoundError("That food");
      if (food.source === "barcode") return computePortion(userId, { ...input, sourceId: "barcode" });
      return { ...base, ...rounded(scaleMacros(food, servings)), name: food.name, servingLabel: food.servingLabel, source: "food", foodId: food.id };
    }
    case "barcode": {
      const food = await ownedFood(userId, input.ref, true);
      if (!food) throw new NutritionNotFoundError("That product");
      const unit = input.unit ?? GRAMS_UNIT;
      const grams = unit === GRAMS_UNIT ? 100 : unit === food.productServingLabel ? food.productServingGrams : null;
      if (!grams) throw new RecipeError("Pick a portion for this food.");
      return { ...base, ...macrosFor(food, grams, servings), name: food.name, servingLabel: unit, source: "barcode", foodId: food.id };
    }
    case "common": {
      const food = getCommonFood(input.ref);
      if (!food) throw new NutritionNotFoundError("That food");
      if (!input.unit) throw new RecipeError("Pick a portion for this food.");
      const grams = gramsForLabel(food, input.unit);
      if (grams == null) throw new RecipeError("Pick a portion for this food.");
      return { ...base, ...commonMacros(food, grams, servings), name: food.name, servingLabel: input.unit, source: "common", foodKey: food.key };
    }
    case "recipe": {
      const dish = await getOwnedRecipe(userId, input.ref, "dish");
      if (!dish) throw new NutritionNotFoundError("That dish");
      const unit = input.unit ?? "";
      const m = dishMacros(dish.totals, dish.portions ?? 1, dish.cookedGrams, unit, servings);
      if (!m) throw new RecipeError("Pick a portion for this dish.");
      return { ...base, ...m, name: dish.name, servingLabel: unit, source: "recipe", dishId: dish.id };
    }
  }
}

/** An item's values now: recomputed from its source when that still exists, else its own snapshot rescaled. */
async function refreshItem(userId: string, item: RecipeItemRow, servings = item.servings): Promise<Portion> {
  const ref =
    item.source === "common" && item.foodKey
      ? { sourceId: "common" as const, ref: item.foodKey }
      : item.source === "recipe" && item.dishId
        ? { sourceId: "recipe" as const, ref: item.dishId }
        : (item.source === "food" || item.source === "barcode") && item.foodId
          ? { sourceId: item.source === "food" ? ("saved" as const) : ("barcode" as const), ref: item.foodId }
          : null;
  if (ref) {
    try {
      return await computePortion(userId, { ...ref, unit: item.servingLabel, servings });
    } catch (e) {
      if (!(e instanceof NutritionNotFoundError || e instanceof RecipeError)) throw e;
    }
  }
  return {
    ...rounded(rescaleEntry(item, item.servings, servings)),
    name: item.name,
    servings,
    servingLabel: item.servingLabel,
    source: item.source,
    foodId: item.foodId,
    foodKey: item.foodKey,
    dishId: item.dishId,
  };
}

/* ------------------------------------------------------------------ */
/* Saving                                                              */
/* ------------------------------------------------------------------ */

export type SaveItemInput = { id?: string | null; sourceId?: PortionSourceId | null; ref?: string | null; unit?: string | null; servings: number };

export type SaveRecipeInput = {
  id?: string | null;
  kind: RecipeKind;
  name: string;
  portions?: number | null;
  cookedGrams?: number | null;
  items: SaveItemInput[];
};

/**
 * Creates or replaces a recipe. Items keep their id when they come back with one (their amount
 * may change); new items name a source and are computed from it. Items not sent are removed.
 * A dish cannot contain a dish; nothing can contain a saved meal (there is no source for one).
 */
export async function saveRecipe(userId: string, input: SaveRecipeInput): Promise<{ id: string; name: string }> {
  const existing = input.id ? await getOwnedRecipe(userId, input.id) : null;
  if (input.id && !existing) throw new NutritionNotFoundError("That recipe");
  if (existing && existing.kind !== input.kind) throw new RecipeError("A dish cannot become a saved meal, or the other way round.");
  if (!input.items.length) throw new RecipeError("Add at least one food.");
  if (input.items.length > RECIPE_LIMITS.items) throw new RecipeError(`Use at most ${RECIPE_LIMITS.items} foods.`);

  const kept = new Map((existing?.items ?? []).map((i) => [i.id, i]));
  const portions: Portion[] = [];
  for (const it of input.items) {
    if (it.id) {
      const old = kept.get(it.id);
      if (!old) throw new NutritionNotFoundError("That food in the recipe");
      if (input.kind === "dish" && old.source === "recipe") throw new RecipeError("A dish cannot contain another dish.");
      portions.push(await refreshItem(userId, old, it.servings));
      continue;
    }
    if (!it.sourceId || !it.ref) throw new RecipeError("Pick a food.");
    if (input.kind === "dish" && it.sourceId === "recipe") throw new RecipeError("A dish cannot contain another dish.");
    portions.push(await computePortion(userId, { sourceId: it.sourceId, ref: it.ref, unit: it.unit, servings: it.servings }));
  }

  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date();
  const values = {
    name: input.name.trim(),
    portions: input.kind === "dish" ? (input.portions ?? 1) : null,
    cookedGrams: input.kind === "dish" ? (input.cookedGrams ?? null) : null,
  };
  await db.transaction(async (tx) => {
    if (existing) {
      await tx.update(recipes).set({ ...values, updatedAt: now }).where(and(eq(recipes.id, id), eq(recipes.ownerUserId, userId)));
      await tx.delete(recipeItems).where(eq(recipeItems.recipeId, id));
    } else {
      await tx.insert(recipes).values({ id, ownerUserId: userId, kind: input.kind, ...values });
    }
    await tx.insert(recipeItems).values(portions.map((p, position) => ({ id: crypto.randomUUID(), recipeId: id, position, ...p })));
  });
  return { id, name: values.name };
}

export async function deleteRecipe(userId: string, recipeId: string): Promise<{ name: string }> {
  const r = await getOwnedRecipe(userId, recipeId);
  if (!r) throw new NutritionNotFoundError("That recipe");
  await db.update(recipes).set({ deletedAt: new Date() }).where(and(eq(recipes.id, r.id), eq(recipes.ownerUserId, userId)));
  return { name: r.name };
}

/** Saves the foods logged in a meal as a new saved meal, with each entry's values as they are. */
export async function saveMealAsRecipe(userId: string, mealId: string, name: string): Promise<{ id: string; name: string; count: number }> {
  const meal = await getOwnedMeal(userId, mealId);
  if (!meal) throw new NutritionNotFoundError("That meal");
  const rows = await db
    .select({ e: nutritionEntries, foodLabel: foods.servingLabel })
    .from(nutritionEntries)
    .leftJoin(foods, and(eq(foods.id, nutritionEntries.foodId), eq(foods.ownerUserId, userId)))
    .where(and(eq(nutritionEntries.mealId, meal.id), eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt)))
    .orderBy(asc(nutritionEntries.createdAt));
  if (!rows.length) throw new RecipeError("This meal has nothing logged yet.");
  if (rows.length > RECIPE_LIMITS.items) throw new RecipeError(`A saved meal holds at most ${RECIPE_LIMITS.items} foods.`);
  const id = crypto.randomUUID();
  const itemSource = (s: string): ItemSource => (s === "food" || s === "barcode" || s === "common" || s === "recipe" ? s : "manual");
  await db.transaction(async (tx) => {
    await tx.insert(recipes).values({ id, ownerUserId: userId, kind: "meal", name: name.trim() });
    await tx.insert(recipeItems).values(
      rows.map(({ e, foodLabel }, position) => ({
        id: crypto.randomUUID(),
        recipeId: id,
        position,
        name: e.name,
        servings: e.servings,
        servingLabel: e.servingLabel ?? foodLabel ?? null,
        calories: e.calories,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        source: itemSource(e.source),
        foodId: e.foodId,
        foodKey: e.foodKey,
        dishId: e.recipeId,
      })),
    );
  });
  return { id, name: name.trim(), count: rows.length };
}

/* ------------------------------------------------------------------ */
/* Logging                                                             */
/* ------------------------------------------------------------------ */

type MealRow = NonNullable<Awaited<ReturnType<typeof getOwnedMeal>>>;

function entryValues(userId: string, meal: MealRow, p: Portion, at: Date) {
  return {
    id: crypto.randomUUID(),
    userId,
    mealId: meal.id,
    date: meal.date,
    name: p.name,
    servings: p.servings,
    servingLabel: p.servingLabel,
    calories: p.calories,
    proteinG: p.proteinG,
    carbsG: p.carbsG,
    fatG: p.fatG,
    foodId: p.foodId,
    foodKey: p.foodKey,
    recipeId: p.dishId,
    source: p.source,
    createdAt: at,
    updatedAt: at,
  };
}

/** Logs a dish as one entry in one of its units. */
export async function logDish(userId: string, meal: MealRow, dishId: string, unit: string, servings: number) {
  const p = await computePortion(userId, { sourceId: "recipe", ref: dishId, unit, servings });
  await db.insert(nutritionEntries).values(entryValues(userId, meal, p, new Date()));
  return { name: p.name };
}

/** Logs a saved meal: one entry per food, grouped under the meal's name. */
export async function logSavedMeal(userId: string, meal: MealRow, recipeId: string) {
  const r: RecipeWithItems | null = await getOwnedRecipe(userId, recipeId, "meal");
  if (!r) throw new NutritionNotFoundError("That saved meal");
  if (!r.items.length) throw new RecipeError("That saved meal has no foods.");
  const groupId = crypto.randomUUID();
  const now = Date.now();
  const portions = [];
  for (const item of r.items) portions.push(await refreshItem(userId, item));
  await db.insert(nutritionEntries).values(
    portions.map((p, i) => ({ ...entryValues(userId, meal, p, new Date(now + i)), groupId, groupName: r.name, groupRecipeId: r.id })),
  );
  return { name: r.name, count: portions.length, groupId };
}

/**
 * Removes (or brings back) a logged saved meal's foods together. Undo restores only the foods
 * removed with the group, not one removed on its own before.
 */
export async function setGroupDeleted(userId: string, groupId: string, deleted: boolean): Promise<{ name: string }> {
  const owned = and(eq(nutritionEntries.userId, userId), eq(nutritionEntries.groupId, groupId));
  const rows = await db.select({ mealId: nutritionEntries.mealId, groupName: nutritionEntries.groupName, deletedAt: nutritionEntries.deletedAt }).from(nutritionEntries).where(owned);
  if (!rows.length) throw new NutritionNotFoundError("That meal");
  const name = rows[0].groupName ?? "Saved meal";
  const now = new Date();
  if (deleted) {
    if (!rows.some((r) => !r.deletedAt)) throw new NutritionNotFoundError("That meal");
    await db.update(nutritionEntries).set({ deletedAt: now, updatedAt: now }).where(and(owned, isNull(nutritionEntries.deletedAt)));
    return { name };
  }
  const mealIds = [...new Set(rows.map((r) => r.mealId).filter((m): m is string => !!m))];
  const live = mealIds.length ? await db.select({ id: meals.id }).from(meals).where(and(inArray(meals.id, mealIds), eq(meals.userId, userId), isNull(meals.deletedAt))) : [];
  if (live.length !== mealIds.length) throw new NutritionNotFoundError("That meal");
  const last = (await db.select({ at: max(nutritionEntries.deletedAt) }).from(nutritionEntries).where(owned))[0]?.at;
  if (!last) return { name };
  await db.update(nutritionEntries).set({ deletedAt: null, updatedAt: now }).where(and(owned, eq(nutritionEntries.deletedAt, last)));
  return { name };
}
