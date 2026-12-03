/**
 * QA round 2: barcode foods at the service layer (BarcodeSource + nutrition service), with the
 * product database stubbed. Storage per 100 g, the maker's serving, n servings, rescaling on edit
 * (S-32: recomputed from the product, not from the rounded snapshot), copying a meal, day and
 * week totals, kJ-only and incomplete records, every code shape, cache reuse, the miss-only
 * `beforeFetch` hook and ownership of another user's product.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, makeUser } from "./helpers";
import { macrosFor, normalizeBarcode, parseOffProduct, parseServing, servingOptions } from "@/domain/barcode";

let env: Awaited<ReturnType<typeof setupDb>>;
let me: { id: string };
let other: { id: string };
const DATE = "2026-05-04"; // Monday

const YOGURT = "5000112637922";
const yogurtBody = {
  status: 1,
  product: { code: YOGURT, product_name: "Greek yogurt, 0% fat", brands: "Acme, Acme Group", serving_size: "1 pot (170 g)", serving_quantity: "170", nutriments: { "energy-kcal_100g": 59, proteins_100g: 10.6, carbohydrates_100g: 3.5, fat_100g: 0.2 } },
};

const calls: string[] = [];
function stubFetch(handler: (code: string) => { status: number; body?: unknown; raw?: string }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      const code = /\/product\/(\d+)\.json/.exec(url)?.[1] ?? "";
      calls.push(code);
      const r = handler(code);
      return new Response(r.raw ?? (r.body === undefined ? "" : JSON.stringify(r.body)), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
}

beforeAll(async () => {
  env = await setupDb();
  process.env.FOOD_LOOKUP_BASE_URL = "http://off.test";
  me = await makeUser("scanner@example.com");
  other = await makeUser("neighbour@example.com");
});
afterAll(() => env.cleanup());
afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

const src = async (userId = me.id) => new (await import("@/server/services/food-sources")).BarcodeSource(userId);
const N = () => import("@/server/services/nutrition");

describe("codes and records (pure)", () => {
  it("normalises EAN-8, UPC-A and GTIN-14 onto one key and refuses bad check digits, letters and odd lengths", () => {
    expect(normalizeBarcode("96385074")).toBe("96385074"); // EAN-8
    expect(normalizeBarcode("036000291452")).toBe("0036000291452"); // UPC-A -> 13 digits
    expect(normalizeBarcode("00036000291452")).toBe("0036000291452"); // GTIN-14 with a leading zero
    expect(normalizeBarcode("10036000291457")).toBeNull(); // GTIN-14 with a real indicator digit is not a retail code
    expect(normalizeBarcode("5000112637921")).toBeNull(); // wrong check digit
    expect(normalizeBarcode("abc")).toBeNull();
    expect(normalizeBarcode("1234567")).toBeNull();
    expect(normalizeBarcode("50001126379220")).toBeNull(); // 14 digits not starting with 0
    expect(normalizeBarcode(" 50 00112 637922 ")).toBe(YOGURT);
  });

  it("reads kcal, kJ-only and energy_100g records, clamps nonsense, and needs a name and an energy value", () => {
    const base = (nutriments: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ status: 1, product: { product_name: "Thing", nutriments, ...extra } });
    expect(parseOffProduct(base({ "energy-kj_100g": 1000, proteins_100g: 5 }))!.per100).toEqual({ calories: 239, proteinG: 5, carbsG: 0, fatG: 0 });
    expect(parseOffProduct(base({ energy_100g: 1674, energy_unit: "kJ" }))!.per100.calories).toBe(400);
    expect(parseOffProduct(base({ energy_100g: 400 }))!.per100.calories).toBe(96); // energy_100g is kJ when no kcal field exists
    expect(parseOffProduct(base({ "energy-kcal_100g": "4,5", proteins_100g: "0,9" }))!.per100).toEqual({ calories: 5, proteinG: 0.9, carbsG: 0, fatG: 0 });
    expect(parseOffProduct(base({ "energy-kcal_100g": -20, proteins_100g: 5000, fat_100g: "lots" }))!.per100).toEqual({ calories: 0, proteinG: 1000, carbsG: 0, fatG: 0 });
    expect(parseOffProduct(base({ proteins_100g: 5 }))).toBeNull(); // no energy at all is not "0 kcal"
    expect(parseOffProduct({ status: 1, product: { nutriments: { "energy-kcal_100g": 50 } } })).toBeNull(); // no name
    expect(parseOffProduct({ status: 0, product: { product_name: "x", nutriments: { "energy-kcal_100g": 50 } } })).toBeNull();
    expect(parseOffProduct(null)).toBeNull();
    expect(parseOffProduct(base({ "energy-kcal_100g": 50 }, { product_name_en: "English name", product_name: "Nom" }))!.name).toBe("English name");
    expect(parseOffProduct(base({ "energy-kcal_100g": 50 }, { brands: "First, Second" }))!.brand).toBe("First");
  });

  it("parses servings from the size string or the quantity, keeps the words, and offers 100 g always", () => {
    expect(parseServing("1 pot (170 g)", "170")).toEqual({ label: "1 pot (170 g)", grams: 170 });
    expect(parseServing("170 g", undefined)).toEqual({ label: "1 serving (170 g)", grams: 170 });
    expect(parseServing("330 ml", 330)).toEqual({ label: "1 serving (330 ml)", grams: 330 });
    expect(parseServing("2 biscuits (33,4g)", undefined)).toEqual({ label: "2 biscuits (33.4 g)", grams: 33.4 });
    expect(parseServing("", "0")).toBeNull();
    expect(parseServing("a handful", undefined)).toBeNull();
    expect(parseServing("6000 g", 6000)).toBeNull();
    expect(servingOptions({ serving: null })).toEqual([{ unit: "100g", label: "100 g", grams: 100 }]);
    expect(servingOptions({ serving: { label: "1 pot (170 g)", grams: 170 } }).map((o) => o.unit)).toEqual(["product", "100g"]);
    // Macros for n servings of a unit: per-100 scaled by grams, rounded once at the end.
    expect(macrosFor({ calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2 }, 170, 2)).toEqual({ calories: 201, proteinG: 36, carbsG: 11.9, fatG: 0.7 });
    expect(macrosFor({ calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2 }, 100, 1.5)).toEqual({ calories: 89, proteinG: 15.9, carbsG: 5.3, fatG: 0.3 });
  });
});

describe("lookup", () => {
  it("fetches once per person and code, stores per 100 g with the maker's serving, and runs beforeFetch on misses only", async () => {
    stubFetch(() => ({ status: 200, body: yogurtBody }));
    const S = await import("@/server/db/schema");
    let misses = 0;
    const beforeFetch = async () => {
      misses++;
    };
    const b = await src();
    const first = await b.lookupBarcode(YOGURT, { beforeFetch });
    expect(first).toMatchObject({ sourceId: "barcode", name: "Greek yogurt, 0% fat", brand: "Acme", servingLabel: "100 g", calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2, entrySource: "barcode", barcode: YOGURT, productServing: { label: "1 pot (170 g)", grams: 170 } });
    expect(misses).toBe(1);
    expect(calls).toEqual([YOGURT]);
    // Cache hit by the same code in any shape, no fetch, no beforeFetch.
    const again = await b.lookupBarcode("50 00112 637922", { beforeFetch });
    expect(again.foodId).toBe(first.foodId);
    expect(misses).toBe(1);
    expect(calls).toEqual([YOGURT]);
    // A UPC-A is fetched by its 13-digit key.
    calls.length = 0;
    stubFetch((code) => ({ status: 200, body: { status: 1, product: { code, product_name: "Cola", nutriments: { "energy-kcal_100g": 42, carbohydrates_100g: 10.6 }, serving_size: "330 ml", serving_quantity: 330 } } }));
    const cola = await b.lookupBarcode("036000291452", { beforeFetch });
    expect(calls).toEqual(["0036000291452"]);
    expect(cola).toMatchObject({ barcode: "0036000291452", productServing: { label: "1 serving (330 ml)", grams: 330 } });
    expect(misses).toBe(2);
    const rows = await env.db.select().from(S.foods).where(eq(S.foods.ownerUserId, me.id));
    expect(rows.map((r) => [r.barcode, r.source, r.servingLabel, r.productServingGrams]).sort()).toEqual([["0036000291452", "barcode", "100 g", 330], [YOGURT, "barcode", "100 g", 170]]);
    // Another person scanning the same code fetches again and gets their own row.
    const theirs = await (await src(other.id)).lookupBarcode(YOGURT, { beforeFetch });
    expect(theirs.foodId).not.toBe(first.foodId);
    expect(misses).toBe(3);
  });

  it("names the failure: invalid code (no fetch), unknown product, record without data, 500, unreadable body, network error", async () => {
    const b = await src();
    const F = await import("@/server/services/food-sources");
    stubFetch((code) =>
      code === "96385074"
        ? { status: 404, body: { status: 0, status_verbose: "product not found" } }
        : code === "4006381333931"
          ? { status: 200, body: { status: 1, product: { product_name: "Mystery", nutriments: {} } } }
          : code === "0012345678905"
            ? { status: 500 }
            : code === "9780201379624"
              ? { status: 200, raw: "<html>not json</html>" }
              : { status: 200, body: { status: 0 } },
    );
    await expect(b.lookupBarcode("5000112637921")).rejects.toMatchObject({ kind: "invalid" });
    expect(calls).toEqual([]);
    await expect(b.lookupBarcode("96385074")).rejects.toMatchObject({ kind: "not_found" });
    await expect(b.lookupBarcode("4006381333931")).rejects.toMatchObject({ kind: "no_data" });
    await expect(b.lookupBarcode("012345678905")).rejects.toMatchObject({ kind: "offline" });
    await expect(b.lookupBarcode("9780201379624")).rejects.toMatchObject({ kind: "offline" });
    await expect(b.lookupBarcode("4003994155486")).rejects.toMatchObject({ kind: "not_found" }); // status 0 with a 200
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(b.lookupBarcode("4003994155486")).rejects.toBeInstanceOf(F.FoodLookupError);
    await expect(b.lookupBarcode("4003994155486")).rejects.toMatchObject({ kind: "offline" });
    // Nothing was cached for any of them.
    const S = await import("@/server/db/schema");
    expect((await env.db.select().from(S.foods).where(eq(S.foods.ownerUserId, me.id))).map((r) => r.barcode).sort()).toEqual(["0036000291452", YOGURT]);
  });
});

describe("logging and totals", () => {
  const food = async () => (await env.db.select().from((await import("@/server/db/schema")).foods).where(and(eq((await import("@/server/db/schema")).foods.ownerUserId, me.id), eq((await import("@/server/db/schema")).foods.barcode, YOGURT))))[0];

  it("adds the maker's serving and 100 g in any number of servings, computed on the server from the per-100 g row", async () => {
    const n = await N();
    const S = await import("@/server/db/schema");
    const f = await food();
    const meal = await n.ensureMeal(me.id, DATE, "Breakfast");
    const pot = await n.addBarcodeEntry(me.id, meal, f.id, "product", 2);
    expect(pot).toMatchObject({ name: "Greek yogurt, 0% fat", servingLabel: "1 pot (170 g)" });
    await n.addBarcodeEntry(me.id, meal, f.id, "100g", 1.5);
    await n.addBarcodeEntry(me.id, meal, f.id, "product", 0.5);
    const rows = await env.db.select().from(S.nutritionEntries).where(and(eq(S.nutritionEntries.mealId, meal.id), eq(S.nutritionEntries.userId, me.id)));
    expect(rows.map((r) => [r.servingLabel, r.servings, r.calories, r.proteinG, r.carbsG, r.fatG, r.source, r.date]).sort()).toEqual([
      ["1 pot (170 g)", 0.5, 50, 9, 3, 0.2, "barcode", DATE],
      ["1 pot (170 g)", 2, 201, 36, 11.9, 0.7, "barcode", DATE],
      ["100 g", 1.5, 89, 15.9, 5.3, 0.3, "barcode", DATE],
    ]);
    const day = await n.getNutritionDay(me.id, DATE);
    const breakfast = day.meals.find((m) => m.name === "Breakfast")!;
    expect(breakfast.entries.map((e) => e.servingLabel)).toEqual(["1 pot (170 g)", "100 g", "1 pot (170 g)"]);
    expect(day.totals).toEqual({ calories: 340, proteinG: 60.9, carbsG: 20.2, fatG: 1.2 });
    expect(day.entryCount).toBe(3);
  });

  it("recomputes a product entry from the product when its servings change, so 1 pot -> 2 pots equals 2 pots logged at once (S-32)", async () => {
    const n = await N();
    const S = await import("@/server/db/schema");
    const f = await food();
    const meal = await n.ensureMeal(me.id, DATE, "Lunch");
    const { id } = await n.addBarcodeEntry(me.id, meal, f.id, "product", 1);
    const row = async () => (await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, id)))[0];
    expect(await row()).toMatchObject({ calories: 100, proteinG: 18, carbsG: 6, fatG: 0.3, servingLabel: "1 pot (170 g)" });
    await n.updateEntryServings(me.id, id, 2);
    expect(await row()).toMatchObject({ servings: 2, calories: 201, proteinG: 36, carbsG: 11.9, fatG: 0.7 });
    await n.updateEntryServings(me.id, id, 3);
    expect(await row()).toMatchObject({ servings: 3, calories: 301, proteinG: 54.1, carbsG: 17.8, fatG: 1 }); // 3.5 x 5.1 = 17.85 rounds to 17.8 in binary; the same as three pots logged at once
    await n.updateEntryServings(me.id, id, 1);
    expect(await row()).toMatchObject({ servings: 1, calories: 100, proteinG: 18, carbsG: 6, fatG: 0.3, servingLabel: "1 pot (170 g)" });
    // A 100 g entry rescales from 100 g of the product too.
    const g = await n.addBarcodeEntry(me.id, meal, f.id, "100g", 1);
    await n.updateEntryServings(me.id, g.id, 2.5);
    expect((await env.db.select().from(S.nutritionEntries).where(eq(S.nutritionEntries.id, g.id)))[0]).toMatchObject({ servings: 2.5, calories: 148, proteinG: 26.5, servingLabel: "100 g" });
    // An entry whose product was deleted falls back to rescaling its own snapshot.
    await env.db.update(S.foods).set({ deletedAt: new Date() }).where(eq(S.foods.id, f.id));
    await n.updateEntryServings(me.id, id, 2);
    expect(await row()).toMatchObject({ servings: 2, calories: 200, proteinG: 36 });
    await env.db.update(S.foods).set({ deletedAt: null }).where(eq(S.foods.id, f.id));
    await n.updateEntryServings(me.id, id, 1);
  });

  it("copies a meal with its product entries, labels and macros, and the week totals add up by date", async () => {
    const n = await N();
    const { addDays } = await import("@/domain/dates");
    const tomorrow = addDays(DATE, 1);
    const copied = await n.copyMeal(me.id, { date: tomorrow, fromDate: DATE, mealName: "Lunch" });
    expect(copied).toEqual({ count: 2, mealName: "Lunch" });
    const day = await n.getNutritionDay(me.id, tomorrow);
    const lunch = day.meals.find((m) => m.name === "Lunch")!;
    expect(lunch.entries.map((e) => [e.name, e.servingLabel, e.servings, e.calories, e.source])).toEqual([
      ["Greek yogurt, 0% fat", "1 pot (170 g)", 1, 100, "barcode"],
      ["Greek yogurt, 0% fat", "100 g", 2.5, 148, "barcode"],
    ]);
    const week = await n.getNutritionWeek(me.id, addDays(DATE, 6));
    const byDate = Object.fromEntries(week.days.map((d) => [d.date, d]));
    expect(byDate[DATE]).toMatchObject({ logged: true, calories: 340 + 100 + 148 });
    expect(byDate[tomorrow]).toMatchObject({ logged: true, calories: 248, proteinG: 44.5 });
    expect(week.days.filter((d) => d.logged)).toHaveLength(2);
    // Yesterday's Lunch is offered as a copy source on an empty day.
    const dayAfter = await n.getNutritionDay(me.id, addDays(DATE, 2));
    expect(dayAfter.meals.find((m) => m.name === "Lunch")!.copyFrom).toEqual({ date: tomorrow, entries: 2, calories: 248 });
  });

  it("refuses another person's product, a deleted one, and the product unit when the maker's serving is unknown", async () => {
    const n = await N();
    const S = await import("@/server/db/schema");
    const f = await food();
    const theirMeal = await n.ensureMeal(other.id, DATE, "Dinner");
    await expect(n.addBarcodeEntry(other.id, theirMeal, f.id, "product", 1)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.addBarcodeEntry(other.id, theirMeal, f.id, "100g", 1)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    expect((await n.getNutritionDay(other.id, DATE)).entryCount).toBe(0);
    // A product without a maker's serving only logs per 100 g.
    stubFetch(() => ({ status: 200, body: { status: 1, product: { product_name: "Rice cakes", nutriments: { "energy-kcal_100g": 380, carbohydrates_100g: 80 } } } }));
    const cakes = await (await src()).lookupBarcode("4006381333931");
    expect(cakes.productServing).toBeNull();
    const meal = await n.ensureMeal(me.id, DATE, "Snacks");
    await expect(n.addBarcodeEntry(me.id, meal, cakes.foodId!, "product", 1)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    await expect(n.addBarcodeEntry(me.id, meal, cakes.foodId!, "100g", 0.25)).resolves.toMatchObject({ servingLabel: "100 g" });
    const row = (await env.db.select().from(S.nutritionEntries).where(and(eq(S.nutritionEntries.userId, me.id), eq(S.nutritionEntries.foodId, cakes.foodId!))))[0];
    expect(row).toMatchObject({ calories: 95, carbsG: 20, servings: 0.25 });
    // A soft-deleted product is not loggable and no longer served from the cache.
    await env.db.update(S.foods).set({ deletedAt: new Date() }).where(eq(S.foods.id, cakes.foodId!));
    await expect(n.addBarcodeEntry(me.id, meal, cakes.foodId!, "100g", 1)).rejects.toBeInstanceOf(n.NutritionNotFoundError);
    const refetched = await (await src()).lookupBarcode("4006381333931");
    expect(refetched.foodId).not.toBe(cakes.foodId);
    expect(calls).toEqual(["4006381333931", "4006381333931"]);
  });
});
