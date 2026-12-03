/**
 * Builds the common-foods data file from the USDA FoodData Central downloads.
 *
 *   npx tsx scripts/foods/build-common-foods.ts --sr <sr_legacy.json> [--foundation <foundation.json>] [--out <file>] [--suggest]
 *
 * Inputs are the unzipped JSON files from https://fdc.nal.usda.gov/download-datasets
 * ("SR Legacy" April 2018, and optionally the latest "Foundation Foods"). Nothing is fetched.
 *
 * For each entry in `common-foods.list.ts` it finds the USDA food by exact description, reads
 * energy (kcal), protein, carbohydrate, fat and fibre per 100 g, and picks the household servings.
 * It writes `src/server/data/common-foods.json` (or --out) and prints a report:
 *  - foods whose description did not match (with --suggest, the five closest USDA descriptions),
 *  - servings whose USDA weight is more than 10 % away from the expected grams, or not found,
 *  - foods whose stated kcal is more than 12 % away from 4/4/9 times the macros (a sanity check;
 *    fibre and alcohol explain small gaps, a large one usually means the wrong food).
 * It exits non-zero when any food is unmatched, so a refresh cannot ship a hole silently.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { COMMON_FOODS, type CommonFoodSpec, type Serving } from "./common-foods.list";

type FdcNutrient = { nutrient?: { id?: number; number?: string; unitName?: string }; amount?: number };
type FdcPortion = { amount?: number; modifier?: string; portionDescription?: string; gramWeight?: number; measureUnit?: { name?: string } };
type FdcFood = { fdcId: number; description: string; dataType?: string; publicationDate?: string; foodNutrients?: FdcNutrient[]; foodPortions?: FdcPortion[] };

/** FoodData Central nutrient ids. Foundation Foods often omit 1008 and give Atwater energy instead. */
const N = { kcal: 1008, kcalAtwaterGeneral: 2047, kcalAtwaterSpecific: 2048, protein: 1003, fat: 1004, carbs: 1005, fibre: 1079 } as const;

export type CommonFood = {
  key: string;
  name: string;
  group: string;
  state: "raw" | "cooked" | null;
  aliases: string[];
  /** Per 100 g. */
  per100: { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number | null };
  /** `from`: "usda" = USDA household measure; "unit" = an exact unit (oz); "typical" = our usual weight. */
  servings: { label: string; grams: number; from: "usda" | "unit" | "typical" }[];
  source: { dataset: "SR Legacy" | "Foundation"; fdcId: number; description: string };
};

function args() {
  const a = process.argv.slice(2);
  const get = (flag: string) => {
    const i = a.indexOf(flag);
    return i >= 0 ? a[i + 1] : undefined;
  };
  const sr = get("--sr");
  if (!sr) {
    console.error("Usage: tsx scripts/foods/build-common-foods.ts --sr <sr_legacy.json> [--foundation <foundation.json>] [--out <file>] [--suggest]");
    process.exit(2);
  }
  return { sr, foundation: get("--foundation"), out: get("--out") ?? "src/server/data/common-foods.json", suggest: a.includes("--suggest") };
}

function load(path: string, key: string): FdcFood[] {
  const body = JSON.parse(readFileSync(path, "utf8")) as Record<string, FdcFood[]>;
  const list = body[key];
  if (!Array.isArray(list)) throw new Error(`${path}: expected a top-level "${key}" array`);
  return list;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** USDA tags some SR Legacy names with this suffix; the list leaves it out. */
const FDP = /\s*\(includes foods for usda's food distribution program\)\s*$/i;
const matchKey = (s: string) => norm(s.replace(FDP, ""));
const tokens = (s: string) => new Set(norm(s).split(/[^a-z0-9%]+/).filter(Boolean));

function suggestions(want: string, foods: FdcFood[], n = 5): string[] {
  const w = tokens(want);
  return foods
    .map((f) => {
      const t = tokens(f.description);
      let hit = 0;
      for (const x of w) if (t.has(x)) hit++;
      return { f, score: hit / Math.max(w.size, t.size) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(({ f }) => `${f.fdcId}  ${f.description}`);
}

function nutrient(f: FdcFood, id: number): number | null {
  const hit = f.foodNutrients?.find((n) => n.nutrient?.id === id);
  return typeof hit?.amount === "number" && Number.isFinite(hit.amount) ? hit.amount : null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A portion's words without notes in brackets: "large (8\" to 8-7/8\" long)" -> "large". */
const portionWords = (p: FdcPortion) =>
  norm(String(p.modifier || p.portionDescription || p.measureUnit?.name || "").replace(/\s*\([^)]*\)/g, ""));

/**
 * Picks the USDA portion a serving names. A needle with a leading count ("4 spears", "0.5 fruit")
 * is compared with "<amount> <words>"; otherwise only single-unit portions count. An exact match
 * beats "starts with", which beats "contains", so "large" finds "large" and not "cup (4.86 large eggs)".
 */
function matchPortion(needleRaw: string, portions: FdcPortion[]): FdcPortion | null {
  const needle = norm(needleRaw);
  const counted = /^\d/.test(needle);
  let best: { p: FdcPortion; score: number } | null = null;
  for (const p of portions) {
    if (!p.gramWeight) continue;
    const amount = p.amount ?? 1;
    if (!counted && amount !== 1) continue;
    const text = counted ? `${amount} ${portionWords(p)}` : portionWords(p);
    const score = text === needle ? 3 : text.startsWith(`${needle} `) || text.startsWith(`${needle},`) ? 2 : text.includes(needle) ? 1 : 0;
    if (score > (best?.score ?? 0)) best = { p, score };
  }
  return best?.p ?? null;
}

function pickServing(spec: Serving, f: FdcFood): { serving: CommonFood["servings"][number]; warning?: string } {
  if (!spec.usda) return { serving: { label: spec.label, grams: spec.grams, from: /^\d+(\.\d+)? oz$/.test(spec.label) ? "unit" : "typical" } };
  const portion = matchPortion(spec.usda, f.foodPortions ?? []);
  if (!portion?.gramWeight) {
    return {
      serving: { label: spec.label, grams: spec.grams, from: "typical" },
      warning: `serving "${spec.label}": no USDA portion matching "${spec.usda}", kept ${spec.grams} g`,
    };
  }
  const grams = r1(portion.gramWeight);
  const gap = Math.abs(grams - spec.grams) / spec.grams;
  return {
    serving: { label: spec.label, grams, from: "usda" },
    warning: gap > 0.1 ? `serving "${spec.label}": USDA says ${grams} g, expected ${spec.grams} g` : undefined,
  };
}

function build(spec: CommonFoodSpec, f: FdcFood, dataset: CommonFood["source"]["dataset"], warn: (m: string) => void): CommonFood {
  const kcal = nutrient(f, N.kcal) ?? nutrient(f, N.kcalAtwaterSpecific) ?? nutrient(f, N.kcalAtwaterGeneral);
  const protein = nutrient(f, N.protein);
  const fat = nutrient(f, N.fat);
  const carbs = nutrient(f, N.carbs);
  if (kcal == null) warn("no energy value");
  if (protein == null || fat == null || carbs == null) warn("missing protein, carbs or fat (counted as 0)");
  const per100 = {
    calories: Math.round(kcal ?? 0),
    proteinG: r1(protein ?? 0),
    carbsG: r1(carbs ?? 0),
    fatG: r1(fat ?? 0),
    fibreG: nutrient(f, N.fibre) != null ? r1(nutrient(f, N.fibre)!) : null,
  };
  // Fibre is part of USDA's carbohydrate figure but yields about 2 kcal/g, not 4.
  const fibre = Math.min(per100.fibreG ?? 0, per100.carbsG);
  const implied = per100.proteinG * 4 + (per100.carbsG - fibre) * 4 + fibre * 2 + per100.fatG * 9;
  if (per100.calories > 20 && Math.abs(implied - per100.calories) / per100.calories > 0.12) {
    warn(`kcal ${per100.calories} vs 4/4/9 estimate ${Math.round(implied)}`);
  }
  const servings = spec.servings.map((s) => {
    const { serving, warning } = pickServing(s, f);
    if (warning) warn(warning);
    return serving;
  });
  return {
    key: spec.key,
    name: spec.name,
    group: spec.group,
    state: spec.state,
    aliases: spec.aliases ?? [],
    per100,
    servings,
    source: { dataset, fdcId: f.fdcId, description: f.description },
  };
}

function main() {
  const opt = args();
  const sr = load(opt.sr, "SRLegacyFoods");
  const fnd = opt.foundation ? load(opt.foundation, "FoundationFoods") : [];
  const byDesc = (list: FdcFood[]) => new Map(list.map((f) => [matchKey(f.description), f]));
  const srMap = byDesc(sr);
  const fndMap = byDesc(fnd);

  const out: CommonFood[] = [];
  const unmatched: string[] = [];
  const warnings: string[] = [];
  for (const spec of COMMON_FOODS) {
    const fromFoundation = spec.dataset === "foundation";
    const f = (fromFoundation ? fndMap : srMap).get(matchKey(spec.usda));
    if (!f) {
      unmatched.push(spec.key);
      console.log(`\nNOT FOUND  ${spec.key}: "${spec.usda}"`);
      if (opt.suggest) for (const line of suggestions(spec.usda, fromFoundation ? fnd : sr)) console.log(`   ${line}`);
      continue;
    }
    out.push(build(spec, f, fromFoundation ? "Foundation" : "SR Legacy", (m) => warnings.push(`${spec.key}: ${m}`)));
  }

  if (warnings.length) {
    console.log(`\n${warnings.length} things to check:`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
  console.log(`\n${out.length} of ${COMMON_FOODS.length} foods built; ${unmatched.length} not found.`);

  const file = resolve(opt.out);
  mkdirSync(dirname(file), { recursive: true });
  const payload = {
    source: "USDA FoodData Central (SR Legacy, April 2018" + (fnd.length ? "; Foundation Foods" : "") + "), public domain under CC0 1.0",
    builtFrom: [opt.sr, opt.foundation].filter(Boolean).map((p) => p!.replace(/\\/g, "/").split("/").pop()),
    foods: out,
  };
  writeFileSync(file, JSON.stringify(payload, null, 1) + "\n");
  console.log(`Wrote ${file}`);
  if (unmatched.length) process.exit(1);
}

main();
