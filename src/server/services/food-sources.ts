/**
 * Food logging sources.
 *
 * A `FoodSource` turns a query (or a barcode) into `FoodCandidate`s the user can log,
 * and resolves a candidate reference back into trusted nutrition values on the server.
 * The add-entry Server Action never accepts macros for a sourced food from the client:
 * it calls `resolve(ref)` on the source and records `entrySource` in
 * `nutrition_entries.source`, so every entry says how it was logged.
 *
 * Implemented
 * - `SavedFoodsSource` ("saved"): the signed-in user's own `foods` rows.
 * - `BarcodeSource` ("barcode"): `lookupBarcode(code)` checks the user's `foods` for a cached
 *   product, else asks Open Food Facts (`FOOD_LOOKUP_BASE_URL`) and stores the product per
 *   100 g with `source: "barcode"`, `barcode`, `externalRef` and the maker's serving. Entries log
 *   with source "barcode".
 *
 * - `CommonFoodsSource` ("common"): the built-in USDA catalogue of about 250 whole foods
 *   (`src/server/data/common-foods.json`, docs/COMMON-FOODS.md). Not rows: nobody can edit one,
 *   and the macros are always recomputed from the file. Entries log with source "common",
 *   `food_key` set and the serving they were logged in ("1 large egg (50 g)" or "100 g").
 *
 * `searchFoods` is what "Search by name" calls: the user's own foods first (saved, scanned and
 * common foods logged in the last 90 days), each with the portion last logged, then catalogue
 * matches.
 *
 * Extension points (not implemented; no UI exists for them until they are)
 * - Food database ("database"): `search(query)` calls the provider; `resolve(ref)`
 *   fetches the item by provider id (the `ref`). Import into `foods` with
 *   `source: "database"` so later logs come from the user's own table.
 * - AI text, photo and voice ("ai" / "photo" / "voice"): parse free text, an uploaded
 *   image (see `uploads`) or a transcript into candidates. Values are estimates, so
 *   the UI must show them for confirmation before logging, and `resolve` must return
 *   the confirmed values held server-side (for example a short-lived draft row), never
 *   numbers posted back by the client.
 *
 * To add a source: implement `FoodSource`, add its id to `FoodSourceId`, and return it
 * from `getFoodSources`. Each instance is bound to one user; every query it runs must
 * be scoped to that user.
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { foods, nutritionEntries } from "@/server/db/schema";
import { normalizeBarcode, OFF_FIELDS, parseOffProduct, type ScannedProduct } from "@/domain/barcode";
import {
  commonMacros,
  commonServingLabel,
  gramsForLabel,
  normalizeQuery,
  searchCommonFoods,
  type CommonFood,
} from "@/domain/common-foods";
import type { Macros } from "@/domain/nutrition";
import { dishUnits } from "@/domain/recipes";
import { COMMON_FOODS, getCommonFood } from "./common-foods";
import { listOwnedRecipes, type RecipeWithItems } from "./recipe-store";

/**
 * "recipe" (a dish) and "meal" (a saved meal) are the user's recipes (docs/RECIPES.md). They are
 * listed by `searchFoods` and logged by `services/recipes.ts`, not through a `FoodSource`.
 */
export type FoodSourceId = "saved" | "barcode" | "common" | "recipe" | "meal";

/** A unit a food can be logged in: the value sent back as `unit`, what it reads, and one of it. */
export type FoodUnit = { unit: string; label: string; grams: number | null; macros: Macros };

/** Values allowed in `nutrition_entries.source`. */
export type EntrySource = (typeof nutritionEntries.$inferSelect)["source"];

export type FoodCandidate = {
  /** Source that produced the candidate; pass back with `ref` to log it. */
  sourceId: FoodSourceId;
  /** Opaque reference understood by the source's `resolve`. */
  ref: string;
  /** `foods.id` when the candidate is (or has been imported as) a saved food. */
  foodId: string | null;
  name: string;
  brand: string | null;
  servingLabel: string;
  /** Per serving. */
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** How an entry created from this candidate is recorded. */
  entrySource: EntrySource;
  /** A scanned product's own serving ("1 pot (170 g)"), beside the per-100 g values above. */
  productServing?: { label: string; grams: number } | null;
  /** The barcode a scanned product was found by. */
  barcode?: string | null;
  /** In search results: the user's own foods ("yours") or the built-in catalogue ("common"). */
  group?: "yours" | "common";
  /** A common food: its catalogue key, raw/cooked, per-100 g values and the portions it offers. */
  foodKey?: string | null;
  state?: "raw" | "cooked" | null;
  per100?: Macros | null;
  servings?: { label: string; grams: number }[] | null;
  /** The portion this user logged last time: the entry's servings and serving label. */
  recent?: { servings: number; servingLabel: string | null } | null;
  /** A common food or a dish: the units it logs in (grams via `per100` when that is set). */
  units?: FoodUnit[] | null;
  /** A saved meal: the foods it logs, in order. */
  items?: { name: string; servings: number; servingLabel: string | null; calories: number }[] | null;
};

export interface FoodSource {
  readonly id: FoodSourceId;
  readonly label: string;
  search(query: string, opts?: { limit?: number }): Promise<FoodCandidate[]>;
  /** Trusted, server-side lookup of a candidate previously returned by `search`. */
  resolve(ref: string): Promise<FoodCandidate | null>;
  lookupBarcode?(code: string, opts?: { beforeFetch?: () => Promise<void> }): Promise<FoodCandidate | null>;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** How far back "used" counts for ranking and for which common foods are the user's own. */
const RECENT_DAYS = 90;
const since = () => new Date(Date.now() - RECENT_DAYS * 86_400_000);

/** The user's own saved foods, ranked by how often they were logged in the last 90 days. */
export class SavedFoodsSource implements FoodSource {
  readonly id = "saved" as const;
  readonly label = "Saved foods";

  constructor(private readonly userId: string) {}

  async search(query: string, opts: { limit?: number } = {}): Promise<FoodCandidate[]> {
    return (await this.searchWithUses(query, opts)).map((r) => r.candidate);
  }

  /** Matches with how often each was logged in the last 90 days. */
  async searchWithUses(query: string, opts: { limit?: number } = {}): Promise<{ candidate: FoodCandidate; uses: number }[]> {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
    const q = query.trim().slice(0, 80);
    const uses = db
      .select({ foodId: nutritionEntries.foodId, n: sql<number>`count(*)`.as("n") })
      .from(nutritionEntries)
      .where(and(eq(nutritionEntries.userId, this.userId), isNull(nutritionEntries.deletedAt), gte(nutritionEntries.createdAt, since())))
      .groupBy(nutritionEntries.foodId)
      .as("uses");

    const owned = and(eq(foods.ownerUserId, this.userId), isNull(foods.deletedAt));
    const pattern = `%${escapeLike(q)}%`;
    const matches = q
      ? or(sql`${foods.name} like ${pattern} escape '\\'`, sql`coalesce(${foods.brand}, '') like ${pattern} escape '\\'`)
      : undefined;

    const rows = await db
      .select({ food: foods, n: sql<number>`coalesce(${uses.n}, 0)` })
      .from(foods)
      .leftJoin(uses, eq(uses.foodId, foods.id))
      .where(matches ? and(owned, matches) : owned)
      .orderBy(
        // Prefix matches first when searching, then the most used, then A-Z.
        ...(q ? [desc(sql`${foods.name} like ${`${escapeLike(q)}%`} escape '\\'`)] : []),
        desc(sql`coalesce(${uses.n}, 0)`),
        asc(foods.name),
      )
      .limit(limit);
    return rows.map((r) => ({ candidate: toCandidate(r.food), uses: Number(r.n) }));
  }

  async resolve(ref: string): Promise<FoodCandidate | null> {
    const row = (
      await db
        .select()
        .from(foods)
        .where(and(eq(foods.id, ref), eq(foods.ownerUserId, this.userId), isNull(foods.deletedAt)))
        .limit(1)
    )[0];
    return row ? toCandidate(row) : null;
  }
}

function toCandidate(f: typeof foods.$inferSelect): FoodCandidate {
  const scanned = f.source === "barcode";
  return {
    sourceId: scanned ? "barcode" : "saved",
    ref: f.id,
    foodId: f.id,
    name: f.name,
    brand: f.brand,
    servingLabel: f.servingLabel,
    calories: f.calories,
    proteinG: f.proteinG,
    carbsG: f.carbsG,
    fatG: f.fatG,
    entrySource: scanned ? "barcode" : "food",
    productServing: scanned && f.productServingLabel && f.productServingGrams ? { label: f.productServingLabel, grams: f.productServingGrams } : null,
    barcode: f.barcode,
  };
}

/* ------------------------------------------------------------------ */
/* Barcode                                                             */
/* ------------------------------------------------------------------ */

export type FoodLookupFailure = "invalid" | "not_found" | "no_data" | "offline" | "rate_limited";

export class FoodLookupError extends Error {
  constructor(
    readonly kind: FoodLookupFailure,
    message: string,
  ) {
    super(message);
  }
}

/** Where product records come from; the tests point this at a stub. */
export function foodLookupBase(): string {
  return (process.env.FOOD_LOOKUP_BASE_URL ?? "https://world.openfoodfacts.org").replace(/\/$/, "");
}

/** Open Food Facts asks for a contact in the user agent; set APP_CONTACT_EMAIL to give one. */
function userAgent(): string {
  const contact = process.env.APP_CONTACT_EMAIL?.trim();
  return contact ? `DATUM/0.1 (${contact})` : "DATUM/0.1";
}

const LOOKUP_TIMEOUT_MS = 6000;

/** Scanned products: the user's cached `foods` rows first, then Open Food Facts. */
export class BarcodeSource implements FoodSource {
  readonly id = "barcode" as const;
  readonly label = "Barcode";

  constructor(private readonly userId: string) {}

  async search(): Promise<FoodCandidate[]> {
    return [];
  }

  async resolve(ref: string): Promise<FoodCandidate | null> {
    const row = (
      await db
        .select()
        .from(foods)
        .where(and(eq(foods.id, ref), eq(foods.ownerUserId, this.userId), eq(foods.source, "barcode"), isNull(foods.deletedAt)))
        .limit(1)
    )[0];
    return row ? toCandidate(row) : null;
  }

  private async cached(key: string) {
    return (
      await db
        .select()
        .from(foods)
        .where(and(eq(foods.ownerUserId, this.userId), eq(foods.barcode, key), eq(foods.source, "barcode"), isNull(foods.deletedAt)))
        .orderBy(asc(foods.createdAt))
        .limit(1)
    )[0];
  }

  /**
   * Finds the product for a code. `beforeFetch` runs only on a cache miss (the place to count a
   * rate limit). Throws `FoodLookupError` for an invalid code, an unknown product, a record
   * without nutrition data, a network failure, or a refused fetch.
   */
  async lookupBarcode(code: string, opts: { beforeFetch?: () => Promise<void> } = {}): Promise<FoodCandidate> {
    const key = normalizeBarcode(code);
    if (!key) throw new FoodLookupError("invalid", "That is not a product barcode.");
    const hit = await this.cached(key);
    if (hit) return toCandidate(hit);

    await opts.beforeFetch?.();
    const product = await fetchProduct(key);

    // Two quick scans of the same code must not store the product twice.
    const again = await this.cached(key);
    if (again) return toCandidate(again);
    const id = crypto.randomUUID();
    await db.insert(foods).values({
      id,
      ownerUserId: this.userId,
      name: product.name,
      brand: product.brand,
      servingLabel: "100 g",
      calories: product.per100.calories,
      proteinG: product.per100.proteinG,
      carbsG: product.per100.carbsG,
      fatG: product.per100.fatG,
      barcode: key,
      source: "barcode",
      // The upstream record's own code, only when it looks like one: the body is untrusted and
      // this column must never carry arbitrary text from a third party.
      externalRef: /^\d{8,14}$/.test(product.code) ? product.code : key,
      productServingLabel: product.serving?.label ?? null,
      productServingGrams: product.serving?.grams ?? null,
    });
    const row = (await db.select().from(foods).where(eq(foods.id, id)).limit(1))[0];
    return toCandidate(row);
  }
}

async function fetchProduct(key: string): Promise<ScannedProduct> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LOOKUP_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${foodLookupBase()}/api/v2/product/${encodeURIComponent(key)}.json?fields=${OFF_FIELDS}`, {
      headers: { "User-Agent": userAgent(), Accept: "application/json" },
      signal: ctl.signal,
      cache: "no-store",
    });
  } catch {
    throw new FoodLookupError("offline", "Could not reach the product database. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) throw new FoodLookupError("not_found", "That product is not in the database yet.");
  if (!res.ok) throw new FoodLookupError("offline", "The product database is not answering right now. Try again in a moment.");
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new FoodLookupError("offline", "The product database sent an unreadable answer.");
  }
  const status = (body as { status?: unknown } | null)?.status;
  if (status != null && Number(status) !== 1) throw new FoodLookupError("not_found", "That product is not in the database yet.");
  const product = parseOffProduct(body, key);
  if (!product) throw new FoodLookupError("no_data", "That product has no nutrition data yet. Type it in instead.");
  return product;
}

/* ------------------------------------------------------------------ */
/* Common foods                                                        */
/* ------------------------------------------------------------------ */

/** A catalogue food as a candidate; the per-serving values are for its first serving. */
export function commonCandidate(f: CommonFood): FoodCandidate {
  const first = f.servings[0];
  const m = commonMacros(f, first.grams, 1);
  return {
    sourceId: "common",
    ref: f.key,
    foodId: null,
    name: f.name,
    brand: null,
    servingLabel: commonServingLabel(first),
    ...m,
    entrySource: "common",
    foodKey: f.key,
    state: f.state,
    per100: { calories: f.per100.calories, proteinG: f.per100.proteinG, carbsG: f.per100.carbsG, fatG: f.per100.fatG },
    servings: f.servings.map((s) => ({ label: s.label, grams: s.grams })),
    units: f.servings.map((s) => ({ unit: commonServingLabel(s), label: commonServingLabel(s), grams: s.grams, macros: commonMacros(f, s.grams, 1) })),
  };
}

/* ------------------------------------------------------------------ */
/* Recipes                                                             */
/* ------------------------------------------------------------------ */

/** A dish as a candidate: per portion, plus per 100 g when its cooked weight is known. */
export function dishCandidate(r: RecipeWithItems): FoodCandidate {
  const u = dishUnits(r.totals, r.portions ?? 1, r.cookedGrams);
  return {
    sourceId: "recipe",
    ref: r.id,
    foodId: null,
    name: r.name,
    brand: null,
    servingLabel: u.portion.label,
    ...u.portion.macros,
    entrySource: "recipe",
    per100: u.per100,
    units: [{ unit: u.portion.label, label: u.portion.label, grams: u.portion.grams, macros: u.portion.macros }],
  };
}

/** A saved meal as a candidate: its totals and its foods. */
export function mealCandidate(r: RecipeWithItems): FoodCandidate {
  const n = r.items.length;
  return {
    sourceId: "meal",
    ref: r.id,
    foodId: null,
    name: r.name,
    brand: null,
    servingLabel: `${n} ${n === 1 ? "food" : "foods"}`,
    ...r.totals,
    entrySource: "recipe",
    items: r.items.map((i) => ({ name: i.name, servings: i.servings, servingLabel: i.servingLabel, calories: i.calories })),
  };
}

/** The built-in catalogue. The same for every user; it never reads or writes the database. */
export class CommonFoodsSource implements FoodSource {
  readonly id = "common" as const;
  readonly label = "Common foods";

  async search(query: string, opts: { limit?: number } = {}): Promise<FoodCandidate[]> {
    return searchCommonFoods(query, COMMON_FOODS, Math.min(Math.max(opts.limit ?? 25, 1), 50)).map(commonCandidate);
  }

  async resolve(ref: string): Promise<FoodCandidate | null> {
    const f = getCommonFood(ref);
    return f ? commonCandidate(f) : null;
  }
}

/* ------------------------------------------------------------------ */
/* Search by name                                                      */
/* ------------------------------------------------------------------ */

type Recent = NonNullable<FoodCandidate["recent"]>;

/** The latest live entry per saved food and per common food, for this user only. */
async function latestPortions(userId: string, foodIds: string[], foodKeys: string[], dishIds: string[] = []) {
  const byFood = new Map<string, Recent>();
  const byKey = new Map<string, Recent>();
  const byDish = new Map<string, Recent>();
  if (!foodIds.length && !foodKeys.length && !dishIds.length) return { byFood, byKey, byDish };
  const match = [
    foodIds.length ? inArray(nutritionEntries.foodId, foodIds) : undefined,
    foodKeys.length ? inArray(nutritionEntries.foodKey, foodKeys) : undefined,
    // A dish logged on its own, not as part of a saved meal.
    dishIds.length ? and(inArray(nutritionEntries.recipeId, dishIds), isNull(nutritionEntries.groupId)) : undefined,
  ].filter((c): c is NonNullable<typeof c> => !!c);
  const rows = await db
    .select({
      foodId: nutritionEntries.foodId,
      foodKey: nutritionEntries.foodKey,
      recipeId: nutritionEntries.recipeId,
      groupId: nutritionEntries.groupId,
      servings: nutritionEntries.servings,
      servingLabel: nutritionEntries.servingLabel,
    })
    .from(nutritionEntries)
    // Within the same 90 days as "used"; an older portion is not offered as "last time".
    .where(and(eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt), gte(nutritionEntries.createdAt, since()), or(...match)))
    .orderBy(desc(nutritionEntries.createdAt));
  for (const r of rows) {
    const recent = { servings: r.servings, servingLabel: r.servingLabel };
    if (r.foodKey) {
      if (!byKey.has(r.foodKey)) byKey.set(r.foodKey, recent);
    } else if (r.recipeId) {
      if (!r.groupId && !byDish.has(r.recipeId)) byDish.set(r.recipeId, recent);
    } else if (r.foodId && !byFood.has(r.foodId)) {
      byFood.set(r.foodId, recent);
    }
  }
  return { byFood, byKey, byDish };
}

/** What a recipe editor may pick: a dish holds no dish or saved meal; a saved meal holds no saved meal. */
export type SearchFor = "log" | "dish" | "meal";

/** How often each of the user's recipes was logged in the last 90 days: a dish on its own, a saved meal as a whole. */
async function recipeUses(userId: string): Promise<Map<string, number>> {
  const recent = and(eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt), gte(nutritionEntries.createdAt, since()));
  const dishes = await db
    .select({ id: nutritionEntries.recipeId, n: sql<number>`count(*)` })
    .from(nutritionEntries)
    .where(and(recent, isNotNull(nutritionEntries.recipeId), isNull(nutritionEntries.groupId)))
    .groupBy(nutritionEntries.recipeId);
  const meals = await db
    .select({ id: nutritionEntries.groupRecipeId, n: sql<number>`count(distinct ${nutritionEntries.groupId})` })
    .from(nutritionEntries)
    .where(and(recent, isNotNull(nutritionEntries.groupRecipeId)))
    .groupBy(nutritionEntries.groupRecipeId);
  return new Map([...dishes, ...meals].map((r) => [r.id!, Number(r.n)]));
}

/**
 * "Search by name": the user's own foods first, then the catalogue.
 * - yours: saved and scanned foods, dishes and saved meals, plus common foods logged in the last
 *   90 days; name-prefix matches first while typing, then the most logged, then A-Z; each food or
 *   dish with the portion logged last time.
 * - common: catalogue matches (only while typing), without foods already listed as yours and
 *   without any that share a name with one of the user's saved foods, so nothing shows twice.
 * `for` narrows the list for a recipe editor (see `SearchFor`).
 */
export async function searchFoods(userId: string, query: string, opts: { limit?: number; for?: SearchFor } = {}): Promise<FoodCandidate[]> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 50);
  const q = query.trim().slice(0, 80);
  const nq = normalizeQuery(q);
  const target = opts.for ?? "log";

  const saved = await new SavedFoodsSource(userId).searchWithUses(q, { limit });

  const usedKeys = await db
    .select({ foodKey: nutritionEntries.foodKey, n: sql<number>`count(*)` })
    .from(nutritionEntries)
    .where(and(eq(nutritionEntries.userId, userId), isNull(nutritionEntries.deletedAt), isNotNull(nutritionEntries.foodKey), gte(nutritionEntries.createdAt, since())))
    .groupBy(nutritionEntries.foodKey);
  const uses = new Map(usedKeys.map((r) => [r.foodKey!, Number(r.n)]));
  const usedFoods = COMMON_FOODS.filter((f) => uses.has(f.key));
  // A query of only punctuation or other scripts matches nothing in the catalogue (not "everything").
  const mineCommon = nq ? searchCommonFoods(q, usedFoods, limit) : q ? [] : usedFoods;

  const recipeRows = target === "dish" ? [] : (await listOwnedRecipes(userId)).filter((r) => r.items.length && (target === "log" || r.kind === "dish"));
  const named = recipeRows.map((r) => ({ ...r, aliases: [] as string[] }));
  const mineRecipes = nq ? searchCommonFoods(q, named, limit) : q ? [] : named;
  const rUses = mineRecipes.length ? await recipeUses(userId) : new Map<string, number>();

  const prefix = (name: string) => (nq && normalizeQuery(name).startsWith(nq) ? 1 : 0);
  const yours = [
    ...saved.map((s) => ({ candidate: s.candidate, uses: s.uses })),
    ...mineCommon.map((f) => ({ candidate: commonCandidate(f), uses: uses.get(f.key) ?? 0 })),
    ...mineRecipes.map((r) => ({ candidate: r.kind === "dish" ? dishCandidate(r) : mealCandidate(r), uses: rUses.get(r.id) ?? 0 })),
  ]
    .sort((a, b) => prefix(b.candidate.name) - prefix(a.candidate.name) || b.uses - a.uses || a.candidate.name.localeCompare(b.candidate.name))
    .slice(0, limit)
    .map((r) => r.candidate);

  const { byFood, byKey, byDish } = await latestPortions(
    userId,
    yours.filter((c) => c.foodId).map((c) => c.foodId!),
    yours.filter((c) => c.foodKey).map((c) => c.foodKey!),
    yours.filter((c) => c.sourceId === "recipe").map((c) => c.ref),
  );
  for (const c of yours) {
    c.group = "yours";
    if (c.foodKey) {
      const r = byKey.get(c.foodKey);
      const f = getCommonFood(c.foodKey);
      // A portion the catalogue no longer offers is not offered again.
      c.recent = r && f && r.servingLabel && gramsForLabel(f, r.servingLabel) != null ? r : null;
    } else if (c.sourceId === "recipe") {
      const r = byDish.get(c.ref);
      // Only a unit the dish still has (its portion weight changes when the dish is edited).
      const ok = r && (r.servingLabel === c.servingLabel || (r.servingLabel === "100 g" && c.per100));
      c.recent = ok ? r : null;
    } else if (c.foodId) {
      c.recent = byFood.get(c.foodId) ?? null;
    }
  }

  if (!nq) return yours;
  const shown = new Set(yours.map((c) => c.foodKey).filter(Boolean));
  const savedNames = new Set(saved.map((s) => normalizeQuery(s.candidate.name)));
  const common = searchCommonFoods(q, COMMON_FOODS, limit + shown.size + savedNames.size)
    .filter((f) => !shown.has(f.key) && !savedNames.has(normalizeQuery(f.name)))
    .slice(0, limit)
    .map((f) => ({ ...commonCandidate(f), group: "common" as const }));
  return [...yours, ...common];
}

export function getFoodSources(userId: string): FoodSource[] {
  return [new SavedFoodsSource(userId), new BarcodeSource(userId), new CommonFoodsSource()];
}

export function getFoodSource(userId: string, id: string): FoodSource | null {
  return getFoodSources(userId).find((s) => s.id === id) ?? null;
}
