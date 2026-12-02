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
import { and, asc, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { foods, nutritionEntries } from "@/server/db/schema";
import { normalizeBarcode, OFF_FIELDS, parseOffProduct, type ScannedProduct } from "@/domain/barcode";

export type FoodSourceId = "saved" | "barcode";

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

/** The user's own saved foods, ranked by how often they were logged in the last 90 days. */
export class SavedFoodsSource implements FoodSource {
  readonly id = "saved" as const;
  readonly label = "Saved foods";

  constructor(private readonly userId: string) {}

  async search(query: string, opts: { limit?: number } = {}): Promise<FoodCandidate[]> {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
    const q = query.trim().slice(0, 80);
    const since = new Date(Date.now() - 90 * 86_400_000);
    const uses = db
      .select({ foodId: nutritionEntries.foodId, n: sql<number>`count(*)`.as("n") })
      .from(nutritionEntries)
      .where(and(eq(nutritionEntries.userId, this.userId), isNull(nutritionEntries.deletedAt), gte(nutritionEntries.createdAt, since)))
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
    return rows.map((r) => toCandidate(r.food));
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

export function getFoodSources(userId: string): FoodSource[] {
  return [new SavedFoodsSource(userId), new BarcodeSource(userId)];
}

export function getFoodSource(userId: string, id: string): FoodSource | null {
  return getFoodSources(userId).find((s) => s.id === id) ?? null;
}
