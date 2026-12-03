/*
 * Barcodes and the Open Food Facts product shape. Pure functions: the server fetches, this file
 * decides what a code is and what a product record means. Values are untrusted and clamped.
 */
import { LIMITS, rescaleEntry, scaleMacros, type Macros } from "./nutrition";

/** EAN-8, UPC-A (12), EAN-13 or GTIN-14 digits with a valid GS1 check digit. */
export function isValidEan(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  // Weights alternate 3,1 from the digit nearest the check digit.
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * One key per product: UPC-A and GTIN-14 collapse onto their EAN-13 form (leading zeros), EAN-8
 * stays eight digits. Returns null when the code is not a valid retail code.
 */
export function normalizeBarcode(raw: string): string | null {
  const code = raw.replace(/\D/g, "");
  if (!isValidEan(code)) return null;
  if (code.length === 8) return code;
  if (code.length === 12) return `0${code}`;
  if (code.length === 14) return code.startsWith("0") ? code.slice(1) : null;
  return code;
}

export type ScannedProduct = {
  code: string;
  name: string;
  brand: string | null;
  /** Per 100 g (or 100 ml) as the label states them. */
  per100: Macros;
  /** The maker's serving when the record carries one in grams or millilitres. */
  serving: { label: string; grams: number } | null;
};

/** The fields the lookup asks Open Food Facts for. */
export const OFF_FIELDS = "code,product_name,product_name_en,brands,quantity,serving_size,serving_quantity,nutriments";

type OffNutriments = Record<string, unknown>;
type OffProduct = {
  code?: unknown;
  product_name?: unknown;
  product_name_en?: unknown;
  brands?: unknown;
  serving_size?: unknown;
  serving_quantity?: unknown;
  nutriments?: OffNutriments;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Turns an Open Food Facts `/api/v2/product/{code}` body into a product, or null when the record
 * is missing, has no name, or carries no energy value (no nutrition data is not 0 kcal).
 */
export function parseOffProduct(body: unknown, fallbackCode?: string): ScannedProduct | null {
  if (!body || typeof body !== "object") return null;
  const root = body as { status?: unknown; product?: OffProduct };
  const p = root.product;
  if (!p || typeof p !== "object") return null;
  if (root.status != null && Number(root.status) !== 1) return null;

  const name = [p.product_name_en, p.product_name].map((v) => (typeof v === "string" ? v.trim() : "")).find(Boolean);
  if (!name) return null;
  const n = p.nutriments ?? {};

  let kcal = num(n["energy-kcal_100g"]);
  if (kcal == null) {
    const kj = num(n["energy-kj_100g"]) ?? (String(n["energy_unit"] ?? "").toLowerCase() === "kj" || n["energy-kcal_100g"] == null ? num(n["energy_100g"]) : null);
    if (kj != null) kcal = kj / 4.184;
  }
  if (kcal == null) return null;

  const per100: Macros = {
    calories: Math.round(clamp(kcal, 0, LIMITS.entryCalories.max)),
    proteinG: round1(clamp(num(n["proteins_100g"]) ?? 0, 0, LIMITS.entryMacro.max)),
    carbsG: round1(clamp(num(n["carbohydrates_100g"]) ?? 0, 0, LIMITS.entryMacro.max)),
    fatG: round1(clamp(num(n["fat_100g"]) ?? 0, 0, LIMITS.entryMacro.max)),
  };

  const brandRaw = typeof p.brands === "string" ? p.brands.split(",")[0].trim() : "";
  const code = typeof p.code === "string" && p.code ? p.code : (fallbackCode ?? "");

  return {
    code,
    name: name.slice(0, LIMITS.nameMax),
    brand: brandRaw ? brandRaw.slice(0, 80) : null,
    per100,
    serving: parseServing(p.serving_size, p.serving_quantity),
  };
}

/** "1 pot (170 g)" from serving_size "170 g" / "1 pot (170g)" and serving_quantity 170; null when the grams are unknown. */
export function parseServing(sizeRaw: unknown, quantityRaw: unknown): { label: string; grams: number } | null {
  const size = typeof sizeRaw === "string" ? sizeRaw.trim() : "";
  let grams = num(quantityRaw);
  if (grams == null) {
    const m = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i.exec(size);
    if (m) grams = num(m[1]);
  }
  if (grams == null || grams <= 0 || grams > 5000) return null;
  grams = round1(grams);
  const unit = /ml\b/i.test(size) ? "ml" : "g";
  const amount = `${formatGrams(grams)} ${unit}`;
  // A size like "1 pot (170 g)" keeps its words; a bare "170 g" becomes "1 serving (170 g)".
  const words = size.replace(/\(?\s*\d+(?:[.,]\d+)?\s*(g|ml)\s*\)?/i, "").replace(/\s+/g, " ").trim();
  const label = words ? `${words} (${amount})` : `1 serving (${amount})`;
  return { label: label.slice(0, LIMITS.servingLabelMax), grams };
}

export function formatGrams(g: number): string {
  return Number.isInteger(g) ? String(g) : String(round1(g));
}

export type ServingUnit = "product" | "100g";

/** The two ways to log a scanned product: the maker's serving (when known) and 100 g. */
export function servingOptions(product: Pick<ScannedProduct, "serving">): { unit: ServingUnit; label: string; grams: number }[] {
  const out: { unit: ServingUnit; label: string; grams: number }[] = [];
  if (product.serving) out.push({ unit: "product", label: product.serving.label, grams: product.serving.grams });
  out.push({ unit: "100g", label: "100 g", grams: 100 });
  return out;
}

/** Macros for `servings` × the chosen unit of a product stored per 100 g. */
export function macrosFor(per100: Macros, grams: number, servings: number): Macros {
  const f = (grams / 100) * servings;
  const r = (n: number) => Math.round(n * 10) / 10;
  return { calories: Math.round(per100.calories * f), proteinG: r(per100.proteinG * f), carbsG: r(per100.carbsG * f), fatG: r(per100.fatG * f) };
}

/**
 * What an entry is recomputed from when its servings change (S-32): a scanned product's or common
 * food's per-100 g values and the grams one serving stands for, a saved food's own per-serving
 * values, or nothing (the entry's own totals are rescaled). The server saves with it and the edit
 * sheet previews with it, so the preview is always the number that gets saved (E-18).
 */
export type ServingBasis = { per100: Macros; grams: number } | { perServing: Macros } | null;

/** An entry's macros at `servings`, from its basis (see `ServingBasis`). */
export function macrosForServings(entry: Macros & { servings: number }, basis: ServingBasis, servings: number): Macros {
  if (basis && "per100" in basis) return macrosFor(basis.per100, basis.grams, servings);
  if (basis && "perServing" in basis) return scaleMacros(basis.perServing, servings);
  return rescaleEntry(entry, entry.servings, servings);
}
