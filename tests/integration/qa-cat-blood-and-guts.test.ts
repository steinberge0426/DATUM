/**
 * QA round 2: eight weeks on Blood and Guts (Mon/Tue/Thu/Fri): one or two warm-ups then a single
 * working set per lift. Weeks 1–3 stop a rep short (set type "working"), weeks 4–7 go to failure
 * (set type "failure"), week 8 is two moderate sets. Progression must read the failure set like
 * any other working set; the rep-range edges are walked on the machine chest press.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday
// Machine chest press (6-10): top the range, then miss by one, then miss badly, then top it again.
const CHEST_PRESS_REPS: Record<number, number> = { 1: 10, 2: 5, 3: 4, 4: 10, 5: 7 };

const run = describeProgramRun({
  slug: "blood-and-guts",
  email: "yates@example.com",
  start: START,
  days: 56,
  startKg: CATALOGUE_START_KG,
  plan: ({ slug, week }) => (slug === "machine-chest-press" && CHEST_PRESS_REPS[week] ? { startKg: CATALOGUE_START_KG[slug], reps: CHEST_PRESS_REPS[week] } : { startKg: CATALOGUE_START_KG[slug] }),
});

describe("Blood and Guts: one all-out set", () => {
  it("materialises warm-ups plus one working set, which becomes a failure set from week 4 and two moderate sets in week 8", () => {
    const incline = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!.state.exercises[0];
    expect(incline(1).sets.map((s) => [s.setType, s.targetRir])).toEqual([["warmup", null], ["warmup", null], ["working", 1]]);
    expect(incline(4).sets.map((s) => [s.setType, s.targetRir])).toEqual([["warmup", null], ["warmup", null], ["failure", 0]]);
    expect(incline(8).sets.map((s) => [s.setType, s.targetRir])).toEqual([["warmup", null], ["warmup", null], ["working", 3], ["working", 3]]);
    expect(incline(4).technique).toBe("failure");
    expect(incline(4).prescription).toMatchObject({ sets: 1, repsMin: 6, repsMax: 8, targetRir: 0 });
  });

  it("progresses from the failure set: double progression keeps moving through weeks 4-7 (S-29)", () => {
    // 75 x 8 tops 6-8 -> +2.5 back to 6 -> a rep a week -> 8 reps in week 4 (the first failure set) -> +2.5 again.
    const r = run.recs["incline-barbell-bench-press"];
    expect(r.map((x) => [x.week, x.action, x.weightKg, x.reps])).toEqual([
      [1, "start", null, 8],
      [2, "increase", 77.5, 6],
      [3, "reps", 77.5, 7],
      [4, "reps", 77.5, 8],
      [5, "increase", 80, 6], // judged on week 4's failure set, not frozen on week 3
      [6, "reps", 80, 7],
      [7, "reps", 80, 8],
      [8, "hold", 80, 8], // week 8 asks for RIR 3; week 7's all-out 8 was harder than that
    ]);
    // "Previous" and the engine's judged set both come from the failure set once there is one.
    const w5 = r.find((x) => x.week === 5)!;
    expect(w5.prevTop).toEqual({ weightKg: 77.5, reps: 8 });
    expect(w5.previous?.sets.filter((s) => s.setType !== "warmup").map((s) => [s.setType, s.weightKg, s.reps, s.rir])).toEqual([["failure", 77.5, 8, 0]]);
    // The session summary counts the failure set as the working set it is.
    const w4 = run.log.find((l) => l.week === 4 && l.day === 1)!;
    expect(w4.summary.lifts.find((l) => l.slug === "incline-barbell-bench-press")).toMatchObject({ topWeightKg: 77.5, topReps: 8, delta: { kind: "reps", value: 1 } });
    expect(w4.summary.sets).toBe(8); // one working set per lift, eight lifts
    const w7 = run.log.find((l) => l.week === 7 && l.day === 1)!;
    expect(w7.summary.lifts.find((l) => l.slug === "incline-barbell-bench-press")).toMatchObject({ topWeightKg: 80, topReps: 8, delta: { kind: "reps", value: 1 } });
  });

  it("walks the rep-range edges on a single set: top -> add load; one under -> hold; a third flat session -> deload; top again -> add", () => {
    const r = run.recs["machine-chest-press"];
    expect(r.map((x) => [x.week, x.action, x.weightKg, x.reps])).toEqual([
      [1, "start", null, 10],
      [2, "increase", 82, 6], // 80 x 10 at RIR 1 topped 6-10
      [3, "hold", 82, 6], // 5 reps: just under 6, same load
      [4, "deload", 74, 10], // 4 reps, and no e1RM progress in three sessions: 10 % off
      [5, "increase", 76, 6], // 74 x 10 to failure topped the range again
      [6, "reps", 76, 8], // 7 reps inside the range: same load, one more rep
      [7, "reps", 76, 9],
      [8, "reps", 76, 10],
    ]);
    expect(r[2].reason).toMatch(/Just under 6 reps last time/);
    expect(r[3].reason).toMatch(/No progress in 3 sessions/);
  });

  it("the single-set day's deadlift (8-10, one set) and the back extension (bodyweight) behave", () => {
    const dl = run.recs["deadlift"];
    expect(dl.slice(0, 3).map((x) => [x.action, x.weightKg, x.reps])).toEqual([["start", null, 10], ["increase", 155, 8], ["reps", 155, 9]]);
    const back = run.log.find((l) => l.week === 1 && l.day === 2)!.state.exercises.find((e) => e.exercise.slug === "back-extension")!;
    expect(back.exercise.trackingType).toBe("bodyweight_reps");
    expect(back.sets.map((s) => s.setType)).toEqual(["working"]); // no warm-up rows for bodyweight work
  });
});
