"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { BarcodeSource, FoodLookupError, getFoodSource, searchFoods, type FoodCandidate } from "@/server/services/food-sources";
import {
  computePortion,
  deleteRecipe,
  logDish,
  logSavedMeal,
  RecipeError,
  saveMealAsRecipe,
  saveRecipe,
  setGroupDeleted,
  type Portion,
} from "@/server/services/recipes";
import { RECIPE_LIMITS } from "@/domain/recipes";
import { getCommonFood } from "@/server/services/common-foods";
import { rateLimit } from "@/server/rate-limit";
import {
  addBarcodeEntry,
  addCandidateEntry,
  addCommonEntry,
  addManualEntry,
  copyMeal,
  createCustomMeal,
  createFood,
  deleteMeal,
  DuplicateMealError,
  NutritionNotFoundError,
  resolveMealTarget,
  setEntryDeleted,
  updateEntryServings,
  upsertTargets,
} from "@/server/services/nutrition";
import { addDays, todayInTz } from "@/domain/dates";
import { isISODate, LIMITS, MIN_LOG_DATE } from "@/domain/nutrition";
import { nowDate } from "@/server/clock";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

const PATH = "/nutrition";
const RECIPES_PATH = "/nutrition/recipes";

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

const id = z.uuid("Invalid id.");

const isoDate = z.string().refine(isISODate, "Enter a valid date.");

/** Required number: rejects empty strings instead of coercing them to 0. */
const num = (label: string, min: number, max: number, opts: { int?: boolean } = {}) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v)) : v),
    (opts.int ? z.number({ error: `Enter ${label}.` }).int(`Use a whole number for ${label}.`) : z.number({ error: `Enter ${label}.` }))
      .min(min, `${cap(label)} must be at least ${min}.`)
      .max(max, `${cap(label)} must be at most ${max.toLocaleString("en-US")}.`),
  );

/** Optional macro: empty means 0. */
const macro = (label: string) =>
  z.preprocess(
    (v) => (v == null || (typeof v === "string" && v.trim() === "") ? 0 : typeof v === "string" ? Number(v) : v),
    z
      .number({ error: `Enter ${label} in grams.` })
      .min(LIMITS.entryMacro.min, `${cap(label)} cannot be negative.`)
      .max(LIMITS.entryMacro.max, `${cap(label)} must be at most ${LIMITS.entryMacro.max} g.`),
  );

const servings = num("servings", LIMITS.servings.min, LIMITS.servings.max);

const mealTarget = z.object({
  date: isoDate,
  mealName: z.string().trim().min(1, "Choose a meal.").max(LIMITS.mealNameMax),
  mealId: id.nullish(),
});

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function invalid(error: z.ZodError): ActionResult<never> {
  const flat = z.flattenError(error);
  const first = flat.formErrors[0] ?? Object.values(flat.fieldErrors).flat()[0];
  return { ok: false, error: (first as string | undefined) ?? "Check the highlighted fields.", fieldErrors: flat.fieldErrors as Record<string, string[] | undefined> };
}

/** Dates must be real and not beyond tomorrow in the user's timezone. */
async function checkDate(userId: string, date: string): Promise<string | null> {
  const { timezone } = await getSettings(userId);
  const latest = addDays(todayInTz(timezone, await nowDate()), 1);
  if (date < MIN_LOG_DATE || date > latest) return "That date is outside the range you can log.";
  return null;
}

function handle(e: unknown): ActionResult<never> {
  if (e instanceof NutritionNotFoundError || e instanceof DuplicateMealError || e instanceof RecipeError) return { ok: false, error: e.message };
  throw e;
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

const searchFor = z.enum(["log", "dish", "meal"]).default("log");

/** `forKind` narrows the list for a recipe editor: "dish" or "meal". */
export async function searchFoodsAction(query: unknown, forKind?: unknown): Promise<ActionResult<FoodCandidate[]>> {
  const user = await requireUser();
  const parsed = z.string().max(80).safeParse(query ?? "");
  if (!parsed.success) return invalid(parsed.error);
  const target = searchFor.safeParse(forKind ?? undefined);
  if (!target.success) return invalid(target.error);
  return { ok: true, data: await searchFoods(user.id, parsed.data, { limit: 25, for: target.data }) };
}

/* ------------------------------------------------------------------ */
/* Entries                                                             */
/* ------------------------------------------------------------------ */

const addFoodSchema = mealTarget.extend({
  sourceId: z.enum(["saved", "barcode", "common", "recipe", "meal"]),
  ref: z.string().min(1).max(200),
  servings,
  /** A common food's or a dish's unit: one of its serving labels or "100 g". Ignored for other sources. */
  unit: z.string().trim().min(1).max(80).optional(),
});

export async function addFoodEntryAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = addFoodSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const dateError = await checkDate(user.id, v.date);
  if (dateError) return { ok: false, error: dateError };
  try {
    if (v.sourceId === "recipe") {
      if (!v.unit) return { ok: false, error: "Pick a portion for this dish." };
      const meal = await resolveMealTarget(user.id, v);
      const { name } = await logDish(user.id, meal, v.ref, v.unit, v.servings);
      revalidatePath(PATH);
      return { ok: true, message: `Added ${name} to ${meal.name}` };
    }
    if (v.sourceId === "meal") {
      // A saved meal logs as saved: each food in its own amount (servings is not used).
      const meal = await resolveMealTarget(user.id, v);
      const { name } = await logSavedMeal(user.id, meal, v.ref);
      revalidatePath(PATH);
      return { ok: true, message: `Added ${name} to ${meal.name}` };
    }
    if (v.sourceId === "common") {
      const food = getCommonFood(v.ref);
      if (!food) throw new NutritionNotFoundError("That food");
      if (!v.unit) return { ok: false, error: "Pick a portion for this food." };
      const meal = await resolveMealTarget(user.id, v);
      await addCommonEntry(user.id, meal, food, v.unit, v.servings);
      revalidatePath(PATH);
      return { ok: true, message: `Added ${food.name} to ${meal.name}` };
    }
    const source = getFoodSource(user.id, v.sourceId);
    // The source re-reads the food for this user; client-sent macros are never used.
    const candidate = source ? await source.resolve(v.ref) : null;
    if (!candidate) throw new NutritionNotFoundError("That food");
    const meal = await resolveMealTarget(user.id, v);
    await addCandidateEntry(user.id, meal, candidate, v.servings);
    revalidatePath(PATH);
    return { ok: true, message: `Added ${candidate.name} to ${meal.name}` };
  } catch (e) {
    return handle(e);
  }
}

const quickAddSchema = mealTarget.extend({
  name: z.string().trim().min(1, "Enter a name.").max(LIMITS.nameMax, `Use at most ${LIMITS.nameMax} characters.`),
  calories: num("calories", LIMITS.entryCalories.min, LIMITS.entryCalories.max),
  proteinG: macro("protein"),
  carbsG: macro("carbs"),
  fatG: macro("fat"),
  saveAsFood: z.boolean().default(false),
  servingLabel: z
    .string()
    .trim()
    .max(LIMITS.servingLabelMax, `Use at most ${LIMITS.servingLabelMax} characters.`)
    .optional()
    .transform((s) => s || "1 serving"),
});

export async function quickAddEntryAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = quickAddSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const dateError = await checkDate(user.id, v.date);
  if (dateError) return { ok: false, error: dateError };
  try {
    const meal = await resolveMealTarget(user.id, v);
    const macros = { calories: v.calories, proteinG: v.proteinG, carbsG: v.carbsG, fatG: v.fatG };
    const foodId = v.saveAsFood ? await createFood(user.id, { ...macros, name: v.name, servingLabel: v.servingLabel }) : null;
    await addManualEntry(user.id, meal, { ...macros, name: v.name, foodId });
    revalidatePath(PATH);
    return { ok: true, message: v.saveAsFood ? `Added ${v.name} and saved it to your foods` : `Added ${v.name} to ${meal.name}` };
  } catch (e) {
    return handle(e);
  }
}

/* ------------------------------------------------------------------ */
/* Barcode                                                             */
/* ------------------------------------------------------------------ */

const barcodeCode = z
  .string()
  .trim()
  .max(40)
  .transform((s) => s.replace(/\D/g, ""))
  .refine((s) => /^\d{8}$|^\d{12,14}$/.test(s), "Enter the 8, 12 or 13 digits under the barcode.");

/**
 * Finds a product by barcode: the user's cached products first, then Open Food Facts. Only a
 * cache miss counts against the limits (12 a minute for everyone, under Open Food Facts' own
 * ceiling, and at most half of that, 6, for one person: X-14).
 */
const BARCODE_SHARED = 12;
const BARCODE_PER_PERSON = BARCODE_SHARED / 2;

export async function lookupBarcodeAction(input: unknown): Promise<ActionResult<FoodCandidate> & { reason?: FoodLookupError["kind"] }> {
  const user = await requireUser();
  const parsed = barcodeCode.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a barcode.", reason: "invalid" };
  const source = new BarcodeSource(user.id);
  try {
    const found = await source.lookupBarcode(parsed.data, {
      beforeFetch: async () => {
        // Everyone shares 12 upstream lookups a minute (Open Food Facts' ceiling). One person gets at
        // most half of that, so a single heavy scanner cannot lock everyone else out (X-14).
        // Cache hits never reach here, so re-scanning known products stays free.
        const mine = await rateLimit(`barcode:${user.id}`, BARCODE_PER_PERSON, 60_000);
        const all = mine.ok ? await rateLimit("barcode:all", BARCODE_SHARED, 60_000) : mine;
        if (!mine.ok || !all.ok) throw new FoodLookupError("rate_limited", `Too many lookups. Try again in ${Math.max(1, Math.ceil((mine.ok ? all : mine).retryAfterSec))} seconds.`);
      },
    });
    return { ok: true, data: found };
  } catch (e) {
    if (e instanceof FoodLookupError) return { ok: false, error: e.message, reason: e.kind };
    throw e;
  }
}

const addBarcodeSchema = mealTarget.extend({
  foodId: id,
  unit: z.enum(["product", "100g"]),
  servings,
});

export async function addBarcodeEntryAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = addBarcodeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const dateError = await checkDate(user.id, v.date);
  if (dateError) return { ok: false, error: dateError };
  try {
    const meal = await resolveMealTarget(user.id, v);
    const { name } = await addBarcodeEntry(user.id, meal, v.foodId, v.unit, v.servings);
    revalidatePath(PATH);
    return { ok: true, message: `Added ${name} to ${meal.name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function updateEntryServingsAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ entryId: id, servings }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await updateEntryServings(user.id, parsed.data.entryId, parsed.data.servings);
    revalidatePath(PATH);
    return { ok: true, message: `Updated ${name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function deleteEntryAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ entryId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await setEntryDeleted(user.id, parsed.data.entryId, true);
    revalidatePath(PATH);
    return { ok: true, message: `Removed ${name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function restoreEntryAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ entryId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await setEntryDeleted(user.id, parsed.data.entryId, false);
    revalidatePath(PATH);
    return { ok: true, message: `Restored ${name}` };
  } catch (e) {
    return handle(e);
  }
}

/* ------------------------------------------------------------------ */
/* Meals                                                               */
/* ------------------------------------------------------------------ */

export async function addMealAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z
    .object({
      date: isoDate,
      name: z.string().trim().min(1, "Enter a meal name.").max(LIMITS.mealNameMax, `Use at most ${LIMITS.mealNameMax} characters.`),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const dateError = await checkDate(user.id, parsed.data.date);
  if (dateError) return { ok: false, error: dateError };
  try {
    const meal = await createCustomMeal(user.id, parsed.data.date, parsed.data.name);
    revalidatePath(PATH);
    return { ok: true, message: `Added ${meal.name}` };
  } catch (e) {
    if (e instanceof DuplicateMealError) return { ok: false, error: e.message, fieldErrors: { name: [e.message] } };
    return handle(e);
  }
}

export async function deleteMealAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ mealId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await deleteMeal(user.id, parsed.data.mealId);
    revalidatePath(PATH);
    return { ok: true, message: `Removed ${name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function copyMealAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = mealTarget.extend({ fromDate: isoDate }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const dateError = await checkDate(user.id, parsed.data.date);
  if (dateError) return { ok: false, error: dateError };
  try {
    const { count, mealName } = await copyMeal(user.id, parsed.data);
    revalidatePath(PATH);
    return { ok: true, message: `Copied ${count} ${count === 1 ? "item" : "items"} into ${mealName}` };
  } catch (e) {
    return handle(e);
  }
}

/* ------------------------------------------------------------------ */
/* Targets                                                             */
/* ------------------------------------------------------------------ */

const targetsSchema = z.object({
  calories: num("calories", LIMITS.targetCalories.min, LIMITS.targetCalories.max, { int: true }),
  proteinG: num("protein", LIMITS.targetProtein.min, LIMITS.targetProtein.max, { int: true }),
  carbsG: num("carbs", LIMITS.targetCarbs.min, LIMITS.targetCarbs.max, { int: true }),
  fatG: num("fat", LIMITS.targetFat.min, LIMITS.targetFat.max, { int: true }),
});

export async function saveTargetsAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = targetsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  await upsertTargets(user.id, parsed.data);
  revalidatePath(PATH);
  return { ok: true, message: "Targets saved" };
}

/* ------------------------------------------------------------------ */
/* Recipes: dishes and saved meals                                     */
/* ------------------------------------------------------------------ */

const recipeKind = z.enum(["dish", "meal"]);
const portionSource = z.enum(["saved", "barcode", "common", "recipe"]);
const unit = z.string().trim().min(1).max(80).nullish();

/** The values of a food picked in a recipe editor, computed on the server; nothing is saved. */
export async function previewItemAction(input: unknown): Promise<ActionResult<Portion>> {
  const user = await requireUser();
  const parsed = z.object({ forKind: recipeKind, sourceId: portionSource, ref: z.string().min(1).max(200), unit, servings }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  if (v.forKind === "dish" && v.sourceId === "recipe") return { ok: false, error: "A dish cannot contain another dish." };
  try {
    return { ok: true, data: await computePortion(user.id, v) };
  } catch (e) {
    return handle(e);
  }
}

const recipeItem = z.object({ id: id.nullish(), sourceId: portionSource.nullish(), ref: z.string().min(1).max(200).nullish(), unit, servings });

const saveRecipeSchema = z
  .object({
    id: id.nullish(),
    kind: recipeKind,
    name: z.string().trim().min(1, "Enter a name.").max(RECIPE_LIMITS.nameMax, `Use at most ${RECIPE_LIMITS.nameMax} characters.`),
    portions: num("portions", RECIPE_LIMITS.portions.min, RECIPE_LIMITS.portions.max).nullish(),
    cookedGrams: z.preprocess(
      (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : typeof v === "string" ? Number(v) : v),
      z
        .number({ error: "Enter the cooked weight in grams." })
        .min(RECIPE_LIMITS.cookedGrams.min, `The cooked weight must be at least ${RECIPE_LIMITS.cookedGrams.min} g.`)
        .max(RECIPE_LIMITS.cookedGrams.max, `The cooked weight must be at most ${RECIPE_LIMITS.cookedGrams.max.toLocaleString("en-US")} g.`)
        .nullable(),
    ),
    items: z.array(recipeItem).min(1, "Add at least one food.").max(RECIPE_LIMITS.items, `Use at most ${RECIPE_LIMITS.items} foods.`),
  })
  .refine((v) => v.kind === "meal" || v.portions != null, { message: "Enter how many portions it makes.", path: ["portions"] });

export async function saveRecipeAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const parsed = saveRecipeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { id: recipeId, name } = await saveRecipe(user.id, parsed.data);
    revalidatePath(RECIPES_PATH);
    return { ok: true, message: `Saved ${name}`, data: { id: recipeId } };
  } catch (e) {
    return handle(e);
  }
}

export async function deleteRecipeAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ recipeId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await deleteRecipe(user.id, parsed.data.recipeId);
    revalidatePath(RECIPES_PATH);
    return { ok: true, message: `Deleted ${name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function saveMealAsRecipeAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const parsed = z
    .object({ mealId: id, name: z.string().trim().min(1, "Enter a name.").max(RECIPE_LIMITS.nameMax, `Use at most ${RECIPE_LIMITS.nameMax} characters.`) })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const r = await saveMealAsRecipe(user.id, parsed.data.mealId, parsed.data.name);
    revalidatePath(RECIPES_PATH);
    return { ok: true, message: `Saved ${r.name} with ${r.count} ${r.count === 1 ? "food" : "foods"}`, data: { id: r.id } };
  } catch (e) {
    return handle(e);
  }
}

export async function deleteGroupAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ groupId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await setGroupDeleted(user.id, parsed.data.groupId, true);
    revalidatePath(PATH);
    return { ok: true, message: `Removed ${name}` };
  } catch (e) {
    return handle(e);
  }
}

export async function restoreGroupAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ groupId: id }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { name } = await setGroupDeleted(user.id, parsed.data.groupId, false);
    revalidatePath(PATH);
    return { ok: true, message: `Restored ${name}` };
  } catch (e) {
    return handle(e);
  }
}
