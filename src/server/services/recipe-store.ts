/**
 * Reads of a user's recipes (dishes and saved meals) and their items. Every query is scoped to the
 * owner; another user's recipe behaves the same as a missing one. Writes live in `recipes.ts`.
 */
import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { recipeItems, recipes } from "@/server/db/schema";
import { recipeTotals, type RecipeKind } from "@/domain/recipes";
import type { Macros } from "@/domain/nutrition";

export type RecipeRow = typeof recipes.$inferSelect;
export type RecipeItemRow = typeof recipeItems.$inferSelect;
export type RecipeWithItems = RecipeRow & { items: RecipeItemRow[]; totals: Macros };

async function itemsFor(recipeIds: string[]) {
  if (!recipeIds.length) return new Map<string, RecipeItemRow[]>();
  const rows = await db.select().from(recipeItems).where(inArray(recipeItems.recipeId, recipeIds)).orderBy(asc(recipeItems.position));
  const by = new Map<string, RecipeItemRow[]>();
  for (const r of rows) {
    const list = by.get(r.recipeId) ?? [];
    list.push(r);
    by.set(r.recipeId, list);
  }
  return by;
}

/** The user's live recipes with their items and totals, newest edits first. */
export async function listOwnedRecipes(userId: string, kind?: RecipeKind): Promise<RecipeWithItems[]> {
  const rows = await db
    .select()
    .from(recipes)
    .where(and(eq(recipes.ownerUserId, userId), isNull(recipes.deletedAt), kind ? eq(recipes.kind, kind) : undefined))
    .orderBy(desc(recipes.updatedAt));
  const items = await itemsFor(rows.map((r) => r.id));
  return rows.map((r) => {
    const list = items.get(r.id) ?? [];
    return { ...r, items: list, totals: recipeTotals(list) };
  });
}

export async function getOwnedRecipe(userId: string, recipeId: string, kind?: RecipeKind): Promise<RecipeWithItems | null> {
  const row = (
    await db
      .select()
      .from(recipes)
      .where(and(eq(recipes.id, recipeId), eq(recipes.ownerUserId, userId), isNull(recipes.deletedAt), kind ? eq(recipes.kind, kind) : undefined))
      .limit(1)
  )[0];
  if (!row) return null;
  const list = (await itemsFor([row.id])).get(row.id) ?? [];
  return { ...row, items: list, totals: recipeTotals(list) };
}
