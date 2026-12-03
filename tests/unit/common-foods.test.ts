import { describe, expect, it } from "vitest";
import data from "@/server/data/common-foods.json";
import {
  commonMacros,
  commonServingLabel,
  displayServing,
  GRAMS_UNIT,
  gramsForLabel,
  normalizeQuery,
  searchCommonFoods,
  shortServing,
  type CommonFood,
} from "@/domain/common-foods";
import { LIMITS } from "@/domain/nutrition";

const foods = data.foods as CommonFood[];
const byKey = (k: string) => foods.find((f) => f.key === k)!;
const names = (q: string, n = 3) => searchCommonFoods(q, foods).slice(0, n).map((f) => f.key);

describe("common foods data", () => {
  it("has about 250 foods with unique keys and plain bounds", () => {
    expect(foods.length).toBe(250);
    expect(new Set(foods.map((f) => f.key)).size).toBe(foods.length);
    for (const f of foods) {
      expect(f.name.length, f.key).toBeLessThanOrEqual(LIMITS.nameMax);
      expect(f.per100.calories, f.key).toBeGreaterThanOrEqual(0);
      expect(f.per100.calories, f.key).toBeLessThanOrEqual(900);
      for (const m of [f.per100.proteinG, f.per100.carbsG, f.per100.fatG]) expect(m).toBeGreaterThanOrEqual(0);
      expect(f.per100.proteinG + f.per100.carbsG + f.per100.fatG, f.key).toBeLessThanOrEqual(101);
      expect(f.servings.length, f.key).toBeGreaterThan(0);
      for (const s of f.servings) {
        expect(s.grams, `${f.key} ${s.label}`).toBeGreaterThan(0);
        expect(commonServingLabel(s).length, `${f.key} ${s.label}`).toBeLessThanOrEqual(LIMITS.servingLabelMax);
      }
      expect(f.source.fdcId).toBeGreaterThan(0);
    }
  });

  it("uses US words in names", () => {
    const uk = /\b(mince|courgette|aubergine|prawns?|rapeseed|wholemeal|porridge|semi-skimmed|skimmed|yoghurt|beetroot|sweetcorn|chips)\b/i;
    expect(foods.filter((f) => uk.test(f.name)).map((f) => f.name)).toEqual([]);
  });

  it("says raw or cooked in the name of every raw/cooked pair", () => {
    for (const f of foods.filter((x) => x.key.endsWith("-raw"))) expect(f.name, f.key).toMatch(/, raw$/);
    for (const f of foods.filter((x) => x.key.endsWith("-cooked"))) expect(f.name, f.key).not.toMatch(/raw/);
  });

  it("matches the USDA values for spot-checked foods", () => {
    expect(byKey("egg-whole-raw").per100).toMatchObject({ calories: 143, proteinG: 12.6, fatG: 9.5 });
    expect(byKey("egg-whole-raw").servings[0]).toMatchObject({ label: "1 large egg", grams: 50, from: "usda" });
    expect(byKey("chicken-breast-cooked").per100).toMatchObject({ calories: 165, proteinG: 31, fatG: 3.6 });
    expect(byKey("milk-whole").servings[0]).toMatchObject({ label: "1 cup", grams: 244 });
    expect(byKey("rice-white-cooked").per100).toMatchObject({ calories: 130, carbsG: 28.2 });
  });
});

describe("searchCommonFoods", () => {
  it("returns nothing for an empty or blank query", () => {
    expect(searchCommonFoods("", foods)).toEqual([]);
    expect(searchCommonFoods("   ", foods)).toEqual([]);
  });

  it("finds eggs by the plural, raw whole egg first", () => {
    expect(names("eggs")[0]).toBe("egg-whole-raw");
    expect(names("EGGS")[0]).toBe("egg-whole-raw");
  });

  it("puts a name that starts with the query before one that only contains it", () => {
    const keys = searchCommonFoods("chicken breast", foods).map((f) => f.key);
    expect(keys[0]).toBe("chicken-breast-raw");
    expect(keys.indexOf("chicken-breast-cooked")).toBeLessThan(keys.indexOf("chicken-wing") === -1 ? Infinity : keys.indexOf("chicken-wing"));
  });

  it("needs every word to match, in any order", () => {
    expect(names("ground beef 93", 2)).toEqual(["ground-beef-93-raw", "ground-beef-93-cooked"]);
    expect(names("93 beef", 1)).toEqual(["ground-beef-93-raw"]);
    expect(searchCommonFoods("beef banana", foods)).toEqual([]);
  });

  it("matches aliases after names", () => {
    expect(names("hamburger", 1)[0]).toMatch(/^ground-beef-/);
    expect(names("prawns", 1)).toEqual(["shrimp-raw"]);
  });

  it("ignores punctuation and case", () => {
    expect(names("Greek-Yogurt", 1)).toEqual(["yogurt-greek-0"]);
    expect(names("2%", 3)).toContain("milk-2");
    expect(normalizeQuery("Jalapeño  Café")).toBe("jalapeno cafe");
  });

  it("caps the list", () => {
    expect(searchCommonFoods("a", foods, 5).length).toBeLessThanOrEqual(5);
  });
});

describe("servings and macros", () => {
  const egg = byKey("egg-whole-raw");

  it("labels a serving with its weight", () => {
    expect(commonServingLabel({ label: "1 large egg", grams: 50 })).toBe("1 large egg (50 g)");
    expect(commonServingLabel({ label: "1 oz", grams: 28.35 })).toBe("1 oz (28.4 g)");
  });

  it("finds the grams a label stands for", () => {
    expect(gramsForLabel(egg, GRAMS_UNIT)).toBe(100);
    expect(gramsForLabel(egg, "1 large egg (50 g)")).toBe(50);
    expect(gramsForLabel(egg, "1 medium egg (44 g)")).toBe(44);
    expect(gramsForLabel(egg, "1 ostrich egg (1400 g)")).toBeNull();
    expect(gramsForLabel(egg, "1 large egg")).toBeNull();
  });

  it("scales per-100 g values by grams and servings", () => {
    // 3 large eggs = 150 g.
    expect(commonMacros(egg, 50, 3)).toEqual({ calories: 215, proteinG: 18.9, carbsG: 1, fatG: 14.3 });
    // 200 g of cooked chicken breast logged as 2 x 100 g.
    expect(commonMacros(byKey("chicken-breast-cooked"), 100, 2)).toEqual({ calories: 330, proteinG: 62, carbsG: 0, fatG: 7.2 });
  });

  it("shows grams plainly in the meal list", () => {
    expect(displayServing(2, GRAMS_UNIT)).toBe("200 g");
    expect(displayServing(1.75, GRAMS_UNIT)).toBe("175 g");
    expect(displayServing(3, "1 large egg (50 g)")).toBe("3 × 1 large egg (50 g)");
    expect(displayServing(1, null)).toBe("1 × serving");
  });

  it("drops the weight from a label in tight columns", () => {
    expect(shortServing(3, "1 large egg (50 g)")).toBe("3 × 1 large egg");
    expect(shortServing(1, "1 pot (170 g)")).toBe("1 × 1 pot");
    expect(shortServing(2, GRAMS_UNIT)).toBe("200 g");
    expect(shortServing(1, "250 g")).toBe("1 × 250 g");
    expect(shortServing(1, "1 portion (450 g)")).toBe("1 portion");
    expect(shortServing(1.5, "1 portion")).toBe("1.5 portions");
  });
});
