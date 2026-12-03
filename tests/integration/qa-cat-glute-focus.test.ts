/**
 * Eight weeks on Glute Focus (Bret Contreras's five-day split), Monday to Friday: a glutes day,
 * two lower days that also hit the glutes, two upper days, his sets and reps, push-ups as many as
 * you can, effort from two in reserve to one, and an easy week 8.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "glute-focus", email: "glutes@example.com", start: START, days: 56, startKg: CATALOGUE_START_KG });

const session = (w: number, d: number) => run.log.find((l) => l.week === w && l.day === d)!;

describe("Glute Focus: five days, glutes three times", () => {
  it("trains Monday to Friday and rests the weekend", () => {
    expect(run.log).toHaveLength(40);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 5));
    expect(run.log.slice(0, 5).map((l) => l.name)).toEqual(["Glutes", "Push — Chest, shoulders, triceps", "Quads & Glutes", "Pull — Back, rear delts, biceps", "Hamstrings & Glutes"]);
  });

  it("keeps the article's sets: 15, 15, 18, 15 and 16 a day", () => {
    expect([1, 2, 3, 4, 5].map((d) => session(2, d).sets)).toEqual([15, 15, 18, 15, 16]);
  });

  it("push-ups are three sets of as many as you can, with no load", () => {
    const pu = session(1, 2).state.exercises.find((e) => e.exercise.slug === "push-up")!;
    const sets = pu.sets.filter((s) => s.setType !== "warmup");
    expect(sets.map((s) => s.setType)).toEqual(["amrap", "amrap", "amrap"]);
    expect(sets.every((s) => s.weightKg == null)).toBe(true);
  });

  it("effort is two in reserve in weeks 1–3, one in weeks 4–7; week 8 drops a set and goes light", () => {
    const thrust = (w: number) => session(w, 1).state.exercises[0].sets.filter((s) => s.setType !== "warmup");
    expect(thrust(3).map((s) => s.targetRir)).toEqual([2, 2, 2]);
    expect(thrust(4).map((s) => s.targetRir)).toEqual([1, 1, 1]);
    expect(thrust(8).map((s) => s.targetRir)).toEqual([4, 4]);
    expect(run.recs["hip-thrust"].find((r) => r.week === 8)!.action).toBe("light");
  });

  it("hip thrusts progress by double progression", () => {
    const r = run.recs["hip-thrust"];
    expect(r[0].action).toBe("start");
    expect(r.slice(1, 7).some((x) => x.action === "increase")).toBe(true);
  });
});
