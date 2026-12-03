/**
 * DRAFT — builds the common-foods data file from the USDA FoodData Central downloads.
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
  servings: { label: string; grams: number }[];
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

function pickServing(spec: Serving, f: FdcFood): { serving: { label: string; grams: number }; warning?: string } {
  if (!spec.usda) return { serving: { label: spec.label, grams: spec.grams } };
  const needle = norm(spec.usda);
  const portion = f.foodPortions?.find((p) => {
    const text = norm([p.amount, p.modifier, p.portionDescription, p.measureUnit?.name].filter((x) => x != null && x !== "undetermined").join(" "));
    return text.includes(needle);
  });
  if (!portion?.gramWeight) {
    return { serving: { label: spec.label, grams: spec.grams }, warning: `serving "${spec.label}": no USDA portion matching "${spec.usda}", kept ${spec.grams} g` };
  }
  // USDA weights are for `amount` units ("0.5 cup"); scale to one.
  const grams = r1(portion.gramWeight / (portion.amount && portion.amount > 0 ? portion.amount : 1));
  const gap = Math.abs(grams - spec.grams) / spec.grams;
  return {
    serving: { label: spec.label, grams },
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
  const implied = per100.proteinG * 4 + per100.carbsG * 4 + per100.fatG * 9;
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
  const byDesc = (list: FdcFood[]) => new Map(list.map((f) => [norm(f.description), f]));
  const srMap = byDesc(sr);
  const fndMap = byDesc(fnd);

  const out: CommonFood[] = [];
  const unmatched: string[] = [];
  const warnings: string[] = [];
  for (const spec of COMMON_FOODS) {
    const fromFoundation = spec.dataset === "foundation";
    const f = (fromFoundation ? fndMap : srMap).get(norm(spec.usda));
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
