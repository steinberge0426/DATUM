/**
 * Server Actions with the payloads the nutrition UI sends. Auth and cache revalidation
 * are stubbed; validation, ownership and persistence run for real.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupDb, makeUser } from "./helpers";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/auth/dal", () => ({ requireUser: async () => ({ id: session.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

let env: Awaited<ReturnType<typeof setupDb>>;
let me: { id: string };
let other: { id: string };
let today: string;

beforeAll(async () => {
  env = await setupDb();
  me = await makeUser("actions@example.com");
  other = await makeUser("intruder@example.com");
  const { todayInTz } = await import("@/domain/dates");
  today = todayInTz("UTC");
  session.userId = me.id;
});
afterAll(() => env.cleanup());

const as = (userId: string) => {
  session.userId = userId;
};

describe("nutrition actions", () => {
  it("quick add stores empty macros as 0 and creates the meal", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const res = await A.quickAddEntryAction({ date: today, mealName: "Lunch", mealId: null, name: "Wrap", calories: "520", proteinG: "32", carbsG: "", fatG: "", saveAsFood: false, servingLabel: undefined });
    expect(res).toMatchObject({ ok: true });
    const row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Wrap")))[0];
    expect(row).toMatchObject({ userId: me.id, date: today, calories: 520, proteinG: 32, carbsG: 0, fatG: 0, source: "manual", servings: 1 });
  });

  it("quick add rejects an empty calorie value and a missing name", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const res = await A.quickAddEntryAction({ date: today, mealName: "Lunch", mealId: null, name: " ", calories: "", proteinG: "", carbsG: "", fatG: "", saveAsFood: false });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fieldErrors?.calories?.[0]).toBe("Enter calories.");
      expect(res.fieldErrors?.name?.[0]).toBe("Enter a name.");
    }
  });

  it("quick add can save the food, and the saved food can then be logged by reference", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const res = await A.quickAddEntryAction({ date: today, mealName: "Snacks", mealId: null, name: "Protein bar", calories: "210", proteinG: "20", carbsG: "22", fatG: "7", saveAsFood: true, servingLabel: "1 bar" });
    expect(res.ok).toBe(true);
    const food = (await env.db.select().from(S.foods).where(eq(S.foods.name, "Protein bar")))[0];
    expect(food).toMatchObject({ ownerUserId: me.id, servingLabel: "1 bar", calories: 210 });

    const found = await A.searchFoodsAction("bar");
    // Your foods come first; common foods ("Pearl barley, cooked") follow in their own group.
    expect(found.ok && found.data?.filter((f) => f.group === "yours").map((f) => f.name)).toEqual(["Protein bar"]);
    expect(found.ok && found.data?.[0]).toMatchObject({ name: "Protein bar", recent: { servings: 1, servingLabel: null } });

    const add = await A.addFoodEntryAction({ date: today, mealName: "Snacks", mealId: null, sourceId: "saved", ref: food.id, servings: 2 });
    expect(add).toMatchObject({ ok: true });
    const rows = await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.foodId, food.id));
    expect(rows.map((r) => [r.source, r.servings, r.calories]).sort()).toEqual([
      ["food", 2, 420],
      ["manual", 1, 210],
    ]);
  });

  it("rejects another user's food, meal and entry ids, and malformed ids", async () => {
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const food = (await env.db.select().from(S.foods).where(eq(S.foods.name, "Protein bar")))[0];
    const entry = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Wrap")))[0];

    as(other.id);
    expect(await A.addFoodEntryAction({ date: today, mealName: "Snacks", mealId: null, sourceId: "saved", ref: food.id, servings: 1 })).toMatchObject({ ok: false });
    expect(await A.quickAddEntryAction({ date: today, mealName: "Lunch", mealId: entry.mealId, name: "Sneaky", calories: "1" })).toMatchObject({ ok: false });
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 4 })).toMatchObject({ ok: false });
    expect(await A.deleteEntryAction({ entryId: entry.id })).toMatchObject({ ok: false });
    expect(await A.deleteMealAction({ mealId: entry.mealId })).toMatchObject({ ok: false });
    expect(await A.deleteEntryAction({ entryId: "not-a-uuid" })).toMatchObject({ ok: false });
    const search = await A.searchFoodsAction("");
    expect(search.ok && search.data).toEqual([]);

    const after = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, entry.id)))[0];
    expect(after).toMatchObject({ deletedAt: null, servings: 1 });
    expect((await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.userId, other.id))).length).toBe(0);
  });

  it("validates servings and dates", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const entry = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.name, "Wrap")))[0];
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 0 })).toMatchObject({ ok: false });
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: -1 })).toMatchObject({ ok: false });
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 51 })).toMatchObject({ ok: false });
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 1.5 })).toMatchObject({ ok: true });
    expect(await A.quickAddEntryAction({ date: "2026-02-31", mealName: "Lunch", name: "X", calories: "1" })).toMatchObject({ ok: false });
    expect(await A.quickAddEntryAction({ date: "2999-01-01", mealName: "Lunch", name: "X", calories: "1" })).toMatchObject({ ok: false });
    expect(await A.quickAddEntryAction({ date: today, mealName: "Lunch", name: "X", calories: "-5" })).toMatchObject({ ok: false });
  });

  it("saves targets from form strings and rejects fractional or out-of-range values", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const { getTargets } = await import("@/server/services/nutrition");
    expect(await A.saveTargetsAction({ calories: "2600", proteinG: "200", carbsG: "275", fatG: "75" })).toMatchObject({ ok: true });
    expect(await getTargets(me.id)).toMatchObject({ calories: 2600, proteinG: 200, carbsG: 275, fatG: 75 });
    const frac = await A.saveTargetsAction({ calories: "2600.5", proteinG: "200", carbsG: "275", fatG: "75" });
    expect(frac.ok).toBe(false);
    expect(await A.saveTargetsAction({ calories: "100", proteinG: "200", carbsG: "275", fatG: "75" })).toMatchObject({ ok: false });
    expect(await A.saveTargetsAction({ calories: "", proteinG: "200", carbsG: "275", fatG: "75" })).toMatchObject({ ok: false });
    expect(await getTargets(me.id)).toMatchObject({ calories: 2600 });
  });

  it("adds a custom meal, refuses duplicates, copies a meal and deletes a meal", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const N = await import("@/server/services/nutrition");
    const { addDays } = await import("@/domain/dates");
    expect(await A.addMealAction({ date: today, name: "Pre-workout" })).toMatchObject({ ok: true });
    const dup = await A.addMealAction({ date: today, name: "pre-workout" });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.fieldErrors?.name?.[0]).toMatch(/already a meal/);

    const tomorrowish = addDays(today, 1);
    expect(await A.copyMealAction({ date: tomorrowish, fromDate: today, mealName: "Lunch", mealId: null })).toMatchObject({ ok: true });
    const next = await N.getNutritionDay(me.id, tomorrowish);
    expect(next.meals.find((m) => m.name === "Lunch")!.entries.map((e) => e.name)).toEqual(["Wrap"]);

    const pre = (await N.getNutritionDay(me.id, today)).meals.find((m) => m.name === "Pre-workout")!;
    expect(await A.deleteMealAction({ mealId: pre.id })).toMatchObject({ ok: true });
    expect((await N.getNutritionDay(me.id, today)).meals.some((m) => m.name === "Pre-workout")).toBe(false);
  });
});
