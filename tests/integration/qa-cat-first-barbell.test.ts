/**
 * QA round 2: four weeks on First Barbell (Mon/Wed/Fri, A/B/A then B/A/B). Novice linear
 * progression: every lift adds one increment every session it is made, the deadlift from a
 * single hard set after warm-ups, and the plank is a timed hold with no load or reps.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-02-02"; // Monday

const run = describeProgramRun({ slug: "first-barbell", email: "novice@example.com", start: START, days: 28, startKg: CATALOGUE_START_KG });

describe("First Barbell: A/B alternation and linear progression", () => {
  it("alternates A, B, A then B, A, B, and the squat is in every session", () => {
    expect(run.log.map((l) => l.name.slice(0, 5))).toEqual(["Day A", "Day B", "Day A", "Day B", "Day A", "Day B", "Day A", "Day B", "Day A", "Day B", "Day A", "Day B"]);
    expect(run.log.every((l) => l.sent.some((s) => s.slug === "back-squat"))).toBe(true);
  });

  it("adds one increment to every made lift, every session: squat +5 kg, presses and rows +2.5 kg", () => {
    const loads = (slug: string) => run.recs[slug].map((r) => [r.action, r.weightKg]);
    expect(loads("back-squat")).toEqual([["start", null], ...Array.from({ length: 11 }, (_, i) => ["increase", 125 + 5 * i])]);
    expect(loads("barbell-bench-press")).toEqual([["start", null], ...Array.from({ length: 5 }, (_, i) => ["increase", 95 + 2.5 * i])]);
    expect(loads("overhead-press")).toEqual([["start", null], ...Array.from({ length: 5 }, (_, i) => ["increase", 57.5 + 2.5 * i])]);
    expect(loads("barbell-row")).toEqual([["start", null], ...Array.from({ length: 5 }, (_, i) => ["increase", 82.5 + 2.5 * i])]);
    // The deadlift is one working set after three warm-ups; progression reads that one set.
    expect(loads("deadlift")).toEqual([["start", null], ...Array.from({ length: 5 }, (_, i) => ["increase", 155 + 5 * i])]);
    const dl = run.log[1].state.exercises.find((e) => e.exercise.slug === "deadlift")!;
    expect(dl.sets.map((s) => s.setType)).toEqual(["warmup", "warmup", "warmup", "working"]);
    expect(dl.prescription).toMatchObject({ sets: 1, repsMin: 5, repsMax: 5 });
    // Warm-ups are pre-filled at 50 % and 70 % of the working load once a load is known.
    const sq = run.log[1].state.exercises[0];
    expect(sq.sets.map((s) => s.weightKg)).toEqual([62.5, 87.5, 125, 125, 125]);
  });

  it("the plank is a timed hold: seconds only, no load, no reps, no record, but a best duration in the log", async () => {
    const plankDays = run.log.filter((l) => l.sent.some((s) => s.slug === "plank"));
    expect(plankDays.length).toBe(6); // every Day A
    const first = plankDays[0].state.exercises.find((e) => e.exercise.slug === "plank")!;
    expect(first.sets.map((s) => [s.setType, s.durationSec, s.reps, s.weightKg, s.targetRepsMin])).toEqual([["working", 40, null, null, null], ["working", 40, null, null, null]]);
    expect(first.recommendation).toBeNull();
    expect(first.prescription).toMatchObject({ sets: 2, durationSec: 40 });
    const sent = plankDays[0].sent.filter((s) => s.slug === "plank");
    expect(sent.map((s) => [s.set.durationSec, s.set.reps, s.set.weightKg, s.set.rir])).toEqual([[40, null, null, null], [40, null, null, null]]);
    // Timed sets count as sets but add no reps and no volume.
    const summary = plankDays[0].summary;
    expect(summary.sets).toBe(plankDays[0].sent.filter((s) => s.set.setType !== "warmup").length);
    // "Previous" carries the seconds held (S-30), and the history log has a best duration.
    const second = plankDays[1].state.exercises.find((e) => e.exercise.slug === "plank")!;
    expect(second.previous?.sets.map((s) => [s.durationSec, s.weightKg, s.reps])).toEqual([[40, null, null], [40, null, null]]);
    const H = await import("@/server/services/history");
    const log = await H.exerciseLog(run.user.id, run.exId.get("plank")!, "epley");
    expect(log).toHaveLength(6);
    expect(log.every((s) => s.bestDurationSec === 40 && s.volumeKg === 0 && s.topWeightKg == null)).toBe(true);
    const A = await import("@/server/services/analytics");
    const ov = await A.recordsOverview(run.user.id);
    expect(ov.perExercise.find((p) => p.exercise.slug === "plank")).toBeUndefined();
    // The summary lists the plank as a lift held (no load to compare), never as a weight delta.
    expect(summary.lifts.find((l) => l.slug === "plank")).toMatchObject({ topWeightKg: null, topReps: null });
  });
});
