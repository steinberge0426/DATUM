import { describe, expect, it } from "vitest";
import { estimateTargets, isISODate, macroCalories, progressAgainst, rescaleEntry, summarizeWeek } from "@/domain/nutrition";

describe("nutrition domain", () => {
  it("validates calendar dates strictly", () => {
    expect(isISODate("2026-12-01")).toBe(true);
    expect(isISODate("2026-02-31")).toBe(false);
    expect(isISODate("2026-1-01")).toBe(false);
    expect(isISODate(undefined)).toBe(false);
  });

  it("reports remaining and over amounts", () => {
    expect(progressAgainst(2340, 2600)).toMatchObject({ remaining: 260, over: 0 });
    expect(progressAgainst(2740, 2600)).toMatchObject({ remaining: 0, over: 140 });
  });

  it("rescales stored totals between serving counts", () => {
    expect(rescaleEntry({ calories: 555, proteinG: 60, carbsG: 0, fatG: 34.5 }, 1.5, 1)).toEqual({ calories: 370, proteinG: 40, carbsG: 0, fatG: 23 });
  });

  it("averages and balances logged days only", () => {
    const d = (date: string, calories: number, logged = true) => ({ date, calories, proteinG: 150, carbsG: 0, fatG: 0, logged });
    const s = summarizeWeek([d("a", 2400), d("b", 2800), d("c", 0, false)], 2600);
    expect(s).toEqual({ loggedDays: 2, totalDays: 3, avgCalories: 2600, avgProteinG: 150, calorieBalance: 0 });
    expect(summarizeWeek([d("a", 2400)], null).calorieBalance).toBeNull();
  });

  it("estimates targets from bodyweight and keeps the current calorie target", () => {
    const e = estimateTargets(81.5, 2600);
    expect(e).toMatchObject({ calories: 2600, proteinG: 130, fatG: 75, proteinPerKg: 1.6 });
    expect(estimateTargets(81.5, 2600, "lose_fat")).toMatchObject({ proteinG: 180, proteinPerKg: 2.2 });
    expect(macroCalories(e)).toBeLessThanOrEqual(2610);
    expect(estimateTargets(80, null).calories).toBe(2650);
  });
});
