# Common foods: design (approved by the owner, 2026-12-02)

**Goal.** A lifter can log "3 large eggs" or "200 g chicken breast" without scanning or typing
macros: DATUM knows 250 everyday whole foods out of the box, and the foods you eat often come
back first with the portion you last logged.

## Owner's answers

1. **Search by name** now covers your foods *and* the common foods. Your foods come first, each
   with the portion you logged last time, so a typical meal is two taps. (This replaces the rule
   "Search by name = saved foods". Barcode stays lookup-only.)
2. **Scope:** the 250-food list is the right start.
3. **Words:** all US ("Ground beef, 93% lean", "Skim milk", "Zucchini", "Shrimp").
4. **Data download:** approved (USDA SR Legacy JSON, Foundation Foods JSON).

## Data

- Source: USDA FoodData Central, SR Legacy (April 2018) for 248 foods, Foundation Foods
  (2026-10-29) for raw boneless skinless chicken breast and thigh, which SR Legacy lacks.
  Public domain, CC0 1.0. Credit line: "Values from USDA FoodData Central".
- `scripts/foods/common-foods.list.ts` (curation: US name, group, raw/cooked, aliases,
  servings) → `scripts/foods/build-common-foods.ts` (reads the USDA files) →
  `src/server/data/common-foods.json` (committed, ~130 KB, server-only).
- Per 100 g: kcal, protein, carbs, fat, fibre. Fibre is stored, not shown (no fibre field yet).
- Servings: 165 are USDA household weights, 122 exact units (oz), 25 are our typical weights
  (for example "1 chicken breast = 174 g raw", "1 scoop whey = 30 g"), marked `from: "typical"`.

## Behaviour

- **Catalogue source.** A new `FoodSource` "common" reads the data file. Nothing is a database
  row, so no user can edit or delete a common food; the server always recomputes macros from the
  file. A logged entry stores `source: "common"`, `food_key` (new nullable column) and the serving
  it was logged in.
- **Search** (`searchFoodsAction`) returns one list, each candidate tagged `group`:
  - `yours`: saved foods, scanned products and common foods you logged in the last 90 days,
    most-logged first (name-prefix matches first while typing), each with `recent` = the servings
    and serving of your latest entry.
  - `common`: catalogue matches when the box is not empty, minus foods already in `yours` and
    minus any whose name equals one of your saved foods. Ranked: name starts with the query >
    every query word starts a word of the name > every word matches name or aliases > the name
    contains the query; ties keep the curated order. Simple plurals match ("eggs" finds Egg).
  - empty box: `yours` only.
- **Logging a common food:** pick a portion (its servings, or Grams) and an amount. A serving logs
  as N × "1 large egg (50 g)"; grams log as grams/100 × "100 g", the same as a scanned product,
  and the meal list shows that as "200 g". The detail screen opens on the last portion you used
  for that food, otherwise its first serving.
- **Editing an entry's amount** recomputes from the file for a common entry, so edits never drift.
- **Copying a meal** keeps `food_key`, so copied common entries still count as recent.

## Screen

- Add sheet "Saved foods" tab becomes **Foods**; search box "Search foods".
- Results: two groups, each with a column-head row: **Your foods** · kcal and **Common foods**
  · kcal. Row: name; second line the portion ("Last: 3 × 1 large egg (50 g)" for yours) and macros.
- Common food detail: name (raw/cooked is in the name), "143 kcal per 100 g", Portion select,
  amount field, totals, Add, and one quiet line "Values from USDA FoodData Central".
- Scan screen's "Search by name" note: "Your foods and common foods".
- Design rules kept: plain words, 14 px soft rectangles, one accent, nothing repeated.

## Approaches considered

- **A. Static file + `FoodSource` (chosen):** no seeding on deploy, refresh = rebuild + deploy,
  ownership safe by construction. Needs one small migration for `food_key` so "recent" works.
- B. Seeded owner-less `foods` rows: needs a servings table and owner-less handling in every
  food query (edit/leak risk), plus seeding on every deploy.
- C. Copy into saved foods on first log: clutters saved foods; USDA fixes never reach copies.

## Not in scope

Fibre display, a food-editing screen, per-piece weights for drumsticks and wings (USDA's are
unreliable, so those offer oz only), brand foods, the demo seed's own saved foods (kept as they are).
