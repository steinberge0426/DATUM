/**
 * Common foods end to end: search groups and ranking, the last portion, logging in a portion or in
 * grams, editing, copying, and that a built-in food is never editable or trusted from the client.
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

beforeAll(async () => {
  env = await setupDb();
  me = await makeUser("common@example.com");
  other = await makeUser("common-other@example.com");
  const { todayInTz } = await import("@/domain/dates");
  today = todayInTz("UTC");
  session.userId = me.id;
});
afterAll(() => env.cleanup());

const as = (userId: string) => {
  session.userId = userId;
};
const target = () => ({ date: today, mealName: "Breakfast", mealId: null });

async function entries(userId: string, foodKey: string) {
  const S = await import("@/server/db/schema");
  return env.db
    .select()
    .from(S.nutritionEntries)
    .where(and(eq(S.nutritionEntries.userId, userId), eq(S.nutritionEntries.foodKey, foodKey)));
}

describe("common foods", () => {
  it("searches the catalogue when typing, and shows nothing from it for an empty box", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const empty = await A.searchFoodsAction("");
    expect(empty.ok && empty.data).toEqual([]);

    const res = await A.searchFoodsAction("eggs");
    expect(res.ok).toBe(true);
    const first = res.ok ? res.data![0] : null;
    expect(first).toMatchObject({
      group: "common",
      sourceId: "common",
      ref: "egg-whole-raw",
      foodId: null,
      name: "Egg, whole, raw",
      servingLabel: "1 large egg (50 g)",
      calories: 72,
      entrySource: "common",
      state: "raw",
    });
    expect(first?.servings?.map((s) => s.label)).toContain("1 jumbo egg");
  });

  it("logs 3 large eggs with values from the catalogue, ignoring any macros the client sends", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const res = await A.addFoodEntryAction({ ...target(), sourceId: "common", ref: "egg-whole-raw", unit: "1 large egg (50 g)", servings: 3, calories: 1, proteinG: 999 });
    expect(res).toMatchObject({ ok: true, message: "Added Egg, whole, raw to Breakfast" });
    const [row] = await entries(me.id, "egg-whole-raw");
    expect(row).toMatchObject({ source: "common", foodId: null, servings: 3, servingLabel: "1 large egg (50 g)", calories: 215, proteinG: 18.9, carbsG: 1, fatG: 14.3 });
  });

  it("logs 200 g of chicken breast as 2 x 100 g", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    expect(await A.addFoodEntryAction({ ...target(), mealName: "Lunch", sourceId: "common", ref: "chicken-breast-cooked", unit: "100 g", servings: 2 })).toMatchObject({ ok: true });
    const [row] = await entries(me.id, "chicken-breast-cooked");
    expect(row).toMatchObject({ servings: 2, servingLabel: "100 g", calories: 330, proteinG: 62, fatG: 7.2 });
  });

  it("refuses a portion the food does not offer, an unknown food and a missing portion", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "common", ref: "egg-whole-raw", unit: "1 ostrich egg (1400 g)", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "common", ref: "unicorn-steak", unit: "100 g", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "common", ref: "egg-whole-raw", servings: 1 })).toMatchObject({ ok: false, error: "Pick a portion for this food." });
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "common", ref: "egg-whole-raw", unit: "100 g", servings: 500 })).toMatchObject({ ok: false });
    expect((await entries(me.id, "egg-whole-raw")).length).toBe(1);
  });

  it("is never reachable as a saved food, so it can never be edited or deleted as one", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const { getFoodSource } = await import("@/server/services/food-sources");
    const { getCommonFood } = await import("@/server/services/common-foods");
    expect(await getFoodSource(me.id, "saved")!.resolve("egg-whole-raw")).toBeNull();
    expect(await A.addFoodEntryAction({ ...target(), sourceId: "saved", ref: "egg-whole-raw", servings: 1 })).toMatchObject({ ok: false });
    // The catalogue is frozen in memory: nothing a request does can change a food for everyone.
    const egg = getCommonFood("egg-whole-raw")!;
    expect(Object.isFrozen(egg) && Object.isFrozen(egg.per100) && Object.isFrozen(egg.servings[0])).toBe(true);
    expect(() => {
      (egg.per100 as { calories: number }).calories = 1;
    }).toThrow();
    expect(getCommonFood("egg-whole-raw")!.per100.calories).toBe(143);
  });

  it("lists a common food you logged under your foods, with the portion you used last", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const res = await A.searchFoodsAction("egg");
    const data = res.ok ? res.data! : [];
    expect(data[0]).toMatchObject({ group: "yours", ref: "egg-whole-raw", recent: { servings: 3, servingLabel: "1 large egg (50 g)" } });
    // Shown once: not again among the common foods.
    expect(data.filter((f) => f.ref === "egg-whole-raw").length).toBe(1);
    expect(data.slice(1).every((f) => f.group === "common")).toBe(true);

    // A query of only punctuation is not an empty box: it does not list every common food you used.
    const punct = await A.searchFoodsAction("-&");
    expect(punct.ok && punct.data?.filter((f) => f.sourceId === "common")).toEqual([]);

    // With an empty box your foods still show, most logged first.
    const empty = await A.searchFoodsAction("");
    expect(empty.ok && empty.data?.map((f) => f.ref).sort()).toEqual(["chicken-breast-cooked", "egg-whole-raw"]);
  });

  it("does not count another user's entries", async () => {
    as(other.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const res = await A.searchFoodsAction("egg");
    expect(res.ok && res.data?.every((f) => f.group === "common" && !f.recent)).toBe(true);
    expect(await A.searchFoodsAction("")).toMatchObject({ ok: true, data: [] });
  });

  it("puts your saved foods first and hides a common food with the same name", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    expect(await A.quickAddEntryAction({ ...target(), mealName: "Snacks", name: "Banana", calories: "120", proteinG: "1", carbsG: "30", fatG: "0", saveAsFood: true, servingLabel: "1 big" })).toMatchObject({ ok: true });
    const res = await A.searchFoodsAction("banana");
    const data = res.ok ? res.data! : [];
    expect(data[0]).toMatchObject({ group: "yours", sourceId: "saved", name: "Banana", recent: { servings: 1, servingLabel: null } });
    expect(data.filter((f) => f.name === "Banana").length).toBe(1);
  });

  it("recomputes from the catalogue when the amount is edited, and copies keep the food", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const [row] = await entries(me.id, "egg-whole-raw");
    // The edit sheet previews from the same basis the save uses (QA E-18).
    const { getNutritionDay } = await import("@/server/services/nutrition");
    const { macrosForServings } = await import("@/domain/barcode");
    const view = (await getNutritionDay(me.id, row.date)).meals.flatMap((m) => m.entries).find((e) => e.id === row.id)!;
    expect(view.basis).toMatchObject({ grams: 50 });
    const preview = macrosForServings(view, view.basis, 2);
    expect(await A.updateEntryServingsAction({ entryId: row.id, servings: 2 })).toMatchObject({ ok: true });
    const [edited] = await entries(me.id, "egg-whole-raw");
    expect(edited).toMatchObject({ servings: 2, calories: 143, proteinG: 12.6, fatG: 9.5 });
    expect(edited).toMatchObject(preview);

    const { addDays } = await import("@/domain/dates");
    const tomorrow = addDays(today, 1);
    expect(await A.copyMealAction({ date: tomorrow, fromDate: today, mealName: "Breakfast", mealId: null })).toMatchObject({ ok: true });
    const copies = (await entries(me.id, "egg-whole-raw")).filter((r) => r.date === tomorrow);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ source: "common", servingLabel: "1 large egg (50 g)", servings: 2 });
  });

  it("falls back to rescaling when the catalogue no longer offers the logged portion", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const [row] = await entries(me.id, "chicken-breast-cooked");
    await env.db.update(S.nutritionEntries).set({ servingLabel: "1 old portion (90 g)" }).where(eq(S.nutritionEntries.id, row.id));
    expect(await A.updateEntryServingsAction({ entryId: row.id, servings: 1 })).toMatchObject({ ok: true });
    const [after] = await entries(me.id, "chicken-breast-cooked");
    expect(after).toMatchObject({ servings: 1, calories: 165, proteinG: 31 });
    // And that stale portion is not offered as "last time".
    const res = await A.searchFoodsAction("chicken breast");
    expect(res.ok && res.data?.find((f) => f.ref === "chicken-breast-cooked")).toMatchObject({ group: "yours", recent: null });
  });
});
