# Common foods: plan for the owner (draft, nothing built yet)

**Goal.** A lifter can log "3 large eggs" or "200 g chicken breast" without scanning or typing
macros: DATUM knows about 250 everyday whole foods out of the box.

## How it works today

- **Search by name** searches only the signed-in user's own saved foods (`SavedFoodsSource`),
  most-logged first. Typing a name with no match offers Quick add.
- **Barcode** looks a product up (cache, then Open Food Facts) and stores it per 100 g as one of
  the user's foods. It never appears in name search beyond the user's own scanned items.
- Your standing rule: *barcode is lookup-only; "Search by name" = saved foods.* A built-in list
  changes that rule, so it needs your yes (question 1 below).
- There is no screen for editing a food today. Foods carry calories, protein, carbs and fat; there
  is no fibre field.

## The data

- **Source:** USDA FoodData Central, *SR Legacy* (April 2018, final release). Public domain under
  CC0 1.0; USDA asks for credit ("Source: USDA FoodData Central"). SR Legacy is frozen but complete:
  every food has kcal, protein, carbs, fat, fibre and household weights ("1 large egg = 50 g").
  *Foundation Foods* (newer, updated twice a year) has far fewer foods and few household weights,
  so it is a fallback only.
- **Draft list:** `scripts/foods/common-foods.list.ts`, 250 foods: eggs 7, dairy 28, beef 29,
  pork 12, lamb 6, poultry 20, fish and seafood 30, grains and starches 34, beans/lentils/soy 12,
  fruit 21, vegetables 25, nuts and seeds 13, oils and fats 6, staples 7 (whey, honey, oats…).
  Meat and fish come raw and cooked; mince by fat % (5, 7, 10, 15, 20, 30).
- **Numbers come from USDA, not from us.** `scripts/foods/build-common-foods.ts` reads the USDA
  download and writes `src/server/data/common-foods.json`. It refuses to finish if a food is
  missing and lists anything odd: a serving weight more than 10 % off what we expect, or kcal
  more than 12 % away from 4/4/9 × the macros.

## Proposed design

1. **Where it lives: a static data file behind a new `FoodSource` ("common").** Not rows in the
   database. Reasons: no migration and no seeding on Fly; a refresh is "rebuild the file, deploy";
   a built-in food cannot be edited or deleted by anyone because it is not a row (ownership is
   enforced by construction, and tested). The server reads values from the file when logging;
   the browser never sends macros.
2. **Search.** One list, your own foods first, then common foods:
   - empty search box: your most-logged foods, as now (common foods only appear once you type);
   - typing: your saved and scanned foods that match, then common foods ranked by name starts
     with the words > a word starts with them > alias match ("mince" finds ground beef,
     "semi-skimmed" finds 2% milk) > anywhere in the name; ties keep the list's order, which puts
     the everyday choice first (chicken breast before chicken wing).
   - two groups with plain heads: **Your foods** and **Common foods**. A common food you have
     already saved under the same name shows once, as yours.
3. **Servings.** The food's screen offers its household measures and grams: "1 large egg (50 g)",
   "1 medium egg (44 g)", "Grams". "3 large eggs" logs as 3 × "1 large egg (50 g)"; "200 g chicken
   breast" logs as 1 × "200 g". Editing the amount later rescales exactly.
4. **Raw vs cooked** is always in the name when it matters: "Chicken breast, no skin" (raw) and
   "Chicken breast, no skin, roasted". The food screen says "Weights are raw" or "Weights are
   cooked" under the name.
5. **Attribution:** one quiet line on a common food's screen: "Values from USDA FoodData
   Central". Plus `docs/COMMON-FOODS.md` with source, licence and how to refresh.
6. **Entries** are recorded with a new entry source `common` (no migration; it is a text value),
   so every entry still says how it was logged.
7. **Design rules:** plain words; the groups are lists with a column-head row (Food · per serving
   · kcal); 14 px soft rectangles; no new accent; the serving picker reuses the existing segmented
   control; nothing repeated (the kcal shows once per row; the source line shows only on the
   detail screen).
8. **Fibre** is kept in the data file but not shown, since DATUM has no fibre field or target.
   Showing it would be a later change.

## Approaches considered

- **A. Static file + `FoodSource` (recommended).** Above.
- **B. Seeded `foods` rows with no owner.** One SQL search, but needs a new servings table
  (migration), a seed step on every deploy, and every food query must learn about owner-less rows,
  which is where an edit or leak bug would come from.
- **C. Copy into the user's saved foods on first log.** Matches the old placeholder comment, but
  fills saved foods with copies, and a USDA correction never reaches foods already copied.

## Questions for you

1. **"Search by name" rule.** May it search your saved foods *and* the common foods (yours first)?
   Or keep it saved-only and put common foods behind their own tab?
2. **Scope.** Is the 250-food list the right size and mix? Anything you want added (for example
   UK staples like halloumi, Quorn, crumpets) or dropped?
3. **Words.** The seed uses UK words ("mince", "Greek yogurt, 0%"). I have named foods the UK way
   with US words as search aliases ("Beef mince, 5% fat" also finds "ground beef 95% lean").
   Keep that?
4. **Download.** To fill in the numbers I need to download two files from fdc.nal.usda.gov:
   SR Legacy JSON (`FoodData_Central_sr_legacy_food_json_2018-04.zip`, 13.5 MB) and Foundation
   Foods JSON (`FoodData_Central_foundation_food_json_2026-10-29.zip`, 0.7 MB). They are only used
   by the build script and are not committed. OK to download them? (The USDA API's demo key allows
   10 requests an hour, so it is not usable for this.)
