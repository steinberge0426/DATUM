import { describe, expect, it } from "vitest";
import { dishMacros, dishPortionLabel, dishUnits, recipeTotals } from "@/domain/recipes";

// A pot of chili: 500 g cooked ground beef, beans, rice.
const items = [
  { calories: 1085, proteinG: 134.5, carbsG: 0, fatG: 56.5 },
  { calories: 220, proteinG: 13.4, carbsG: 40.3, fatG: 0.9 },
  { calories: 410.6, proteinG: 8.5, carbsG: 89.2, fatG: 0.8 },
];

describe("recipe maths", () => {
  it("adds up its foods", () => {
    expect(recipeTotals(items)).toEqual({ calories: 1716, proteinG: 156.4, carbsG: 129.5, fatG: 58.2 });
    expect(recipeTotals([])).toEqual({ calories: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });

  it("splits a dish into portions, and by cooked weight when it is known", () => {
    const total = recipeTotals(items);
    const noWeight = dishUnits(total, 6, null);
    expect(noWeight.portion).toEqual({ label: "1 portion", grams: null, macros: { calories: 286, proteinG: 26.07, carbsG: 21.58, fatG: 9.7 } });
    expect(noWeight.per100).toBeNull();

    const weighed = dishUnits(total, 6, 2100);
    expect(weighed.portion.label).toBe("1 portion (350 g)");
    expect(weighed.portion.grams).toBe(350);
    expect(weighed.per100).toEqual({ calories: 81.71, proteinG: 7.45, carbsG: 6.17, fatG: 2.77 });
  });

  it("logs a dish by portion or by grams, and refuses other units", () => {
    const total = recipeTotals(items);
    expect(dishMacros(total, 6, 2100, "1 portion (350 g)", 1.5)).toEqual({ calories: 429, proteinG: 39.1, carbsG: 32.4, fatG: 14.6 });
    // 350 g = 3.5 x 100 g = one portion.
    expect(dishMacros(total, 6, 2100, "100 g", 3.5)).toEqual({ calories: 286, proteinG: 26.1, carbsG: 21.6, fatG: 9.7 });
    expect(dishMacros(total, 6, null, "100 g", 1)).toBeNull();
    expect(dishMacros(total, 6, null, "1 portion (350 g)", 1)).toBeNull();
    expect(dishMacros(total, 6, null, "1 portion", 2)).toEqual({ calories: 572, proteinG: 52.1, carbsG: 43.2, fatG: 19.4 });
  });

  it("labels a portion with its weight", () => {
    expect(dishPortionLabel(null)).toBe("1 portion");
    expect(dishPortionLabel(333.3)).toBe("1 portion (333.3 g)");
  });
});
