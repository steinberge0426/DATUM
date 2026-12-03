/**
 * Eight weeks on Upper Lower Strength, the program of Johnsen & van den Tillaar 2021 (CC BY 4.0):
 * bench and squat twice a week (six sets, then five) climbing week by week through the study's
 * rep and load ranges, spread as a ramp across the sets, plus three sets of 8–12 at two in reserve.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun, expectedSets, templateDay } from "./qa-catalogue";
import { roundToIncrement } from "@/domain/progression";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "upper-lower-strength", email: "johnsen@example.com", start: START, days: 56, startKg: CATALOGUE_START_KG });

const session = (w: number, d: number) => run.log.find((l) => l.week === w && l.day === d)!;
const main = (w: number, d: number) => expectedSets(run.p, templateDay(run.p, w, d).items[0], w).filter((s) => s.setType !== "warmup");

describe("Upper Lower Strength: the study's weekly ranges as ramps", () => {
  it("trains Monday, Tuesday, Thursday and Friday", () => {
    expect(run.log).toHaveLength(32);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 2 || l.day === 4));
    expect(run.log.slice(0, 4).map((l) => l.name)).toEqual(["Upper A — Bench", "Lower A — Squat", "Upper B — Bench", "Lower B — Squat"]);
  });

  it("eleven bench and eleven squat sets a week", () => {
    for (const w of [1, 8]) {
      expect(main(w, 1).length + main(w, 3).length).toBe(11);
      expect(main(w, 2).length + main(w, 4).length).toBe(11);
    }
  });

  it("week 1 bench ramps 65 → 70% for 10 → 7 reps; week 8 squat 77.5 → 90% for 5 → 2", () => {
    expect(main(1, 1).map((s) => [s.pct, s.repsMin])).toEqual([[65, 10], [66, 9], [67, 9], [68, 8], [69, 8], [70, 7]]);
    expect(main(8, 2).map((s) => [s.pct, s.repsMin])).toEqual([[77.5, 5], [80, 4], [82.5, 4], [85, 3], [87.5, 3], [90, 2]]);
  });

  it("the top squat set follows the study's highest load each week", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((w) => Math.max(...main(w, 2).map((s) => s.pct!)))).toEqual([75, 80, 80, 87.5, 82.5, 85, 87.5, 90]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((w) => Math.max(...main(w, 1).map((s) => s.pct!)))).toEqual([70, 72.5, 75, 80, 82.5, 85, 87.5, 90]);
  });

  it("loads the ramp from the best estimated max so far", () => {
    const w8 = session(8, 2).state.exercises[0].sets.filter((s) => s.setType !== "warmup");
    const before = run.log.filter((l) => l.date < session(8, 2).date).flatMap((l) => l.sent).filter((s) => s.slug === "back-squat" && s.set.setType !== "warmup");
    const best = Math.max(...before.map((s) => (s.set.weightKg ?? 0) * (1 + (s.set.reps ?? 0) / 30)));
    expect(w8.map((s) => s.weightKg)).toEqual(main(8, 2).map((s) => roundToIncrement((best * s.pct!) / 100, "metric", 5)));
  });

  it("the accessories are three sets of 8–12 at two in reserve", () => {
    const row = session(2, 1).state.exercises[1];
    expect(row.exercise.slug).toBe("barbell-row");
    expect(row.sets.filter((s) => s.setType !== "warmup").map((s) => [s.targetRepsMin, s.targetRepsMax, s.targetRir])).toEqual([[8, 12, 2], [8, 12, 2], [8, 12, 2]]);
  });
});
