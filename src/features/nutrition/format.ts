import { formatNumber } from "@/domain/units";
import type { Macros } from "@/domain/nutrition";

/** "2,340" */
export const fmtKcal = (n: number) => formatNumber(Math.round(n));

/** Grams: whole numbers from 10 g up, one decimal below. */
export const fmtG = (n: number) => (Math.abs(n) >= 10 ? formatNumber(Math.round(n)) : formatNumber(Math.round(n * 10) / 10, 1));

/** "1.5" / "0.25" */
export const fmtServings = (n: number) => formatNumber(n, 2);

/** "Protein 48 g, carbs 70 g, fat 18 g" — the plain-words line (design review D-3: no "P · C · F"). */
export const macroSentence = (m: Pick<Macros, "proteinG" | "carbsG" | "fatG">) => `Protein ${fmtG(m.proteinG)} g, carbs ${fmtG(m.carbsG)} g, fat ${fmtG(m.fatG)} g`;

/** The three pills under a food: label and grams, in order protein, carbs, fat. */
export const macroPills = (m: Pick<Macros, "proteinG" | "carbsG" | "fatG">): { key: "protein" | "carbs" | "fat"; text: string }[] => [
  { key: "protein", text: `Protein ${fmtG(m.proteinG)} g` },
  { key: "carbs", text: `Carbs ${fmtG(m.carbsG)} g` },
  { key: "fat", text: `Fat ${fmtG(m.fatG)} g` },
];

/** @deprecated "P 48 · C 70 · F 18" — use `macroSentence` / `macroPills`; the nutrition screens migrate in their own pass. */
export const macroLine = (m: Pick<Macros, "proteinG" | "carbsG" | "fatG">) => `P ${fmtG(m.proteinG)} · C ${fmtG(m.carbsG)} · F ${fmtG(m.fatG)}`;

/** Full words for screen readers. */
export const macroLabel = (m: Macros) =>
  `${fmtKcal(m.calories)} kilocalories, ${fmtG(m.proteinG)} grams protein, ${fmtG(m.carbsG)} grams carbs, ${fmtG(m.fatG)} grams fat`;
