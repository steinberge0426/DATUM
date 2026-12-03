# Common foods

DATUM ships about 250 everyday whole foods (eggs, milk, cuts of meat, fish, grains, fruit,
vegetables, nuts, oils, lifter staples) so "3 large eggs" or "200 g chicken breast" can be logged
without a barcode or typed macros. "Search by name" lists your own foods first (saved, scanned, and
common foods you logged in the last 90 days, each with the portion you used last), then common foods.

## Source and licence

- **USDA FoodData Central** (https://fdc.nal.usda.gov), U.S. Department of Agriculture,
  Agricultural Research Service.
  - *SR Legacy*, April 2018 (final release): 248 of the foods.
  - *Foundation Foods*, 2026-10-29: raw skinless chicken breast and raw skinless chicken thigh,
    which SR Legacy only has "with added solution".
- **Licence:** public domain, published under CC0 1.0 Universal
  (https://creativecommons.org/publicdomain/zero/1.0/). No permission is needed; USDA asks to be
  credited. The app shows "Values from USDA FoodData Central" on every common food's screen.
- Each food in the data file keeps its USDA `fdcId` and exact USDA description, so any value can
  be traced to the source record.

## Files

| File | What it is |
|---|---|
| `scripts/foods/common-foods.list.ts` | The curation: US name, group, raw/cooked, search aliases, servings, and the USDA description each food comes from. No numbers are typed here. |
| `scripts/foods/build-common-foods.ts` | Reads the USDA downloads and writes the data file, with a report of anything odd. |
| `src/server/data/common-foods.json` | The built data, committed. Per 100 g: kcal, protein, carbs, fat, fibre. Servings with grams. |
| `src/server/services/common-foods.ts` | Loads and freezes the catalogue on the server. |
| `src/domain/common-foods.ts` | Search ranking, serving labels and per-100 g maths (pure). |
| `src/server/services/food-sources.ts` | `CommonFoodsSource` and `searchFoods` ("Search by name"). |

Common foods are not database rows, so no user can edit or delete one; the server recomputes
every entry's macros from the file. An entry stores `source = "common"`, `food_key` (migration
`0002_common_food_key`) and the portion it was logged in: `"1 large egg (50 g)"` or `"100 g"`
(grams are stored as hundreds of grams, like scanned products).

**Deploying this change:** run `npm run db:migrate` before (or as) the new code starts. Every
nutrition query names `food_key`, so new code against an unmigrated database fails to load the
food log.

## How to refresh

1. Download from https://fdc.nal.usda.gov/download-datasets the JSON zips for **SR Legacy**
   (`FoodData_Central_sr_legacy_food_json_2018-04.zip`, about 13.5 MB) and the latest
   **Foundation Foods** (for example `FoodData_Central_foundation_food_json_2026-10-29.zip`).
   Unzip them outside the repo; do not commit them.
2. Build (SR Legacy is about 210 MB unzipped, hence the larger heap):

   ```
   node --max-old-space-size=4096 node_modules/tsx/dist/cli.mjs scripts/foods/build-common-foods.ts --sr <sr_legacy.json> --foundation <foundation.json>
   ```

   Add `--suggest` to print the five closest USDA descriptions for any food that does not match.
   The build exits with an error if any food is missing, so a refresh cannot ship a gap.
3. Read the report. It lists servings whose USDA weight is more than 10 % away from the expected
   grams, servings with no USDA portion, and foods whose kcal is more than 12 % away from
   protein × 4 + (carbs − fibre) × 4 + fibre × 2 + fat × 9.
4. Run `npx vitest run tests/unit/common-foods.test.ts` (data checks and spot values), commit the
   JSON, deploy. No migration or seeding is needed for a data-only refresh.

To add or change a food, edit `common-foods.list.ts` and rebuild. Keep names in US words, put
"raw" or the cooking method in the name when both exist, and keep keys stable: entries refer to
foods by key, and a removed key or serving simply stops being offered (old entries keep their
values).

## What the report still flags, and why it is fine

As of the 2026-12-02 build:

- **kcal vs the 4/4/9 estimate:** raspberries, watermelon, mushrooms and frozen mixed vegetables
  differ by 12–15 %, because USDA uses food-specific energy factors. Unsweetened cocoa powder is
  228 kcal per 100 g in USDA against about 360 by the estimate; USDA's own factor for cocoa is
  low. These are USDA's published values and are kept.
- **Whey protein:** there is no USDA portion for a scoop; DATUM offers "1 scoop" as 30 g. The
  food is USDA's "Protein powder whey based" (78 g protein per 100 g). USDA's "Whey protein powder
  isolate" record (58 g protein, 29 g carbs) does not look like a real isolate, so it is not used.

## Servings

312 servings in all: 165 are USDA household measures ("1 large egg" = 50 g, "1 cup" whole milk =
244 g), 122 are exact units (oz), and 25 are DATUM's typical weights where USDA has none or an
unhelpful one, marked `from: "typical"` in the data file:

- 1 chicken breast (174 g raw, 140 g cooked), 1 chicken thigh (113 g raw, 85 g cooked);
- ½ cup of cottage cheese, ricotta, oats, baked beans, tofu, granola; ¼ cup dry rice;
- 1 container whole-milk Greek yogurt (170 g), 1 slice sourdough (32 g), 1 flour tortilla (72 g),
  10 fries (50 g), ½ avocado (100 g), 23 almonds, 14 walnut halves, 1 tbsp of peanut butter,
  chia seeds and sugar, 1 square dark chocolate (10 g), 1 scoop whey (30 g).

Drumsticks and wings offer ounces only: USDA's per-piece weights for them are inconsistent.
