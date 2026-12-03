# Common Foods Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Log everyday whole foods from a built-in USDA catalogue, with your own foods first and their last portion prefilled.

**Architecture:** A committed JSON catalogue (`src/server/data/common-foods.json`) behind pure helpers in `src/domain/common-foods.ts` (search ranking, serving labels, macros) and a `CommonFoodsSource` in `food-sources.ts`. Entries record `source: "common"` and a new nullable `nutrition_entries.food_key`.

**Tech Stack:** Next 16 Server Actions, Drizzle on SQLite (libsql), Zod 4, Vitest.

**Spec:** `docs/COMMON-FOODS-PLAN.md`

## Global Constraints

- US words in every food name and label.
- Client-sent macros are never used; the server recomputes from the catalogue.
- Common foods are never rows; no code path may update or delete them.
- Plain words; 14 px soft rectangles (`rounded-soft`); one accent; nothing repeated on a screen.
- Credit line copy: "Values from USDA FoodData Central".

## Review Focus

- Query with punctuation or mixed case ("Greek-yogurt", "EGGS") → still finds the food (normalise; test in Task 1).
- A portion label that no longer exists in the catalogue (data refresh renamed it) → updating that entry's servings falls back to linear rescale, never throws (Task 3).
- A unit not in the food's list, or servings outside 0.05–50 → refused with a plain message (Task 3).
- Another user's common-food entries never make a food "recent" for me (Task 2).
- A saved food named exactly like a common food → shown once, as yours (Task 2).

---

### Task 1: Catalogue helpers (pure)

**Files:** Create `src/domain/common-foods.ts`; Test `tests/unit/common-foods.test.ts`.

**Produces:**
- `type CommonFood` (same shape as the build script's output).
- `searchCommonFoods(query: string, foods: readonly CommonFood[], limit = 25): CommonFood[]` — ranking per spec.
- `commonServingLabel(s: {label; grams}): string` → `"1 large egg (50 g)"`; `GRAMS_UNIT = "100 g"`.
- `gramsForLabel(food, label): number | null` — "100 g" → 100, a formatted serving → its grams, else null.
- `commonMacros(food, grams: number, servings: number): Macros` — per100 × grams/100 × servings, 2 dp.
- `displayServing(servings, label)` → `"200 g"` for "100 g", else `"3 × label"`.

- [ ] Tests: "eggs" ranks "Egg, whole, raw…" first; "chicken breast" returns breast before wing; "ground beef 93" finds 93% lean raw first; "hamburger" finds ground beef via alias; empty query returns []; "Greek-Yogurt" works; `commonMacros(egg, 50, 3)` = 3 × 0.5 × per100; data integrity: unique keys, names ≤ 120 chars, labels ≤ 40 chars, every serving grams > 0, kcal within 0–900.
- [ ] Implement, run `npx vitest run tests/unit/common-foods.test.ts`, commit.

### Task 2: Source, search and recent portions

**Files:** Modify `src/server/db/schema.ts` (enum + `foodKey`), generate `drizzle/0002_*.sql`; Modify `src/server/services/food-sources.ts`, `src/app/(app)/nutrition/actions.ts`; Test `tests/integration/common-foods.test.ts`.

**Produces:** `FoodCandidate` gains `group?: "yours" | "common"`, `foodKey?`, `state?`, `per100?`, `servings?: {label; grams}[]`, `recent?: { servings: number; servingLabel: string | null }`. `CommonFoodsSource` (id "common"). `searchFoodsAction(q)` returns yours then common.

- [ ] Tests: saved food + recently logged common food appear in `yours` with `recent`; catalogue matches in `common`, excluding those; other user's entries ignored; same-name saved food hides the common one; empty query → yours only.
- [ ] Implement, run, commit.

### Task 3: Logging, editing, copying

**Files:** Modify `actions.ts` (`addFoodEntryAction` accepts `sourceId: "common"`, `unit`), `nutrition.ts` (`addCommonEntry`, `updateEntryServings`, `copyMeal`); Test same integration file.

- [ ] Tests: 3 × "1 large egg (50 g)" stores macros from file, `source "common"`, `foodKey`; 200 g chicken = 2 × "100 g"; bad unit / unknown key refused; client macros ignored; servings edit recomputes from file; renamed label falls back to rescale; copyMeal keeps `foodKey`.
- [ ] Implement, run, commit.

### Task 4: Screens

**Files:** Modify `src/features/nutrition/add-entry-sheet.tsx`, `meal-log.tsx` (display "200 g"), `scan-screen.tsx` (note), existing tests whose search expectations change.

- [ ] Grouped results with column heads, recent portion line, common detail (portion select, grams, credit line), prefill from `recent`.
- [ ] `npm run typecheck`, `npm run lint`, `npx vitest run`; check the sheet in the browser; commit.

### Task 5: Docs

- [ ] `docs/COMMON-FOODS.md`: source, licence, refresh steps, known flags. Commit.
