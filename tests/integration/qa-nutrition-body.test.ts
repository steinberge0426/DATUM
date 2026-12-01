/**
 * QA: nutrition (entries, custom foods, copy meal, totals exact to the gram, targets,
 * per-user isolation) and body tracking (log / same-day edit / delete / series / units).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb } from "./helpers";
import { clearClock, newUser, setClock } from "./qa-seed";
import { addDays } from "@/domain/dates";
import { cmToFeetInches, feetInchesToCm, formatBodyweightValue, formatHeight, fromKg, toKg } from "@/domain/units";

let env: Awaited<ReturnType<typeof setupDb>>;
let a: { id: string };
let b: { id: string };
const D1 = "2026-10-01";
const D2 = "2026-10-02";

beforeAll(async () => {
  env = await setupDb();
  a = await newUser("eater-a@example.com", "metric");
  b = await newUser("eater-b@example.com", "imperial");
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

const N = () => import("@/server/services/nutrition");
const F = () => import("@/server/services/food-sources");
const close = (x: number, y: number) => expect(x).toBeCloseTo(y, 9);

describe("nutrition", () => {
  let chickenId: string;
  let lunchEntryId: string;

  it("logs a custom food by servings and a manual entry, with totals exact to the gram", async () => {
    const n = await N();
    chickenId = await n.createFood(a.id, { name: "Chicken breast", servingLabel: "100 g", calories: 165, proteinG: 31, carbsG: 0, fatG: 3.6 });
    const cand = (await (await F()).getFoodSource(a.id, "saved")!.resolve(chickenId))!;
    const lunch = await n.resolveMealTarget(a.id, { date: D1, mealName: "Lunch" });
    lunchEntryId = await n.addCandidateEntry(a.id, lunch, cand, 1.5);
    const breakfast = await n.ensureMeal(a.id, D1, "Breakfast");
    await n.addManualEntry(a.id, breakfast, { name: "Oats", calories: 389, proteinG: 16.9, carbsG: 66.3, fatG: 6.9 });
    await n.addManualEntry(a.id, breakfast, { name: "Banana", calories: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4 });
    const day = await n.getNutritionDay(a.id, D1);
    const L = day.meals.find((m) => m.name === "Lunch")!;
    expect(L.entries[0]).toMatchObject({ name: "Chicken breast", servings: 1.5, calories: 247.5, proteinG: 46.5, carbsG: 0, fatG: 5.4, servingLabel: "100 g", source: "food" });
    const B = day.meals.find((m) => m.name === "Breakfast")!;
    close(B.totals.calories, 494);
    close(B.totals.proteinG, 18.2);
    close(B.totals.carbsG, 93.3);
    close(B.totals.fatG, 7.3);
    close(day.totals.calories, 741.5);
    close(day.totals.proteinG, 64.7);
    close(day.totals.carbsG, 93.3);
    close(day.totals.fatG, 12.7);
    expect(day.entryCount).toBe(3);
    // Entries carry the meal's date and the owner, never the client's.
    const S = await import("@/server/db/schema");
    const rows = await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.userId, a.id));
    expect(rows.every((r) => r.date === D1 && r.userId === a.id)).toBe(true);
  });

  it("edits servings from the saved food (no drift), deletes and restores", async () => {
    const n = await N();
    await n.updateEntryServings(a.id, lunchEntryId, 0.33);
    await n.updateEntryServings(a.id, lunchEntryId, 2);
    let day = await n.getNutritionDay(a.id, D1);
    expect(day.meals.find((m) => m.name === "Lunch")!.entries[0]).toMatchObject({ servings: 2, calories: 330, proteinG: 62, carbsG: 0, fatG: 7.2 });
    close(day.totals.calories, 824);
    await n.setEntryDeleted(a.id, lunchEntryId, true);
    day = await n.getNutritionDay(a.id, D1);
    expect(day.entryCount).toBe(2);
    close(day.totals.calories, 494);
    await n.setEntryDeleted(a.id, lunchEntryId, false);
    day = await n.getNutritionDay(a.id, D1);
    close(day.totals.calories, 824);
    // Deleting the saved food later keeps the entry and rescales from its own snapshot.
    const S = await import("@/server/db/schema");
    await env.db.update(S.foods).set({ deletedAt: new Date() }).where(eq(S.foods.id, chickenId));
    await n.updateEntryServings(a.id, lunchEntryId, 1);
    const row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, lunchEntryId)))[0];
    expect(row).toMatchObject({ servings: 1, calories: 165, proteinG: 31, fatG: 3.6 });
    await env.db.update(S.foods).set({ deletedAt: null }).where(eq(S.foods.id, chickenId));
    await n.updateEntryServings(a.id, lunchEntryId, 2);
  });

  it("copies yesterday's meal, custom meals, weekly totals and targets", async () => {
    const n = await N();
    const { summarizeWeek } = await import("@/domain/nutrition");
    let day2 = await n.getNutritionDay(a.id, D2);
    expect(day2.meals.find((m) => m.name === "Breakfast")!.copyFrom).toEqual({ date: D1, entries: 2, calories: 494 });
    expect(await n.copyMeal(a.id, { date: D2, fromDate: D1, mealName: "Breakfast" })).toEqual({ count: 2, mealName: "Breakfast" });
    const pre = await n.createCustomMeal(a.id, D2, "Pre-workout");
    await n.addManualEntry(a.id, pre, { name: "Gel", calories: 90, proteinG: 0, carbsG: 22, fatG: 0 });
    day2 = await n.getNutritionDay(a.id, D2);
    expect(day2.meals.map((m) => m.name)).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks", "Pre-workout"]);
    close(day2.totals.calories, 584);
    close(day2.totals.carbsG, 115.3);
    expect(day2.meals.find((m) => m.name === "Breakfast")!.copyFrom).toBeNull();
    // Week view: two logged days, sums exact; a removed meal drops out.
    let week = await n.getNutritionWeek(a.id, addDays(D1, 6));
    expect(week.days.map((d) => d.logged)).toEqual([true, true, false, false, false, false, false]);
    close(week.days[0].calories, 824);
    close(week.days[1].calories, 584);
    close(week.days[0].proteinG, 80.2);
    await n.upsertTargets(a.id, { calories: 2500.4, proteinG: 180, carbsG: 300, fatG: 70 });
    expect(await n.getTargets(a.id)).toMatchObject({ calories: 2500, proteinG: 180 });
    expect(summarizeWeek(week.days, 2500)).toMatchObject({ loggedDays: 2, avgCalories: 704, calorieBalance: 824 + 584 - 5000 });
    await n.deleteMeal(a.id, pre.id);
    week = await n.getNutritionWeek(a.id, addDays(D1, 6));
    close(week.days[1].calories, 494);
    expect((await n.getNutritionDay(a.id, D2)).entryCount).toBe(2);
  });

  it("two users' food never mixes", async () => {
    const n = await N();
    const S = await import("@/server/db/schema");
    const bDay = await n.getNutritionDay(b.id, D1);
    expect(bDay.entryCount).toBe(0);
    expect(bDay.meals.every((m) => m.id === null && m.copyFrom === null)).toBe(true);
    expect((await n.getNutritionWeek(b.id, addDays(D1, 6))).days.some((d) => d.logged)).toBe(false);
    expect(await n.getTargets(b.id)).toBeNull();
    const aMeal = (await env.db.select().from(S.meals).where(and(eq(S.meals.userId, a.id), eq(S.meals.date, D1))))[0];
    await expect(n.updateEntryServings(b.id, lunchEntryId, 5)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.setEntryDeleted(b.id, lunchEntryId, true)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.deleteMeal(b.id, aMeal.id)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.resolveMealTarget(b.id, { mealId: aMeal.id, date: D1, mealName: "Lunch" })).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.copyMeal(b.id, { date: D2, fromDate: D1, mealName: "Breakfast" })).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    expect(await (await F()).getFoodSource(b.id, "saved")!.resolve(chickenId)).toBeNull();
    // B logging on the same date and meal name creates B's own meal row.
    const bLunch = await n.ensureMeal(b.id, D1, "Lunch");
    expect(bLunch.id).not.toBe(aMeal.id);
    await n.addManualEntry(b.id, bLunch, { name: "Burger", calories: 800, proteinG: 40, carbsG: 50, fatG: 45 });
    close((await n.getNutritionDay(a.id, D1)).totals.calories, 824);
    close((await n.getNutritionDay(b.id, D1)).totals.calories, 800);
  });
});

describe("body", () => {
  it("logs, updates the same day, keeps partial fields, deletes, and serves ordered series", async () => {
    const { logBodyMetrics, bodyEntries, weightSeries, deleteBodyMetric, bodyOverview } = await import("@/server/services/body");
    const S = await import("@/server/db/schema");
    setClock("2026-10-10");
    const id1 = await logBodyMetrics(a.id, { date: D1, weightKg: 80.5 });
    const id1b = await logBodyMetrics(a.id, { date: D1, weightKg: 80.2 });
    expect(id1b).toBe(id1); // same-day re-log updates
    await logBodyMetrics(a.id, { date: D1, waistCm: 84.5, note: "morning" });
    const rows = await env.db.select().from(S.bodyMetrics).where(and(eq(S.bodyMetrics.userId, a.id), eq(S.bodyMetrics.date, D1)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ weightKg: 80.2, waistCm: 84.5, note: "morning", deletedAt: null });
    const events = await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, a.id), eq(S.activityEvents.kind, "bodyweight_logged")));
    expect(events).toHaveLength(1);
    expect(events[0].detail).toBe("80.2 kg on 2026-10-01");
    await logBodyMetrics(a.id, { date: D2, weightKg: 80.0, bodyFatPct: 15.5 });
    await logBodyMetrics(a.id, { date: "2026-09-25", weightKg: 81.4 });
    const entries = await bodyEntries(a.id);
    expect(entries.map((e) => [e.date, e.weightKg])).toEqual([[D2, 80], [D1, 80.2], ["2026-09-25", 81.4]]);
    expect(await weightSeries(a.id, D1)).toEqual([{ date: D1, weightKg: 80.2 }, { date: D2, weightKg: 80 }]);
    const over = await bodyOverview(a.id);
    expect(over.today).toBe("2026-10-10");
    expect(over.entries).toHaveLength(3);
    // Home snapshot: latest weight and the 30-day delta.
    const { getToday } = await import("@/server/services/today");
    const t = await getToday(a.id);
    expect(t.snapshot.bodyweightKg).toBe(80);
    expect(t.snapshot.bodyweightDeltaKg).toBeCloseTo(80 - 81.4, 9);
    // Delete: gone from every read, its activity removed, second delete is a no-op.
    expect(await deleteBodyMetric(a.id, id1)).toBe(true);
    expect(await deleteBodyMetric(a.id, id1)).toBe(false);
    expect((await bodyEntries(a.id)).map((e) => e.date)).toEqual([D2, "2026-09-25"]);
    const left = await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, a.id), eq(S.activityEvents.kind, "bodyweight_logged")));
    expect(left).toHaveLength(2); // one per remaining weigh-in
    expect(left.some((e) => e.refId === id1)).toBe(false);
    // Logging the same date again after deletion creates a fresh row rather than reviving the deleted one.
    const id1c = await logBodyMetrics(a.id, { date: D1, weightKg: 79.9 });
    expect(id1c).not.toBe(id1);
    expect((await bodyEntries(a.id)).find((e) => e.date === D1)).toMatchObject({ weightKg: 79.9, waistCm: null });
  });

  it("isolates users and round-trips imperial units", async () => {
    const { logBodyMetrics, bodyEntries, deleteBodyMetric } = await import("@/server/services/body");
    const { getLatestBodyweight } = await N();
    const aEntry = (await bodyEntries(a.id))[0];
    expect(await deleteBodyMetric(b.id, aEntry.id)).toBe(false);
    expect(await bodyEntries(b.id)).toEqual([]);
    expect(await getLatestBodyweight(b.id)).toBeNull();
    // B is imperial: the action converts 176.4 lb to kg; what comes back formats to 176.4 again.
    const kg = toKg(176.4, "imperial");
    await logBodyMetrics(b.id, { date: D1, weightKg: kg });
    const stored = (await bodyEntries(b.id))[0].weightKg!;
    expect(stored).toBeCloseTo(80.0137, 3);
    expect(formatBodyweightValue(stored, "imperial")).toBe("176.4");
    expect(Math.round(fromKg(stored, "imperial") * 10) / 10).toBe(176.4);
    expect(await getLatestBodyweight(b.id)).toEqual({ date: D1, weightKg: stored });
    const bId = (await bodyEntries(b.id))[0].id;
    expect((await bodyEntries(a.id)).some((e) => e.id === bId)).toBe(false);
    // Height round-trips through feet/inches.
    const { updateProfileFields, getProfileOverview } = await import("@/server/services/profile");
    await updateProfileFields(b.id, { heightCm: feetInchesToCm(5, 11) });
    const prof = (await getProfileOverview(b.id))!;
    expect(prof.profile?.heightCm).toBeCloseTo(180.34, 9);
    expect(cmToFeetInches(prof.profile!.heightCm!)).toEqual({ feet: 5, inches: 11 });
    expect(formatHeight(prof.profile!.heightCm!, "imperial")).toBe("5′11″");
    expect(formatHeight(182.88, "imperial")).toBe("6′0″");
    expect(cmToFeetInches(feetInchesToCm(6, 0))).toEqual({ feet: 6, inches: 0 });
    // The onboarding bodyweight was stored in kg with 2 dp from the chosen unit.
    const { saveOnboarding } = await import("@/server/services/profile");
    setClock("2026-10-11");
    await saveOnboarding(b.id, { goal: "get_stronger", experience: "intermediate", daysPerWeek: 3, equipment: ["barbell"], location: "commercial_gym", units: "imperial", bodyweight: 180, heightCm: null });
    const latest = await getLatestBodyweight(b.id);
    expect(latest).toEqual({ date: "2026-10-11", weightKg: Math.round(toKg(180, "imperial") * 100) / 100 });
  });
});
