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
 *
 * Extension points (not implemented; no UI exists for them until they are)
 * - Barcode ("barcode"): implement `lookupBarcode(code)` against a product database,
 *   first checking `foods.barcode` for a cached row. Persist the product into `foods`
 *   with `source: "barcode"` and `externalRef`, and log with entry source "barcode".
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

export type FoodSourceId = "saved";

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
};

export interface FoodSource {
  readonly id: FoodSourceId;
  readonly label: string;
  search(query: string, opts?: { limit?: number }): Promise<FoodCandidate[]>;
  /** Trusted, server-side lookup of a candidate previously returned by `search`. */
  resolve(ref: string): Promise<FoodCandidate | null>;
  lookupBarcode?(code: string): Promise<FoodCandidate | null>;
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
  return {
    sourceId: "saved",
    ref: f.id,
    foodId: f.id,
    name: f.name,
    brand: f.brand,
    servingLabel: f.servingLabel,
    calories: f.calories,
    proteinG: f.proteinG,
    carbsG: f.carbsG,
    fatG: f.fatG,
    entrySource: "food",
  };
}

export function getFoodSources(userId: string): FoodSource[] {
  return [new SavedFoodsSource(userId)];
}

export function getFoodSource(userId: string, id: string): FoodSource | null {
  return getFoodSources(userId).find((s) => s.id === id) ?? null;
}
