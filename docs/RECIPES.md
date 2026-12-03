# Recipes: dishes and saved meals

Under Nutrition, **Recipes** (`/nutrition/recipes`) holds two kinds of recipe, built from the same
foods the add sheet offers (your saved and scanned foods, common foods, and, in a saved meal, your
dishes).

| | Dish | Saved meal |
|---|---|---|
| What it is | Foods cooked together in a batch: a pot of chili, meal-prep chicken and rice. | Foods eaten together: the usual breakfast, a post-workout shake and banana. |
| Set up with | How many portions it makes, and optionally what it weighs cooked. | Just its foods. |
| Logs as | **One entry**, "1 portion (450 g)" or "100 g" (grams only when the cooked weight is known). | **One entry per food**, shown together as one row under the meal's name. |
| Can hold | Saved, scanned and common foods. Not another dish. | All of those, plus dishes. Never another saved meal. |

Both show under **Your foods** in the add sheet, ranked by use like any food, with the portion
you logged last time for a dish.

## The rules

- **A day's edits never change the saved meal.** Logging a saved meal writes ordinary entries
  that share a `group_id`. Open the group on the day, tap a food, and change or remove it like
  any entry: only that day changes. The recipe is a separate row.
- **Editing a recipe changes later logs, never past days.** Entries are snapshots: name, amount,
  serving label and macros are copied in when logged. Changing a dish's portions, or a saved
  meal's foods, does not touch days already logged. Deleting a recipe keeps every logged entry.
- **The server does every sum.** The editor and the add sheet show previews, but the server
  works each amount out again from the food's source when it saves a recipe or logs one
  (`computePortion` in `src/server/services/recipes.ts`). Numbers sent by the browser are ignored.
- **Copying a meal keeps groups.** "Copy from yesterday" copies a logged saved meal as a group
  again, under a new group id, so editing the copy does not touch yesterday.
- **Removing a group** removes its foods together, with Undo. Undo brings back only what that
  removal took away: a food removed on its own before stays removed.
- **Save as a saved meal**: every logged meal card has this button. It copies the meal's entries
  as they are (quick adds included) into a new saved meal.
- **Ownership:** a recipe belongs to one user. Every read and write is scoped to its owner;
  another user's recipe behaves the same as a missing one (it cannot be seen, logged, edited,
  deleted or put in a recipe).

## Maths

A dish's totals are the sum of its foods' snapshots (whole kcal, protein, carbs and fat to 0.1 g).

- One portion = totals / portions.
- With a cooked weight: 100 g = totals / cooked grams × 100, and one portion weighs
  cooked grams / portions.
- Logging N of a unit multiplies that unit's values by N, rounded the same way.

Example from the tests: 600 g roasted chicken breast (990 kcal) + 4 cups cooked white rice
(822 kcal) = 1,812 kcal. Four portions from 1,800 g cooked: one portion is 450 g and 453 kcal;
300 g is 302 kcal.

Pure maths: `src/domain/recipes.ts` (`recipeTotals`, `dishUnits`, `dishMacros`), tested in
`tests/unit/recipes.test.ts`.

## Data

Migration `drizzle/0003_recipes.sql`:

- `recipes`: `owner_user_id`, `kind` (`dish` | `meal`), `name`, `portions` and `cooked_grams`
  (dishes only), soft delete.
- `recipe_items`: one row per food, in order, with its snapshot (name, servings, serving label,
  macros) and where it came from (`source`, `food_id`, `food_key`, `dish_id`).
- New columns on `nutrition_entries`: `recipe_id` (a logged dish), `group_id`, `group_name` and
  `group_recipe_id` (a logged saved meal). Entry `source` gains `recipe`.

**Deploying:** run `npm run db:migrate` before (or as) the new code starts. Every nutrition query
names the new entry columns.

Recipes are included in the data export (`nutrition.recipes`, with their items) and deleted with
the account.

## Files

| File | What it does |
|---|---|
| `src/domain/recipes.ts` | Limits and dish maths. |
| `src/server/services/recipe-store.ts` | Owner-scoped reads of recipes with items and totals. |
| `src/server/services/recipes.ts` | `computePortion`, save, delete, log a dish, log a saved meal, save a logged meal, remove or restore a group. |
| `src/server/services/food-sources.ts` | `searchFoods` lists dishes and saved meals under Your foods; `for: "dish" \| "meal"` narrows it for the editor. |
| `src/app/(app)/nutrition/actions.ts` | `addFoodEntryAction` (sources `recipe` and `meal`), `previewItemAction`, `saveRecipeAction`, `deleteRecipeAction`, `saveMealAsRecipeAction`, `deleteGroupAction`, `restoreGroupAction`. |
| `src/app/(app)/nutrition/recipes/` | The list, `new?kind=dish\|meal` and `[id]` pages. |
| `src/features/nutrition/recipe-editor.tsx` | The editor. |
| `src/features/nutrition/add-entry-sheet.tsx` | `FoodSearch`, shared by the add sheet and the editor; dish and saved meal screens. |
| `src/features/nutrition/meal-log.tsx` | Group rows, Remove with Undo, Save as a saved meal. |
| `tests/integration/recipes.test.ts` | End to end: maths, groups, the snapshot rules, copy, undo, search, ownership, export and account deletion. |

## Not done yet

- A saved meal always logs as saved (one of it); there is no "2 × this meal".
- Fibre is not shown for recipes (common foods carry it, other sources do not).
- No end-to-end (Playwright) spec covers recipes yet; the integration tests do.
