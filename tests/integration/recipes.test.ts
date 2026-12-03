/**
 * Recipes end to end: dishes (per portion and per gram), saved meals logged as a group, the rule
 * that a day's edits never change the saved meal (and editing a recipe never changes past days),
 * copying, removing a group with undo, saving a logged meal, search, and ownership.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, makeUser } from "./helpers";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/auth/dal", () => ({ requireUser: async () => ({ id: session.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

let env: Awaited<ReturnType<typeof setupDb>>;
let me: { id: string };
let other: { id: string };
let today: string;
let dishId = "";
let mealId = "";

beforeAll(async () => {
  env = await setupDb();
  me = await makeUser("recipes@example.com");
  other = await makeUser("recipes-other@example.com");
  const { todayInTz } = await import("@/domain/dates");
  today = todayInTz("UTC");
  session.userId = me.id;
});
afterAll(() => env.cleanup());

const as = (userId: string) => {
  session.userId = userId;
};
const target = (mealName = "Lunch", date = today) => ({ date, mealName, mealId: null });

async function actions() {
  return import("@/app/(app)/nutrition/actions");
}
async function entriesOf(userId: string, date = today) {
  const S = await import("@/server/db/schema");
  return env.db
    .select()
    .from(S.nutritionEntries)
    .where(and(eq(S.nutritionEntries.userId, userId), eq(S.nutritionEntries.date, date)))
    .orderBy(S.nutritionEntries.createdAt);
}
async function recipe(id: string) {
  const { getOwnedRecipe } = await import("@/server/services/recipe-store");
  return getOwnedRecipe(me.id, id);
}

// 600 g cooked chicken breast + 4 cups cooked white rice: 990 + 822 = 1812 kcal.
const chickenAndRice = {
  kind: "dish" as const,
  name: "Chicken and rice",
  portions: 4,
  cookedGrams: 1800,
  items: [
    { sourceId: "common" as const, ref: "chicken-breast-cooked", unit: "100 g", servings: 6, calories: 1 },
    { sourceId: "common" as const, ref: "rice-white-cooked", unit: "1 cup (158 g)", servings: 4 },
  ],
};

describe("dishes", () => {
  it("previews a food on the server and refuses a dish inside a dish", async () => {
    as(me.id);
    const A = await actions();
    const res = await A.previewItemAction({ forKind: "dish", sourceId: "common", ref: "egg-whole-raw", unit: "1 large egg (50 g)", servings: 3 });
    expect(res).toMatchObject({ ok: true, data: { name: "Egg, whole, raw", servingLabel: "1 large egg (50 g)", calories: 215, source: "common", foodKey: "egg-whole-raw" } });
    expect(await A.previewItemAction({ forKind: "dish", sourceId: "common", ref: "egg-whole-raw", servings: 1 })).toMatchObject({ ok: false, error: "Pick a portion for this food." });
    expect(await A.previewItemAction({ forKind: "dish", sourceId: "recipe", ref: crypto.randomUUID(), unit: "1 portion", servings: 1 })).toMatchObject({
      ok: false,
      error: "A dish cannot contain another dish.",
    });
  });

  it("saves a dish with totals worked out on the server, ignoring numbers from the client", async () => {
    as(me.id);
    const A = await actions();
    const res = await A.saveRecipeAction(chickenAndRice);
    expect(res).toMatchObject({ ok: true, message: "Saved Chicken and rice" });
    dishId = res.ok ? res.data!.id : "";
    const r = await recipe(dishId);
    expect(r).toMatchObject({ kind: "dish", portions: 4, cookedGrams: 1800 });
    expect(r!.items.map((i) => [i.name, i.calories])).toEqual([
      ["Chicken breast, skinless, roasted", 990],
      ["White rice, long grain, cooked", 822],
    ]);
    expect(r!.totals).toEqual({ calories: 1812, proteinG: 203.1, carbsG: 178.2, fatG: 23.5 });
  });

  it("refuses a dish without portions, without foods, or holding another dish", async () => {
    as(me.id);
    const A = await actions();
    expect(await A.saveRecipeAction({ ...chickenAndRice, portions: null })).toMatchObject({ ok: false, error: "Enter how many portions it makes." });
    expect(await A.saveRecipeAction({ ...chickenAndRice, items: [] })).toMatchObject({ ok: false });
    expect(await A.saveRecipeAction({ ...chickenAndRice, items: [{ sourceId: "recipe", ref: dishId, unit: "1 portion (450 g)", servings: 1 }] })).toMatchObject({
      ok: false,
      error: "A dish cannot contain another dish.",
    });
  });

  it("logs by portion or by grams, and refuses a unit the dish does not have", async () => {
    as(me.id);
    const A = await actions();
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "recipe", ref: dishId, unit: "1 portion (450 g)", servings: 1.5, calories: 5 })).toMatchObject({
      ok: true,
      message: "Added Chicken and rice to Lunch",
    });
    // 300 g = 3 x 100 g of an 1800 g pot.
    expect(await A.addFoodEntryAction({ ...target("Dinner"), sourceId: "recipe", ref: dishId, unit: "100 g", servings: 3 })).toMatchObject({ ok: true });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "recipe", ref: dishId, unit: "1 portion", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "recipe", ref: dishId, servings: 1 })).toMatchObject({ ok: false, error: "Pick a portion for this dish." });

    const rows = await entriesOf(me.id);
    expect(rows.map((r) => [r.source, r.recipeId, r.servingLabel, r.servings, r.calories, r.groupId])).toEqual([
      ["recipe", dishId, "1 portion (450 g)", 1.5, 680, null],
      ["recipe", dishId, "100 g", 3, 302, null],
    ]);
    expect(rows[1].proteinG).toBeCloseTo(33.8, 1);
  });

  it("changes later logs when the dish is edited, never days already logged", async () => {
    as(me.id);
    const A = await actions();
    const r = await recipe(dishId);
    // Six portions instead of four, the same pot.
    expect(await A.saveRecipeAction({ ...chickenAndRice, id: dishId, portions: 6, items: r!.items.map((i) => ({ id: i.id, servings: i.servings })) })).toMatchObject({ ok: true });
    const before = await entriesOf(me.id);
    expect(before[0].calories).toBe(680);

    const { addDays } = await import("@/domain/dates");
    const tomorrow = addDays(today, 1);
    expect(await A.addFoodEntryAction({ ...target("Lunch", tomorrow), sourceId: "recipe", ref: dishId, unit: "1 portion (300 g)", servings: 1 })).toMatchObject({ ok: true });
    const [next] = await entriesOf(me.id, tomorrow);
    expect(next.calories).toBe(302);

    // Editing the amount of a logged dish rescales that entry, from its own values.
    expect(await A.updateEntryServingsAction({ entryId: before[0].id, servings: 3 })).toMatchObject({ ok: true });
    expect((await entriesOf(me.id))[0].calories).toBe(1360);
  });
});

describe("saved meals", () => {
  it("saves a saved meal that can hold a dish", async () => {
    as(me.id);
    const A = await actions();
    const res = await A.saveRecipeAction({
      kind: "meal",
      name: "Big breakfast",
      items: [
        { sourceId: "common", ref: "egg-whole-raw", unit: "1 large egg (50 g)", servings: 3 },
        { sourceId: "common", ref: "milk-whole", unit: "1 cup (244 g)", servings: 1 },
        { sourceId: "recipe", ref: dishId, unit: "1 portion (300 g)", servings: 1 },
      ],
    });
    expect(res).toMatchObject({ ok: true });
    mealId = res.ok ? res.data!.id : "";
    const r = await recipe(mealId);
    expect(r).toMatchObject({ kind: "meal", portions: null, cookedGrams: null });
    expect(r!.items.map((i) => i.calories)).toEqual([215, 149, 302]);
    expect(r!.totals.calories).toBe(666);
  });

  it("logs each food as its own entry, grouped under the meal's name", async () => {
    as(me.id);
    const A = await actions();
    expect(await A.addFoodEntryAction({ ...target("Breakfast"), sourceId: "meal", ref: mealId, servings: 1 })).toMatchObject({ ok: true, message: "Added Big breakfast to Breakfast" });
    const group = (await entriesOf(me.id)).filter((e) => e.groupRecipeId === mealId);
    expect(group.map((e) => [e.name, e.source, e.calories])).toEqual([
      ["Egg, whole, raw", "common", 215],
      ["Whole milk (3.25%)", "common", 149],
      ["Chicken and rice", "recipe", 302],
    ]);
    expect(new Set(group.map((e) => e.groupId)).size).toBe(1);
    expect(group.every((e) => e.groupName === "Big breakfast" && e.groupId)).toBe(true);
    expect(group[2].recipeId).toBe(dishId);

    const { getNutritionDay } = await import("@/server/services/nutrition");
    const day = await getNutritionDay(me.id, today);
    const breakfast = day.meals.find((m) => m.name === "Breakfast")!;
    expect(breakfast.entries.map((e) => e.groupName)).toEqual(["Big breakfast", "Big breakfast", "Big breakfast"]);
  });

  it("lets a day's food be edited or removed without changing the saved meal", async () => {
    as(me.id);
    const A = await actions();
    const group = (await entriesOf(me.id)).filter((e) => e.groupRecipeId === mealId);
    expect(await A.updateEntryServingsAction({ entryId: group[0].id, servings: 4 })).toMatchObject({ ok: true });
    expect(await A.deleteEntryAction({ entryId: group[1].id })).toMatchObject({ ok: true });
    const after = (await entriesOf(me.id)).filter((e) => e.groupRecipeId === mealId);
    expect(after[0]).toMatchObject({ servings: 4, calories: 286 });

    const r = await recipe(mealId);
    expect(r!.items.map((i) => [i.servings, i.calories])).toEqual([
      [3, 215],
      [1, 149],
      [1, 302],
    ]);
  });

  it("does not change days already logged when the saved meal is edited", async () => {
    as(me.id);
    const A = await actions();
    const r = await recipe(mealId);
    const items = r!.items.map((i) => ({ id: i.id, servings: i.servings }));
    items[0].servings = 2;
    expect(await A.saveRecipeAction({ id: mealId, kind: "meal", name: "Big breakfast", items: items.slice(0, 2) })).toMatchObject({ ok: true });
    expect((await recipe(mealId))!.items.map((i) => i.calories)).toEqual([143, 149]);
    const logged = (await entriesOf(me.id)).filter((e) => e.groupRecipeId === mealId);
    expect(logged.map((e) => e.calories)).toEqual([286, 149, 302]);
    // A kind is fixed once saved.
    expect(await A.saveRecipeAction({ id: mealId, kind: "dish", name: "X", portions: 1, items })).toMatchObject({ ok: false });
  });

  it("removes a logged saved meal as a group, and undo brings back only what it removed", async () => {
    as(me.id);
    const A = await actions();
    const groupId = (await entriesOf(me.id)).find((e) => e.groupRecipeId === mealId)!.groupId!;
    expect(await A.deleteGroupAction({ groupId })).toMatchObject({ ok: true, message: "Removed Big breakfast" });
    expect((await entriesOf(me.id)).filter((e) => e.groupId === groupId && !e.deletedAt)).toHaveLength(0);
    expect(await A.restoreGroupAction({ groupId })).toMatchObject({ ok: true, message: "Restored Big breakfast" });
    const back = (await entriesOf(me.id)).filter((e) => e.groupId === groupId && !e.deletedAt);
    // The milk was removed on its own before, so it stays removed.
    expect(back.map((e) => e.name)).toEqual(["Egg, whole, raw", "Chicken and rice"]);
  });

  it("copies a meal and keeps the saved meal grouped, under a new group", async () => {
    as(me.id);
    const A = await actions();
    const { addDays } = await import("@/domain/dates");
    const tomorrow = addDays(today, 1);
    expect(await A.copyMealAction({ date: tomorrow, fromDate: today, mealName: "Breakfast", mealId: null })).toMatchObject({ ok: true });
    const original = (await entriesOf(me.id)).find((e) => e.groupRecipeId === mealId)!.groupId;
    const copies = (await entriesOf(me.id, tomorrow)).filter((e) => e.groupName === "Big breakfast");
    expect(copies).toHaveLength(2);
    expect(new Set(copies.map((e) => e.groupId)).size).toBe(1);
    expect(copies[0].groupId).not.toBe(original);
    expect(copies[0].groupRecipeId).toBe(mealId);
    expect(copies[1].recipeId).toBe(dishId);
  });

  it("saves a logged meal as a saved meal, quick adds included", async () => {
    as(me.id);
    const A = await actions();
    expect(await A.quickAddEntryAction({ ...target("Snacks"), name: "Protein bar", calories: "210", proteinG: "20", carbsG: "22", fatG: "7" })).toMatchObject({ ok: true });
    expect(await A.addFoodEntryAction({ ...target("Snacks"), sourceId: "common", ref: "banana", unit: "1 medium banana (118 g)", servings: 1 })).toMatchObject({ ok: true });
    const snacksMeal = (await entriesOf(me.id)).find((e) => e.name === "Protein bar")!.mealId!;
    const res = await A.saveMealAsRecipeAction({ mealId: snacksMeal, name: "Gym snack" });
    expect(res).toMatchObject({ ok: true, message: "Saved Gym snack with 2 foods" });
    const r = await recipe(res.ok ? res.data!.id : "");
    expect(r!.items.map((i) => [i.name, i.source, i.calories, i.servingLabel])).toEqual([
      ["Protein bar", "manual", 210, null],
      ["Banana", "common", 105, "1 medium banana (118 g)"],
    ]);
  });
});

describe("search", () => {
  it("lists dishes and saved meals under your foods", async () => {
    as(me.id);
    const A = await actions();
    const res = await A.searchFoodsAction("chicken");
    const dish = res.ok ? res.data!.find((c) => c.sourceId === "recipe") : null;
    expect(dish).toMatchObject({ group: "yours", ref: dishId, servingLabel: "1 portion (300 g)", calories: 302, recent: { servings: 1, servingLabel: "1 portion (300 g)" } });
    expect(dish?.per100?.calories).toBeCloseTo(100.67, 1);

    const meals = await A.searchFoodsAction("big");
    expect(meals.ok && meals.data![0]).toMatchObject({ group: "yours", sourceId: "meal", ref: mealId, servingLabel: "2 foods", calories: 292 });
    expect(meals.ok && meals.data![0].items?.map((i) => i.name)).toEqual(["Egg, whole, raw", "Whole milk (3.25%)"]);
  });

  it("offers a dish editor no recipes, and a saved meal editor dishes only", async () => {
    as(me.id);
    const A = await actions();
    const forDish = await A.searchFoodsAction("", "dish");
    expect(forDish.ok && forDish.data!.some((c) => c.sourceId === "recipe" || c.sourceId === "meal")).toBe(false);
    const forMeal = await A.searchFoodsAction("", "meal");
    expect(forMeal.ok && forMeal.data!.some((c) => c.sourceId === "recipe")).toBe(true);
    expect(forMeal.ok && forMeal.data!.some((c) => c.sourceId === "meal")).toBe(false);
    expect(await A.searchFoodsAction("", "everything")).toMatchObject({ ok: false });
  });
});

describe("ownership", () => {
  it("never shows, logs, edits or deletes another user's recipes or logged meals", async () => {
    as(other.id);
    const A = await actions();
    const { getOwnedRecipe, listOwnedRecipes } = await import("@/server/services/recipe-store");
    expect(await getOwnedRecipe(other.id, dishId)).toBeNull();
    expect(await listOwnedRecipes(other.id)).toEqual([]);
    const search = await A.searchFoodsAction("chicken");
    expect(search.ok && search.data!.some((c) => c.ref === dishId || c.ref === mealId)).toBe(false);

    expect(await A.previewItemAction({ forKind: "meal", sourceId: "recipe", ref: dishId, unit: "1 portion (300 g)", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "recipe", ref: dishId, unit: "1 portion (300 g)", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "meal", ref: mealId, servings: 1 })).toMatchObject({ ok: false });
    expect(await A.saveRecipeAction({ ...chickenAndRice, id: dishId })).toMatchObject({ ok: false });
    expect(await A.deleteRecipeAction({ recipeId: dishId })).toMatchObject({ ok: false });

    const groupId = (await entriesOf(me.id)).find((e) => e.groupRecipeId === mealId)!.groupId!;
    expect(await A.deleteGroupAction({ groupId })).toMatchObject({ ok: false });
    expect(await entriesOf(other.id)).toEqual([]);

    as(me.id);
    expect((await recipe(dishId))!.name).toBe("Chicken and rice");
    expect((await entriesOf(me.id)).filter((e) => e.groupId === groupId && !e.deletedAt)).toHaveLength(2);
  });

  it("deletes a recipe for its owner; logged days keep their values", async () => {
    as(me.id);
    const A = await actions();
    expect(await A.deleteRecipeAction({ recipeId: dishId })).toMatchObject({ ok: true, message: "Deleted Chicken and rice" });
    expect(await recipe(dishId)).toBeNull();
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "recipe", ref: dishId, unit: "1 portion (300 g)", servings: 1 })).toMatchObject({ ok: false });
    expect((await entriesOf(me.id)).some((e) => e.recipeId === dishId && !e.deletedAt)).toBe(true);
    // A saved meal logs a quick add from its own saved values.
    const gym = (await import("@/server/services/recipe-store")).listOwnedRecipes(me.id, "meal");
    const snack = (await gym).find((r) => r.name === "Gym snack")!;
    expect(await A.addFoodEntryAction({ ...target("Dinner"), sourceId: "meal", ref: snack.id, servings: 1 })).toMatchObject({ ok: true });
    const logged = (await entriesOf(me.id)).filter((e) => e.groupRecipeId === snack.id);
    expect(logged.map((e) => [e.name, e.source, e.calories])).toEqual([
      ["Protein bar", "manual", 210],
      ["Banana", "common", 105],
    ]);
  });

  it("exports recipes and deletes them with the account", async () => {
    const { exportUserData, deleteAccount } = await import("@/server/services/account");
    const data = await exportUserData(me.id);
    expect(data.nutrition.recipes.map((r) => r.name).sort()).toEqual(["Big breakfast", "Chicken and rice", "Gym snack"]);
    expect(data.nutrition.recipes.find((r) => r.name === "Gym snack")!.items).toHaveLength(2);

    await deleteAccount(me.id, "correct horse battery");
    const S = await import("@/server/db/schema");
    expect(await env.db.select().from(S.recipes).where(eq(S.recipes.ownerUserId, me.id))).toEqual([]);
    expect(await env.db.select().from(S.recipeItems)).toEqual([]);
  });
});
