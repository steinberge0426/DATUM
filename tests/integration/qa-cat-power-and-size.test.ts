/**
 * Twelve weeks on Power and Size (Layne Norton's PHAT), Mon/Tue/Thu/Fri/Sat: two heavy days and
 * three high-rep days opening with six fast triples, the heavy lifts swapping every three weeks,
 * no failure in weeks 1–3, the last set of each high-rep exercise to failure after that, and a
 * week-12 deload at about two thirds of the usual weights. The sets are Norton's, uncut.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "power-and-size", email: "phat@example.com", start: START, days: 84, startKg: CATALOGUE_START_KG });

const session = (w: number, d: number) => run.log.find((l) => l.week === w && l.day === d)!;
const working = (w: number, d: number) => session(w, d).state.exercises.map((e) => e.sets.filter((s) => s.setType !== "warmup"));

describe("Power and Size: heavy days, high-rep days, rotation and deload", () => {
  it("trains five days with Wednesday and Sunday off", () => {
    expect(run.log).toHaveLength(60);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 2 || l.day === 5));
    expect(run.log.map((l) => l.name)).toEqual(Array.from({ length: 60 }, (_, i) => ["Upper — Heavy", "Lower — Heavy", "Back & Shoulders — Volume", "Legs — Volume", "Chest & Arms — Volume"][i % 5]));
  });

  it("keeps Norton's sets: 21, 17, 24, 28 and 28 working sets a day", () => {
    for (const w of [1, 5, 11]) expect([1, 2, 3, 4, 5].map((d) => session(w, d).sets), `week ${w}`).toEqual([21, 17, 24, 28, 28]);
  });

  it("swaps the heavy squat and press every three weeks, and the speed sets follow them", () => {
    const squat = (w: number) => session(w, 2).state.exercises[0].exercise.slug;
    const press = (w: number) => session(w, 1).state.exercises[3].exercise.slug;
    expect([1, 3, 4, 6, 7, 9, 10, 12].map(squat)).toEqual(["back-squat", "back-squat", "front-squat", "front-squat", "back-squat", "back-squat", "front-squat", "front-squat"]);
    expect([1, 4, 7, 10].map(press)).toEqual(["dumbbell-bench-press", "barbell-bench-press", "dumbbell-bench-press", "barbell-bench-press"]);
    for (let w = 1; w <= 12; w++) {
      expect(session(w, 4).state.exercises[0].exercise.slug).toBe(squat(w));
      expect(session(w, 5).state.exercises[0].exercise.slug).toBe(press(w));
      expect(session(w, 3).state.exercises[0].exercise.slug).toBe("barbell-row");
    }
  });

  it("opens each high-rep day with six fast triples at 60% (40% in the deload), 90 s apart", () => {
    for (const w of [2, 6, 12]) {
      for (const d of [3, 4, 5]) {
        const speed = session(w, d).state.exercises[0];
        const sets = speed.sets.filter((s) => s.setType !== "warmup");
        expect(sets).toHaveLength(6);
        expect(sets.every((s) => s.targetRepsMin === 3 && s.targetRepsMax === 3)).toBe(true);
        expect(speed.restSec).toBe(90);
        expect(sets.every((s) => s.targetRir === 4)).toBe(true);
      }
    }
  });

  it("no set goes to failure in weeks 1–3; from week 4 the last set of each high-rep exercise does, never on the heavy days", () => {
    for (let w = 1; w <= 3; w++) for (let d = 1; d <= 5; d++) expect(working(w, d).flat().some((s) => s.setType === "failure"), `week ${w} day ${d}`).toBe(false);
    for (let w = 4; w <= 11; w++) {
      for (const d of [1, 2]) expect(working(w, d).flat().some((s) => s.setType === "failure")).toBe(false);
      for (const d of [3, 4, 5]) {
        const ex = working(w, d);
        // The speed sets are not taken to failure; every exercise after them ends on one failure set.
        expect(ex[0].some((s) => s.setType === "failure")).toBe(false);
        for (const sets of ex.slice(1)) expect(sets.map((s) => s.setType)).toEqual([...Array(sets.length - 1).fill("working"), "failure"]);
      }
    }
    const incline3 = working(3, 5)[1];
    expect(incline3.map((s) => s.targetRir)).toEqual([2, 2, 1]);
    const incline4 = working(4, 5)[1];
    expect(incline4.map((s) => s.targetRir)).toEqual([1, 1, 0]);
  });

  it("the heavy sets are three sets of three to five with five minutes' rest", () => {
    const row = session(5, 1).state.exercises[0];
    expect(row.restSec).toBe(300);
    expect(row.sets.filter((s) => s.setType !== "warmup").map((s) => [s.targetRepsMin, s.targetRepsMax])).toEqual([[3, 5], [3, 5], [3, 5]]);
  });

  it("week 12 keeps every set at about two thirds of the usual weight; bodyweight lifts stay easy", () => {
    for (let d = 1; d <= 5; d++) {
      const day = session(12, d);
      expect(day.sets).toBe(session(11, d).sets);
      for (const ex of day.state.exercises) {
        const sets = ex.sets.filter((s) => s.setType !== "warmup");
        expect(sets.every((s) => s.targetRir === 4), `${ex.exercise.slug}`).toBe(true);
        if (ex.exercise.trackingType === "weight_reps") expect(sets.every((s) => s.weightKg != null && s.weightKg > 0), `${ex.exercise.slug} loads`).toBe(true);
      }
    }
    // The heavy row at 55.5% of its estimated max is lighter than its week-11 heavy sets.
    const top = (w: number) => Math.max(...session(w, 1).sent.filter((s) => s.slug === "barbell-row" && s.set.setType !== "warmup").map((s) => s.set.weightKg ?? 0));
    expect(top(12)).toBeLessThan(top(11));
  });
});
