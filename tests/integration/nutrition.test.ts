import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupDb, makeUser, uid } from "./helpers";

let env: Awaited<ReturnType<typeof setupDb>>;
let me: { id: string };
let other: { id: string };
const DAY = "2026-12-01";
const PREV = "2026-11-30";

beforeAll(async () => {
  env = await setupDb();
  me = await makeUser("eater@example.com");
  other = await makeUser("other@example.com");
});
afterAll(() => env.cleanup());

async function addFood(ownerUserId: string, name: string, calories = 100, proteinG = 10) {
  const S = await import("@/server/db/schema");
  const id = uid();
  await env.db.insert(S.foods).values({ id, ownerUserId, name, servingLabel: "100 g", calories, proteinG, carbsG: 5, fatG: 2 });
  return id;
}

describe("nutrition service", () => {
  it("shows the four default meals before anything exists, with zero totals", async () => {
    const N = await import("@/server/services/nutrition");
    const day = await N.getNutritionDay(me.id, DAY);
    expect(day.meals.map((m) => m.name)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
    expect(day.meals.every((m) => m.id === null)).toBe(true);
    expect(day.entryCount).toBe(0);
    expect(day.totals.calories).toBe(0);
  });

  it("searches only the user's own foods, ranks prefix matches first and escapes LIKE wildcards", async () => {
    const { getFoodSource } = await import("@/server/services/food-sources");
    await addFood(me.id, "Oats");
    await addFood(me.id, "Greek yogurt with oats");
    await addFood(me.id, "100% whey");
    await addFood(other.id, "Oat milk (someone else)");
    const src = getFoodSource(me.id, "saved")!;
    const oats = await src.search("oat");
    expect(oats.map((f) => f.name)).toEqual(["Oats", "Greek yogurt with oats"]);
    expect((await src.search("%")).map((f) => f.name)).toEqual(["100% whey"]);
    expect((await src.search("_")).length).toBe(0);
    expect((await src.search("")).length).toBe(3);
  });

  it("resolves only owned, live foods", async () => {
    const { getFoodSource } = await import("@/server/services/food-sources");
    const theirs = await addFood(other.id, "Private food");
    expect(await getFoodSource(me.id, "saved")!.resolve(theirs)).toBeNull();
    expect(await getFoodSource(other.id, "saved")!.resolve(theirs)).toMatchObject({ name: "Private food", entrySource: "food" });
  });

  it("logs a saved food with server-side values scaled by servings, creating the meal lazily", async () => {
    const N = await import("@/server/services/nutrition");
    const { getFoodSource } = await import("@/server/services/food-sources");
    const foodId = await addFood(me.id, "Rice", 325, 6.5);
    const cand = (await getFoodSource(me.id, "saved")!.resolve(foodId))!;
    const meal = await N.resolveMealTarget(me.id, { date: DAY, mealName: "dinner" });
    expect(meal.name).toBe("Dinner");
    await N.addCandidateEntry(me.id, meal, cand, 1.5);
    // A second add to the same meal name reuses the row.
    const again = await N.resolveMealTarget(me.id, { date: DAY, mealName: "Dinner" });
    expect(again.id).toBe(meal.id);

    const day = await N.getNutritionDay(me.id, DAY);
    const dinner = day.meals.find((m) => m.name === "Dinner")!;
    expect(dinner.id).toBe(meal.id);
    expect(dinner.entries).toHaveLength(1);
    expect(dinner.entries[0]).toMatchObject({ name: "Rice", servings: 1.5, calories: 487.5, proteinG: 9.75, source: "food", servingLabel: "100 g" });
    expect(day.totals.calories).toBe(487.5);
  });

  it("rescales an entry from its stored totals when servings change", async () => {
    const N = await import("@/server/services/nutrition");
    const S = await import("@/server/db/schema");
    const entry = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Rice")))[0];
    await N.updateEntryServings(me.id, entry.id, 3);
    const row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, entry.id)))[0];
    expect(row).toMatchObject({ servings: 3, calories: 975, proteinG: 19.5 });
  });

  it("treats another user's meal or entry as not found", async () => {
    const N = await import("@/server/services/nutrition");
    const S = await import("@/server/db/schema");
    const entry = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Rice")))[0];
    await expect(N.updateEntryServings(other.id, entry.id, 1)).rejects.toBeInstanceOf(N.NutritionNotFoundError);
    await expect(N.setEntryDeleted(other.id, entry.id, true)).rejects.toBeInstanceOf(N.NutritionNotFoundError);
    await expect(N.resolveMealTarget(other.id, { mealId: entry.mealId!, date: DAY, mealName: "Dinner" })).rejects.toBeInstanceOf(N.NutritionNotFoundError);
    await expect(N.deleteMeal(other.id, entry.mealId!)).rejects.toBeInstanceOf(N.NutritionNotFoundError);
    const still = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, entry.id)))[0];
    expect(still.deletedAt).toBeNull();
    expect(still.servings).toBe(3);
  });

  it("soft-deletes and restores an entry", async () => {
    const N = await import("@/server/services/nutrition");
    const S = await import("@/server/db/schema");
    const entry = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Rice")))[0];
    await N.setEntryDeleted(me.id, entry.id, true);
    expect((await N.getNutritionDay(me.id, DAY)).entryCount).toBe(0);
    await N.setEntryDeleted(me.id, entry.id, false);
    expect((await N.getNutritionDay(me.id, DAY)).entryCount).toBe(1);
  });

  it("adds custom meals after the defaults and rejects duplicates", async () => {
    const N = await import("@/server/services/nutrition");
    await N.createCustomMeal(me.id, DAY, "Pre-workout");
    await expect(N.createCustomMeal(me.id, DAY, "pre-workout")).rejects.toBeInstanceOf(N.DuplicateMealError);
    await expect(N.createCustomMeal(me.id, DAY, "Lunch")).rejects.toBeInstanceOf(N.DuplicateMealError);
    const day = await N.getNutritionDay(me.id, DAY);
    expect(day.meals.map((m) => m.name)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks", "Pre-workout"]);
    expect(day.meals[4].isDefault).toBe(false);
  });

  it("removing a meal removes its entries from totals", async () => {
    const N = await import("@/server/services/nutrition");
    const S = await import("@/server/db/schema");
    const meal = await N.ensureMeal(me.id, DAY, "Pre-workout");
    await N.addManualEntry(me.id, meal, { name: "Gel", calories: 90, proteinG: 0, carbsG: 22, fatG: 0 });
    expect((await N.getNutritionDay(me.id, DAY)).totals.calories).toBe(975 + 90);
    await N.deleteMeal(me.id, meal.id);
    const day = await N.getNutritionDay(me.id, DAY);
    expect(day.totals.calories).toBe(975);
    expect(day.meals.some((m) => m.name === "Pre-workout")).toBe(false);
    const live = await env.db
      .select()
      .from(S.nutritionEntries)
      .where(and(eq(S.nutritionEntries.mealId, meal.id), isNull(S.nutritionEntries.deletedAt)));
    expect(live).toHaveLength(0);
  });

  it("offers and performs copying the previous day's meal", async () => {
    const N = await import("@/server/services/nutrition");
    const breakfastPrev = await N.ensureMeal(me.id, PREV, "Breakfast");
    await N.addManualEntry(me.id, breakfastPrev, { name: "Eggs", calories: 215, proteinG: 19, carbsG: 1, fatG: 15 });
    await N.addManualEntry(me.id, breakfastPrev, { name: "Toast", calories: 230, proteinG: 8, carbsG: 44, fatG: 1.5 });

    let day = await N.getNutritionDay(me.id, DAY);
    const breakfast = day.meals.find((m) => m.name === "Breakfast")!;
    expect(breakfast.copyFrom).toEqual({ date: PREV, entries: 2, calories: 445 });
    // Dinner already has food, so it offers nothing.
    expect(day.meals.find((m) => m.name === "Dinner")!.copyFrom).toBeNull();

    const res = await N.copyMeal(me.id, { date: DAY, fromDate: PREV, mealName: "Breakfast", mealId: null });
    expect(res).toEqual({ count: 2, mealName: "Breakfast" });
    day = await N.getNutritionDay(me.id, DAY);
    const copied = day.meals.find((m) => m.name === "Breakfast")!;
    expect(copied.entries.map((e) => e.name)).toEqual(["Eggs", "Toast"]);
    expect(copied.copyFrom).toBeNull();
    await expect(N.copyMeal(other.id, { date: DAY, fromDate: PREV, mealName: "Breakfast" })).rejects.toBeInstanceOf(N.NutritionNotFoundError);
  });

  it("summarises the week over logged days only", async () => {
    const N = await import("@/server/services/nutrition");
    const { summarizeWeek } = await import("@/domain/nutrition");
    const week = await N.getNutritionWeek(me.id, DAY);
    expect(week.start).toBe("2026-11-25");
    expect(week.days).toHaveLength(7);
    const logged = week.days.filter((d) => d.logged);
    expect(logged.map((d) => [d.date, d.calories])).toEqual([
      [PREV, 445],
      [DAY, 975 + 445],
    ]);
    expect(summarizeWeek(week.days, 2000)).toMatchObject({ loggedDays: 2, avgCalories: Math.round((445 + 1420) / 2), calorieBalance: 445 + 1420 - 4000 });
    // Another user sees nothing.
    expect((await N.getNutritionWeek(other.id, DAY)).days.some((d) => d.logged)).toBe(false);
  });

  it("upserts targets and reads the latest weigh-in", async () => {
    const N = await import("@/server/services/nutrition");
    const S = await import("@/server/db/schema");
    expect(await N.getTargets(me.id)).toBeNull();
    await N.upsertTargets(me.id, { calories: 2600, proteinG: 200, carbsG: 275, fatG: 75 });
    await N.upsertTargets(me.id, { calories: 2500, proteinG: 190, carbsG: 260, fatG: 70 });
    expect(await N.getTargets(me.id)).toMatchObject({ calories: 2500, proteinG: 190 });
    expect(await N.getTargets(other.id)).toBeNull();

    await env.db.insert(S.bodyMetrics).values([
      { id: uid(), userId: me.id, date: "2026-11-29", weightKg: 82.1 },
      { id: uid(), userId: me.id, date: DAY, weightKg: 81.5 },
      { id: uid(), userId: other.id, date: "2026-12-02", weightKg: 60 },
    ]);
    expect(await N.getLatestBodyweight(me.id)).toEqual({ date: DAY, weightKg: 81.5 });
    expect((await N.getNutritionWeek(me.id, DAY)).bodyweight).toEqual([
      { date: "2026-11-29", weightKg: 82.1 },
      { date: DAY, weightKg: 81.5 },
    ]);
  });
});
