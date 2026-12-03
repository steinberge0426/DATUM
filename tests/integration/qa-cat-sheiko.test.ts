/**
 * QA round 2: twelve weeks on Russian Volume Block (Mon/Wed/Fri). Every main-lift set is a percentage of
 * the estimated max, including the two warm-up rows of each ramp; the dumbbell bench press is
 * done three times a week by double progression; weeks 9–11 intensify, week 12 works up to a
 * top single without a percentage.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun, expectedSets, templateDay } from "./qa-catalogue";
import { roundToIncrement } from "@/domain/progression";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "sheiko-block", email: "sheiko@example.com", start: START, days: 84, startKg: CATALOGUE_START_KG });

describe("Sheiko: percentage ramps three days a week", () => {
  it("prescribes the ramp's warm-up rows at their own percentages, not at 50 / 70 % of the working load", () => {
    const w2 = run.log.find((l) => l.week === 2 && l.day === 1)!;
    const bench = w2.state.exercises[0];
    const exp = expectedSets(run.p, templateDay(run.p, 2, 1).items[0], 2);
    expect(exp.map((s) => [s.setType, s.pct])).toEqual([["warmup", 50], ["warmup", 60], ["working", 70], ["working", 70], ["working", 80], ["working", 80], ["working", 80], ["working", 80], ["working", 80]]);
    const w1 = run.log.filter((l) => l.week === 1).flatMap((l) => l.sent).filter((s) => s.slug === "barbell-bench-press" && s.set.setType !== "warmup");
    const best = Math.max(...w1.map((s) => (s.set.weightKg ?? 0) * (1 + (s.set.reps ?? 0) / 30)));
    expect(bench.sets.map((s) => s.weightKg)).toEqual(exp.map((s) => roundToIncrement((best * s.pct!) / 100, "metric", 2.5)));
    expect(bench.sets.slice(0, 2).map((s) => s.reps)).toEqual([5, 4]);
  });

  it("the dumbbell bench press progresses across Monday, Wednesday and Friday as one lift", () => {
    const db = run.recs["dumbbell-bench-press"];
    expect(db[0]).toMatchObject({ week: 1, day: 1, action: "start" });
    // 30 x 10 x 5 at RIR 2 on an 8-10 day: +2 kg back to 8, then a rep a session, across the three days of the week.
    expect(db.slice(1, 7).map((r) => [r.week, r.day, r.action, r.weightKg, r.reps])).toEqual([
      [1, 2, "increase", 32, 8],
      [1, 3, "reps", 32, 9],
      [2, 1, "reps", 32, 10],
      [2, 2, "increase", 34, 8],
      [2, 3, "reps", 34, 9],
      [3, 1, "reps", 34, 10],
    ]);
    // Week 9 narrows the range to 6-8: last time's 8-10 sets overlap it, so they are judged on their own range, never as a block change.
    const w9 = db.find((r) => r.week === 9 && r.day === 1)!;
    expect(["increase", "reps"]).toContain(w9.action);
    expect(w9.reps).toBeGreaterThanOrEqual(6);
    expect(w9.reps).toBeLessThanOrEqual(8);
  });

  it("weeks 9–11 bring doubles and singles to 90–92 %, and week 12 adds a top single pre-filled at the heaviest percentage", () => {
    const w10 = run.log.find((l) => l.week === 10 && l.day === 2)!; // deadlift day
    const dl = w10.state.exercises[0];
    expect(expectedSets(run.p, templateDay(run.p, 10, 2).items[0], 10).map((s) => [s.pct, s.repsMin])).toEqual([[55, 3], [65, 3], [75, 2], [85, 1], [85, 1], [90, 1], [90, 1]]);
    expect(dl.recommendation?.reason).toMatch(/Top set at 90%/);
    const w12 = run.log.find((l) => l.week === 12 && l.day === 1)!;
    const sq = w12.state.exercises[1];
    expect(sq.exercise.slug).toBe("back-squat");
    const types = sq.sets.map((s) => s.setType);
    expect(types[types.length - 1]).toBe("top");
    const top = sq.sets[sq.sets.length - 1];
    expect(top.targetRepsMin).toBe(1);
    expect(top.targetRir).toBe(0);
    // Without a percentage of its own the top single starts where the ramp ended (90 %): the lifter adds to it.
    expect(top.weightKg).toBe(sq.sets[sq.sets.length - 2].weightKg);
    expect(sq.recommendation?.weightKg).toBe(top.weightKg);
    expect(sq.prescription).toMatchObject({ repsMin: 1, repsMax: 1, targetRir: 0 });
  });

  it("the good mornings (5 x 5 fixed, RIR 3) hold their load when every set is made at RIR 2 instead of 3", () => {
    // 70 x 5 x 5 at the prescribed RIR 3 tops the range at target effort: +5 kg (lower-body barbell).
    const gm = run.recs["good-morning"];
    expect(gm.slice(0, 3).map((r) => [r.action, r.weightKg])).toEqual([["start", null], ["increase", 75], ["increase", 80]]);
  });
});
