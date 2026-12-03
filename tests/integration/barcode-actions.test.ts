/**
 * Barcode lookup and logging: the product database is a stubbed fetch, the cache, ownership,
 * serving maths, the rate limit and serving edits run for real against a fresh database.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, makeUser } from "./helpers";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/auth/dal", () => ({ requireUser: async () => ({ id: session.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

let env: Awaited<ReturnType<typeof setupDb>>;
let me: { id: string };
let other: { id: string };
let today: string;

const YOGURT = "5000112637922";
const yogurtBody = {
  status: 1,
  product: {
    code: YOGURT,
    product_name: "Greek yogurt, 0% fat",
    brands: "Acme",
    serving_size: "1 pot (170 g)",
    serving_quantity: "170",
    nutriments: { "energy-kcal_100g": 59, proteins_100g: 10.6, carbohydrates_100g: 3.5, fat_100g: 0.2 },
  },
};

/** The fetch stub answers by code: a known product, a 404, a record without energy, or a generic product. */
const calls: string[] = [];
function stubFetch(handler: (code: string) => { status: number; body?: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      const code = /\/product\/(\d+)\.json/.exec(url)?.[1] ?? "";
      calls.push(code);
      const r = handler(code);
      return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
}

beforeAll(async () => {
  env = await setupDb();
  process.env.FOOD_LOOKUP_BASE_URL = "http://off.test";
  me = await makeUser("scan@example.com");
  other = await makeUser("other@example.com");
  const { todayInTz } = await import("@/domain/dates");
  today = todayInTz("UTC");
  session.userId = me.id;
});
afterAll(() => env.cleanup());
afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

const as = (userId: string) => {
  session.userId = userId;
};

describe("barcode lookup", () => {
  it("fetches a product once, stores it per 100 g with the maker's serving, then serves it from the cache", async () => {
    as(me.id);
    stubFetch(() => ({ status: 200, body: yogurtBody }));
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");

    const first = await A.lookupBarcodeAction(YOGURT);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data).toMatchObject({ sourceId: "barcode", name: "Greek yogurt, 0% fat", brand: "Acme", servingLabel: "100 g", calories: 59, proteinG: 10.6, entrySource: "barcode", barcode: YOGURT });
    expect(first.data?.productServing).toEqual({ label: "1 pot (170 g)", grams: 170 });
    expect(calls).toEqual([YOGURT]);

    const again = await A.lookupBarcodeAction("50 00112 637922");
    expect(again.ok && again.data?.foodId).toBe(first.data?.foodId);
    expect(calls).toEqual([YOGURT]);

    const rows = await env.db.select().from(S.foods).where(and(eq(S.foods.ownerUserId, me.id), eq(S.foods.barcode, YOGURT)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "barcode", externalRef: YOGURT, productServingLabel: "1 pot (170 g)", productServingGrams: 170 });
  });

  it("keeps products per person: another account looks the same code up again", async () => {
    as(other.id);
    stubFetch(() => ({ status: 200, body: yogurtBody }));
    const A = await import("@/app/(app)/nutrition/actions");
    const res = await A.lookupBarcodeAction(YOGURT);
    expect(res.ok).toBe(true);
    expect(calls).toEqual([YOGURT]);
  });

  it("explains an invalid code, an unknown product and a record without nutrition data", async () => {
    as(me.id);
    stubFetch((code) => (code === "96385074" ? { status: 404, body: { status: 0, status_verbose: "product not found" } } : { status: 200, body: { status: 1, product: { product_name: "Mystery", nutriments: {} } } }));
    const A = await import("@/app/(app)/nutrition/actions");
    expect(await A.lookupBarcodeAction("5000112637921")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await A.lookupBarcodeAction("abc")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await A.lookupBarcodeAction("96385074")).toMatchObject({ ok: false, reason: "not_found" });
    expect(await A.lookupBarcodeAction("036000291452")).toMatchObject({ ok: false, reason: "no_data" });
  });

  it("reports the network, not a product, when the database cannot be reached", async () => {
    as(me.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const A = await import("@/app/(app)/nutrition/actions");
    expect(await A.lookupBarcodeAction("4006381333931")).toMatchObject({ ok: false, reason: "offline" });
  });
});

describe("logging a scanned product", () => {
  it("adds the maker's serving or 100 g, computed on the server, and labels the entry", async () => {
    as(me.id);
    stubFetch(() => ({ status: 200, body: yogurtBody }));
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const found = await A.lookupBarcodeAction(YOGURT);
    const foodId = found.ok ? found.data!.foodId! : "";

    const pot = await A.addBarcodeEntryAction({ date: today, mealName: "Breakfast", mealId: null, foodId, unit: "product", servings: 2 });
    expect(pot).toMatchObject({ ok: true, message: "Added Greek yogurt, 0% fat to Breakfast" });
    const grams = await A.addBarcodeEntryAction({ date: today, mealName: "Breakfast", mealId: null, foodId, unit: "100g", servings: 1.5 });
    expect(grams).toMatchObject({ ok: true });

    const rows = await env.db.select().from(S.nutritionEntries).where(and(eq(S.nutritionEntries.userId, me.id), eq(S.nutritionEntries.foodId, foodId)));
    expect(rows.map((r) => [r.servingLabel, r.servings, r.calories, r.proteinG, r.source]).sort()).toEqual([
      ["1 pot (170 g)", 2, 201, 36, "barcode"],
      ["100 g", 1.5, 89, 15.9, "barcode"],
    ]);

    const { getNutritionDay } = await import("@/server/services/nutrition");
    const day = await getNutritionDay(me.id, today);
    const breakfast = day.meals.find((m) => m.name === "Breakfast")!;
    expect(breakfast.entries.map((e) => e.servingLabel)).toEqual(["1 pot (170 g)", "100 g"]);
  });

  it("refuses another person's product and a product without a maker's serving in the product unit", async () => {
    as(me.id);
    stubFetch(() => ({ status: 200, body: { status: 1, product: { product_name: "Rice cakes", nutriments: { "energy-kcal_100g": 380, carbohydrates_100g: 80 } } } }));
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const mine = (await env.db.select().from(S.foods).where(and(eq(S.foods.ownerUserId, me.id), eq(S.foods.barcode, YOGURT))))[0];

    as(other.id);
    expect(await A.addBarcodeEntryAction({ date: today, mealName: "Lunch", mealId: null, foodId: mine.id, unit: "product", servings: 1 })).toMatchObject({ ok: false });

    as(me.id);
    const cakes = await A.lookupBarcodeAction("4006381333931");
    expect(cakes.ok && cakes.data?.productServing).toBeNull();
    const id = cakes.ok ? cakes.data!.foodId! : "";
    expect(await A.addBarcodeEntryAction({ date: today, mealName: "Lunch", mealId: null, foodId: id, unit: "product", servings: 1 })).toMatchObject({ ok: false });
    expect(await A.addBarcodeEntryAction({ date: today, mealName: "Lunch", mealId: null, foodId: id, unit: "100g", servings: 0.5 })).toMatchObject({ ok: true });
  });

  it("recomputes a product entry from the product when its servings change, 1 → 2 → 1 (QA S-32)", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const food = (await env.db.select().from(S.foods).where(and(eq(S.foods.ownerUserId, me.id), eq(S.foods.barcode, YOGURT))))[0];
    expect(await A.addBarcodeEntryAction({ date: today, mealName: "Dinner", mealId: null, foodId: food.id, unit: "product", servings: 1 })).toMatchObject({ ok: true });
    const entry = (await env.db.select().from(S.nutritionEntries).where(and(eq(S.nutritionEntries.userId, me.id), eq(S.nutritionEntries.foodId, food.id), eq(S.nutritionEntries.servings, 1))))[0];
    expect(entry).toMatchObject({ calories: 100, proteinG: 18, servingLabel: "1 pot (170 g)" });

    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 2 })).toMatchObject({ ok: true });
    let row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, entry.id)))[0];
    expect([row.servings, row.calories, row.proteinG]).toEqual([2, 201, 36]); // the same 201 kcal as two pots logged at once
    expect(await A.updateEntryServingsAction({ entryId: entry.id, servings: 1 })).toMatchObject({ ok: true });
    row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, entry.id)))[0];
    expect([row.servings, row.calories, row.proteinG, row.servingLabel]).toEqual([1, 100, 18, "1 pot (170 g)"]);
  });

  it("the edit sheet's preview equals what the save stores (QA E-18)", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const { getNutritionDay } = await import("@/server/services/nutrition");
    const { macrosForServings } = await import("@/domain/barcode");
    const food = (await env.db.select().from(S.foods).where(and(eq(S.foods.ownerUserId, me.id), eq(S.foods.barcode, YOGURT))))[0];
    expect(await A.addBarcodeEntryAction({ date: today, mealName: "Snacks", mealId: null, foodId: food.id, unit: "product", servings: 2 })).toMatchObject({ ok: true });
    const day = await getNutritionDay(me.id, today);
    const view = day.meals.find((m) => m.name === "Snacks")!.entries.find((e) => e.servings === 2 && e.servingLabel === "1 pot (170 g)")!;
    expect(view.basis).toEqual({ per100: expect.objectContaining({ calories: 59 }), grams: 170 });
    const preview = macrosForServings(view, view.basis, 1.5);
    expect(preview.calories).toBe(150); // not 201 x 0.75 = 150.75 -> 151
    expect(await A.updateEntryServingsAction({ entryId: view.id, servings: 1.5 })).toMatchObject({ ok: true });
    const row = (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, view.id)))[0];
    expect({ calories: row.calories, proteinG: row.proteinG, carbsG: row.carbsG, fatG: row.fatG }).toEqual(preview);
  });

  it("logs through the saved-foods path too, per 100 g, as a barcode entry", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const S = await import("@/server/db/schema");
    const food = (await env.db.select().from(S.foods).where(and(eq(S.foods.ownerUserId, me.id), eq(S.foods.barcode, YOGURT))))[0];
    const found = await A.searchFoodsAction("greek");
    expect(found.ok && found.data?.some((f) => f.foodId === food.id && f.sourceId === "barcode")).toBe(true);
    expect(await A.addFoodEntryAction({ date: today, mealName: "Snacks", mealId: null, sourceId: "barcode", ref: food.id, servings: 2 })).toMatchObject({ ok: true });
    const row = (await env.db.select().from(S.nutritionEntries).where(and(eq(S.nutritionEntries.userId, me.id), eq(S.nutritionEntries.foodId, food.id), eq(S.nutritionEntries.date, today))))
      .filter((r) => r.servingLabel == null)[0];
    expect(row).toMatchObject({ source: "barcode", servings: 2, calories: 118 });
  });

  it("copies a product entry with its serving label", async () => {
    as(me.id);
    const A = await import("@/app/(app)/nutrition/actions");
    const { addDays } = await import("@/domain/dates");
    const { getNutritionDay } = await import("@/server/services/nutrition");
    const tomorrow = addDays(today, 1);
    expect(await A.copyMealAction({ date: tomorrow, fromDate: today, mealName: "Dinner", mealId: null })).toMatchObject({ ok: true });
    const day = await getNutritionDay(me.id, tomorrow);
    const dinner = day.meals.find((m) => m.name === "Dinner")!;
    expect(dinner.entries.map((e) => [e.name, e.servingLabel, e.calories])).toEqual([["Greek yogurt, 0% fat", "1 pot (170 g)", 100]]);
  });
});

describe("rate limit", () => {
  it("counts cache misses only and stops at the shared ceiling", async () => {
    as(other.id);
    stubFetch((code) => ({ status: 200, body: { status: 1, product: { code, product_name: `Item ${code}`, nutriments: { "energy-kcal_100g": 100 } } } }));
    const A = await import("@/app/(app)/nutrition/actions");
    // Valid EAN-13 codes: 12 digits plus a check digit.
    const { isValidEan } = await import("@/domain/barcode");
    const codes: string[] = [];
    for (let n = 100000000000; codes.length < 14; n++) {
      for (let d = 0; d < 10; d++) {
        const c = `${n}${d}`;
        if (isValidEan(c)) {
          codes.push(c);
          break;
        }
      }
    }
    const results = [];
    for (const c of codes) results.push(await A.lookupBarcodeAction(c));
    // Earlier tests in this file already spent part of the shared 12-a-minute budget.
    const okCount = results.filter((r) => r.ok).length;
    expect(okCount).toBeGreaterThanOrEqual(1);
    expect(okCount).toBeLessThan(codes.length);
    const refused = results.find((r) => !r.ok) as { ok: false; reason?: string } | undefined;
    expect(refused?.reason).toBe("rate_limited");
    // A cached product is still served while the limit holds.
    expect(await A.lookupBarcodeAction(codes[0])).toMatchObject({ ok: true });
  });
});
