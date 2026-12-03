/**
 * The built-in common-foods catalogue, loaded once from `src/server/data/common-foods.json`
 * (built by `scripts/foods/build-common-foods.ts`; see docs/COMMON-FOODS.md).
 *
 * The foods are frozen in memory and are never database rows, so no request can change one.
 */
import "server-only";
import data from "@/server/data/common-foods.json";
import type { CommonFood } from "@/domain/common-foods";

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

export const COMMON_FOODS: readonly CommonFood[] = deepFreeze(data.foods as CommonFood[]);

const byKey = new Map(COMMON_FOODS.map((f) => [f.key, f]));

export function getCommonFood(key: string): CommonFood | null {
  return byKey.get(key) ?? null;
}
