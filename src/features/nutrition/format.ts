import { formatNumber } from "@/domain/units";
import type { Macros } from "@/domain/nutrition";

/** "2,340" */
export const fmtKcal = (n: number) => formatNumber(Math.round(n));

/** Grams: whole numbers from 10 g up, one decimal below. */
export const fmtG = (n: number) => (Math.abs(n) >= 10 ? formatNumber(Math.round(n)) : formatNumber(Math.round(n * 10) / 10, 1));

/** "1.5" / "0.25" */
export const fmtServings = (n: number) => formatNumber(n, 2);

/** "P 48 · C 70 · F 18" */
export const macroLine = (m: Pick<Macros, "proteinG" | "carbsG" | "fatG">) => `P ${fmtG(m.proteinG)} · C ${fmtG(m.carbsG)} · F ${fmtG(m.fatG)}`;

/** Full words for screen readers. */
export const macroLabel = (m: Macros) =>
  `${fmtKcal(m.calories)} kilocalories, ${fmtG(m.proteinG)} grams protein, ${fmtG(m.carbsG)} grams carbs, ${fmtG(m.fatG)} grams fat`;
