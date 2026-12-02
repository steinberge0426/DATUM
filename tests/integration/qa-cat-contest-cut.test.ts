/**
 * QA round 2: five weeks on Contest Cut (Mon/Tue/Thu/Fri): upper/lower twice a week with a
 * conditioning finisher logged in calories (rowing machine, assault bike), four intervals in
 * weeks 1–4 and six from week 5.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "contest-cut", email: "cut@example.com", start: START, days: 35, startKg: CATALOGUE_START_KG });

describe("Contest Cut: heavy lifts and calorie finishers", () => {
  it("finishes every day with intervals logged in calories: 4 sets in weeks 1–4, 6 from week 5, no reps, no load, no record", async () => {
    const upper = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!;
    const rower = (w: number) => upper(w).state.exercises.find((e) => e.exercise.slug === "rowing-machine")!;
    expect(rower(1).exercise.trackingType).toBe("calories");
    expect(rower(1).sets.map((s) => [s.setType, s.durationSec, s.calories, s.reps, s.weightKg])).toEqual(Array(4).fill(["working", 30, null, null, null]));
    expect(rower(5).sets).toHaveLength(6);
    expect(rower(1).recommendation).toBeNull();
    const sent = upper(1).sent.filter((s) => s.slug === "rowing-machine");
    expect(sent.map((s) => [s.set.calories, s.set.reps, s.set.weightKg, s.set.rir])).toEqual(Array(4).fill([12, null, null, null]));
    const H = await import("@/server/services/history");
    const log = await H.exerciseLog(run.user.id, run.exId.get("rowing-machine")!, "epley");
    expect(log).toHaveLength(10);
    expect(log.map((s) => s.totalCalories).sort((a, b) => a! - b!)).toEqual([...Array(8).fill(48), 72, 72]);
    const A = await import("@/server/services/analytics");
    expect((await A.recordsOverview(run.user.id)).perExercise.find((p) => p.exercise.slug === "rowing-machine")).toBeUndefined();
    // Previous shows the calories burned per interval (S-30).
    expect(rower(2).previous?.sets.map((s) => s.calories)).toEqual([12, 12, 12, 12]);
  });

  it("keeps the main lifts on full double progression while the accessories move to RIR 1 from week 5", () => {
    expect(run.recs["barbell-bench-press"].map((r) => [r.action, r.weightKg])).toEqual([["start", null], ["increase", 95], ["reps", 95], ["reps", 95], ["increase", 97.5]]);
    const lat = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!.state.exercises.find((e) => e.exercise.slug === "lateral-raise")!;
    expect(lat(4).sets[0].targetRir).toBe(2);
    expect(lat(5).sets[0].targetRir).toBe(1);
  });
});
