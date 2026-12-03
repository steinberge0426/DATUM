import { describe, expect, it } from "vitest";
import { isValidEan, macrosFor, macrosForServings, normalizeBarcode, parseOffProduct, parseServing, servingOptions } from "@/domain/barcode";

describe("barcode check digits", () => {
  it("accepts valid EAN-13, UPC-A, EAN-8 and GTIN-14 codes", () => {
    expect(isValidEan("5000112637922")).toBe(true); // EAN-13
    expect(isValidEan("036000291452")).toBe(true); // UPC-A
    expect(isValidEan("96385074")).toBe(true); // EAN-8
    expect(isValidEan("10614141000415")).toBe(true); // GTIN-14
  });
  it("rejects wrong lengths and wrong check digits", () => {
    expect(isValidEan("5000112637921")).toBe(false);
    expect(isValidEan("1234567")).toBe(false);
    expect(isValidEan("12345678901")).toBe(false);
    expect(isValidEan("abc")).toBe(false);
  });
  it("normalises UPC-A onto its EAN-13 form and keeps EAN-8", () => {
    expect(normalizeBarcode("036000291452")).toBe("0036000291452");
    expect(normalizeBarcode("5000112637922")).toBe("5000112637922");
    expect(normalizeBarcode("96385074")).toBe("96385074");
    expect(normalizeBarcode("05000112637922")).toBe("5000112637922");
    expect(normalizeBarcode("50 00112 637922")).toBe("5000112637922");
    expect(normalizeBarcode("5000112637921")).toBeNull();
  });
});

const yogurt = {
  status: 1,
  product: {
    code: "5000112637922",
    product_name: "Greek yogurt, 0% fat",
    brands: "Acme, Acme Dairy",
    serving_size: "1 pot (170 g)",
    serving_quantity: "170",
    nutriments: { "energy-kcal_100g": 59, proteins_100g: 10.6, carbohydrates_100g: 3.5, fat_100g: 0.2 },
  },
};

describe("Open Food Facts parsing", () => {
  it("reads name, brand, per-100 g macros and the maker's serving", () => {
    const p = parseOffProduct(yogurt)!;
    expect(p).toMatchObject({ code: "5000112637922", name: "Greek yogurt, 0% fat", brand: "Acme" });
    expect(p.per100).toEqual({ calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2 });
    expect(p.serving).toEqual({ label: "1 pot (170 g)", grams: 170 });
  });
  it("converts kilojoules when only energy in kJ is given", () => {
    const p = parseOffProduct({ status: 1, product: { product_name: "Oats", nutriments: { energy_100g: 1577, energy_unit: "kJ", proteins_100g: "13.5" } } })!;
    expect(p.per100.calories).toBe(377);
    expect(p.per100.proteinG).toBe(13.5);
    expect(p.serving).toBeNull();
  });
  it("returns null for not found, no name, or no energy value", () => {
    expect(parseOffProduct({ status: 0, status_verbose: "product not found" })).toBeNull();
    expect(parseOffProduct({ status: 1, product: { nutriments: { "energy-kcal_100g": 100 } } })).toBeNull();
    expect(parseOffProduct({ status: 1, product: { product_name: "Mystery", nutriments: {} } })).toBeNull();
    expect(parseOffProduct(null)).toBeNull();
  });
  it("clamps absurd values", () => {
    const p = parseOffProduct({ status: 1, product: { product_name: "X", nutriments: { "energy-kcal_100g": 99999, proteins_100g: -4 } } })!;
    expect(p.per100.calories).toBeLessThanOrEqual(10000);
    expect(p.per100.proteinG).toBe(0);
  });
  it("builds serving labels from sizes with and without words, in g or ml", () => {
    expect(parseServing("170 g", "170")).toEqual({ label: "1 serving (170 g)", grams: 170 });
    expect(parseServing("1 pot (170g)", undefined)).toEqual({ label: "1 pot (170 g)", grams: 170 });
    expect(parseServing("250 ml", 250)).toEqual({ label: "1 serving (250 ml)", grams: 250 });
    expect(parseServing("", undefined)).toBeNull();
    expect(parseServing("a handful", undefined)).toBeNull();
  });
});

describe("serving maths", () => {
  it("offers the product serving then 100 g", () => {
    expect(servingOptions({ serving: { label: "1 pot (170 g)", grams: 170 } }).map((o) => o.unit)).toEqual(["product", "100g"]);
    expect(servingOptions({ serving: null }).map((o) => o.unit)).toEqual(["100g"]);
  });
  it("scales per-100 g macros by grams and servings", () => {
    const per100 = { calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2 };
    expect(macrosFor(per100, 170, 1)).toEqual({ calories: 100, proteinG: 18, carbsG: 6, fatG: 0.3 });
    expect(macrosFor(per100, 170, 2)).toEqual({ calories: 201, proteinG: 36, carbsG: 11.9, fatG: 0.7 });
    expect(macrosFor(per100, 100, 1.5)).toEqual({ calories: 89, proteinG: 15.9, carbsG: 5.3, fatG: 0.3 });
  });
});

describe("servings edit preview (E-18)", () => {
  const per100 = { calories: 59, proteinG: 10.6, carbsG: 3.5, fatG: 0.2 };
  // Two pots as logged and stored: 201 kcal.
  const entry = { servings: 2, ...macrosFor(per100, 170, 2) };

  it("recomputes a scanned product from per-100 g and the serving's grams, as the save does", () => {
    const preview = macrosForServings(entry, { per100, grams: 170 }, 1.5);
    // 59 x 1.7 x 1.5 = 150.45 -> 150, not the stored total rescaled (201 x 0.75 = 150.75 -> 151).
    expect(preview).toEqual(macrosFor(per100, 170, 1.5));
    expect(preview.calories).toBe(150);
    expect(Math.round(macrosForServings(entry, null, 1.5).calories)).toBe(151);
  });

  it("scales a saved food per serving, and rescales the entry itself when there is nothing to recompute from", () => {
    const perServing = { calories: 370, proteinG: 40, carbsG: 0, fatG: 23 };
    expect(macrosForServings({ servings: 1.5, calories: 555, proteinG: 60, carbsG: 0, fatG: 34.5 }, { perServing }, 2)).toEqual({ calories: 740, proteinG: 80, carbsG: 0, fatG: 46 });
    expect(macrosForServings({ servings: 1.5, calories: 555, proteinG: 60, carbsG: 0, fatG: 34.5 }, null, 1)).toEqual({ calories: 370, proteinG: 40, carbsG: 0, fatG: 23 });
  });
});
