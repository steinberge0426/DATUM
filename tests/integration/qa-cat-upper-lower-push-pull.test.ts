/**
 * Ten weeks on Upper Lower Push Pull (Eric Helms's Pyramid intermediate bodybuilding program),
 * Mon/Tue/Thu/Fri/Sat: the first set of every exercise two reps short of failure, the rest one
 * short at the same weight, and a week-10 deload that cuts the sets but keeps weights and effort.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "upper-lower-push-pull", email: "pyramid@example.com", start: START, days: 70, startKg: CATALOGUE_START_KG });

const session = (w: number, d: number) => run.log.find((l) => l.week === w && l.day === d)!;

describe("Upper Lower Push Pull: first set sets the weight, a lighter deload", () => {
  it("trains Monday, Tuesday, Thursday, Friday and Saturday, never more than three days running", () => {
    expect(run.log).toHaveLength(50);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 2 || l.day === 5));
    expect(run.log.map((l) => l.name)).toEqual(Array.from({ length: 50 }, (_, i) => ["Lower — Strength", "Upper — Strength", "Lower — Volume", "Push", "Pull"][i % 5]));
  });

  it("keeps the book's sets: 19, 20, 17, 12 and 11 working sets a day", () => {
    expect([1, 2, 3, 4, 5].map((d) => session(1, d).sets)).toEqual([19, 20, 17, 12, 11]);
  });

  it("the first set of every exercise is two reps in reserve and the others one", () => {
    for (let d = 1; d <= 5; d++) {
      for (const ex of session(3, d).state.exercises) {
        const rir = ex.sets.filter((s) => s.setType !== "warmup").map((s) => s.targetRir);
        expect(rir, ex.exercise.slug).toEqual([2, ...Array(rir.length - 1).fill(1)]);
      }
    }
  });

  it("week 10 cuts the sets by about 40% and keeps the weights: the engine does not call it light", () => {
    expect([1, 2, 3, 4, 5].map((d) => session(10, d).sets)).toEqual([11, 12, 11, 8, 7]);
    const squat10 = session(10, 1).state.exercises[0].sets.filter((s) => s.setType !== "warmup");
    expect(squat10).toHaveLength(2);
    expect(squat10.map((s) => s.targetRir)).toEqual([2, 1]);
    const r10 = run.recs["back-squat"].find((r) => r.week === 10)!;
    expect(r10.action).not.toBe("light");
    expect(run.p.weekName(10).deload).toBe(true);
  });

  it("the squat climbs by double progression on its 3–5 range", () => {
    const sq = run.recs["back-squat"];
    expect(sq[0]).toMatchObject({ week: 1, action: "start" });
    expect(sq.some((r) => r.action === "increase")).toBe(true);
    const loads = sq.map((r) => r.weightKg).filter((x): x is number => x != null);
    expect(loads[loads.length - 1]).toBeGreaterThan(CATALOGUE_START_KG["back-squat"]);
  });
});
