/**
 * QA round 2: twelve weeks on Strongman Base (Mon/Tue/Thu/Sat). Three strength blocks (fives,
 * fours, top triples with back-offs) with Easy weeks 4 and 8 and a Test week 12, and an events day
 * with distance sets (yoke, farmer's carry, sandbag: metres only), a timed plank, rotating stone
 * reps and strongman equipment.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "strongman-base", email: "mills@example.com", start: START, days: 84, startKg: CATALOGUE_START_KG });

describe("Strongman Base: blocks, Easy weeks, the Test week and the events day", () => {
  it("prescribes fives, then fours, then top triples with back-offs, light fives in weeks 4 and 8, and a top double or triple in week 12", () => {
    const fs = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!.state.exercises[0]; // front squat
    const shape = (w: number) => fs(w).sets.map((s) => `${s.setType}:${s.targetRepsMin}-${s.targetRepsMax}@${s.targetRir}`);
    expect(shape(1)).toEqual(["warmup:8-8@null", "warmup:5-5@null", ...Array(5).fill("working:5-5@3")]);
    expect(shape(3)).toEqual(["warmup:8-8@null", "warmup:5-5@null", ...Array(5).fill("working:5-5@2")]);
    expect(shape(4)).toEqual(["warmup:8-8@null", "warmup:5-5@null", ...Array(3).fill("working:5-5@4")]);
    expect(shape(5)).toEqual(["warmup:8-8@null", "warmup:5-5@null", "warmup:5-5@null", ...Array(4).fill("working:4-4@2")]);
    expect(shape(9)).toEqual(["warmup:8-8@null", "warmup:5-5@null", "warmup:5-5@null", "top:3-3@2", "backoff:5-5@2", "backoff:5-5@2", "backoff:5-5@2"]);
    expect(shape(12)).toEqual(["warmup:8-8@null", "warmup:5-5@null", "warmup:5-5@null", "top:2-3@1"]);
  });

  it("the front squat climbs through the blocks: +5 kg per made week, 85 % in the Easy weeks, the new rep target estimated from the e1RM at a block change (S-31)", () => {
    const r = run.recs["front-squat"];
    expect(r.map((x) => [x.week, x.action])).toEqual([
      [1, "start"],
      [2, "increase"],
      [3, "increase"],
      [4, "light"],
      [5, "start"], // 5s -> 4s: a new rep target, estimated from week 3's e1RM (week 4 was light)
      [6, "increase"],
      [7, "increase"],
      [8, "light"],
      [9, "start"], // 4s -> top triples
      [10, "increase"],
      [11, "increase"],
      [12, "increase"], // triples -> a top double or triple at RIR 1: the ranges overlap at 3, judged as a made triple
    ]);
    expect(r.slice(0, 4).map((x) => x.weightKg)).toEqual([null, 105, 110, 92.5]);
    // Week 5: 110 x 5 at RIR 2 is a 7-rep capacity -> e1RM 135.7 -> a four at RIR 2 (6-rep capacity) = 113 -> 112.5.
    expect(r[4].weightKg).toBe(112.5);
    expect(r[4].reason).toMatch(/New rep target/);
    expect(r[5].weightKg).toBe(117.5);
    expect(r[6].weightKg).toBe(122.5);
    // Week 9: 122.5 x 4 at RIR 1 -> e1RM 142.9 -> a triple at RIR 2 = 121.7 -> 122.5 (the heavier reserve keeps the load).
    expect(r[8].weightKg).toBe(122.5);
    expect(r[9].weightKg).toBe(127.5);
    expect(r[10].weightKg).toBe(132.5);
    expect(r[11]).toMatchObject({ weightKg: 137.5, reps: 2 });
    // Back-off sets sit at 85 % of the top set.
    const w10 = run.log.find((l) => l.week === 10 && l.day === 1)!.state.exercises[0];
    const top = w10.sets.find((s) => s.setType === "top")!;
    const backoffs = w10.sets.filter((s) => s.setType === "backoff");
    expect(backoffs.every((s) => s.weightKg === Math.round((top.weightKg! * 0.85) / 2.5) * 2.5)).toBe(true);
    expect(backoffs.every((s) => s.reps === 5)).toBe(true);
  });

  it("carries are logged in metres only: counted as sets, no reps, no volume, no records, and 'previous' keeps the metres (S-30)", async () => {
    const events = run.log.filter((l) => l.day === 4);
    expect(events).toHaveLength(12);
    const first = events[0].state.exercises;
    expect(first.map((e) => [e.exercise.slug, e.exercise.equipment, e.exercise.trackingType])).toEqual([
      ["log-press", "strongman", "weight_reps"],
      ["yoke-walk", "strongman", "distance"],
      ["farmers-carry", "dumbbell", "distance"],
      ["atlas-stone", "strongman", "weight_reps"],
      ["sandbag-carry", "strongman", "distance"],
    ]);
    const yoke = first[1];
    expect(yoke.sets.map((s) => [s.setType, s.distanceM, s.reps, s.weightKg, s.durationSec])).toEqual([["working", 15, null, null, null], ["working", 15, null, null, null], ["working", 15, null, null, null]]);
    expect(yoke.prescription).toMatchObject({ sets: 3, distanceM: 15 });
    expect(yoke.recommendation).toBeNull();
    const sentYoke = events[0].sent.filter((s) => s.slug === "yoke-walk");
    expect(sentYoke.map((s) => [s.set.distanceM, s.set.reps, s.set.weightKg])).toEqual([[15, null, null], [15, null, null], [15, null, null]]);
    // Totals: the eight carry sets count as sets with zero reps and volume.
    const carries = events[0].sent.filter((s) => s.tracking === "distance");
    expect(carries).toHaveLength(8);
    expect(events[0].summary.sets).toBe(events[0].sent.filter((s) => s.set.setType !== "warmup").length);
    const loaded = events[0].sent.filter((s) => s.tracking === "weight_reps" && s.set.setType !== "warmup");
    expect(events[0].summary.volumeKg).toBeCloseTo(loaded.reduce((a, s) => a + s.set.weightKg! * s.set.reps!, 0), 6);
    // The second events day shows last week's carries with their metres.
    const yoke2 = events[1].state.exercises[1];
    expect(yoke2.previous?.sets.map((s) => [s.distanceM, s.weightKg, s.reps])).toEqual([[15, null, null], [15, null, null], [15, null, null]]);
    // History sums the metres; records hold nothing for a carry.
    const H = await import("@/server/services/history");
    const log = await H.exerciseLog(run.user.id, run.exId.get("yoke-walk")!, "epley");
    expect(log).toHaveLength(12);
    expect(log.every((s) => s.totalDistanceM === 45 && s.volumeKg === 0 && s.topWeightKg == null)).toBe(true);
    const A = await import("@/server/services/analytics");
    const ov = await A.recordsOverview(run.user.id);
    expect(ov.perExercise.filter((p) => ["yoke-walk", "farmers-carry", "sandbag-carry"].includes(p.exercise.slug))).toEqual([]);
    // The summary lists a carry with no top set; the delta can only be "held" or "first".
    expect(events[1].summary.lifts.find((l) => l.slug === "yoke-walk")).toMatchObject({ topWeightKg: null, topReps: null, delta: { kind: "held", value: 0 } });
  });

  it("the stones rotate 8s, 6s, 3s week by week (easy in 4 and 8): a new target is estimated the first time and progresses from the last session at that target after (S-31)", () => {
    const stone = run.recs["atlas-stone"];
    expect(stone.map((x) => [x.week, x.action, x.weightKg, x.reps])).toEqual([
      [1, "start", null, 8],
      [2, "start", 106, 6], // 100 x 8 at RIR 2 -> e1RM 133.3 -> a six at RIR 2 = 105.3 -> 106 (2 kg steps)
      [3, "start", 116, 3], // 106 x 6 at RIR 2 -> e1RM 134.3 -> a triple at RIR 2 = 115.1 -> 116
      [4, "light", 98, 5],
      [5, "increase", 108, 6], // (w-1) % 3 puts sixes here; week 2's 106 x 6 was made -> +2
      [6, "increase", 118, 3], // from week 3's 116 x 3
      [7, "increase", 102, 8], // from week 1's 100 x 8: six exposures back, past the easy week
      [8, "light", 86, 5], // 85 % of 102
      [9, "increase", 120, 3],
      [10, "increase", 104, 8],
      [11, "increase", 110, 6],
      [12, "increase", 122, 3],
    ]);
    expect(stone[1].reason).toBe("New rep target: 6 instead of 8. About 106 kg from last time's sets, leaving 2 in reserve.");
  });

  it("the log press climbs 2 kg a week on four triples and the timed plank is held for 60 s", () => {
    const log = run.recs["log-press"];
    expect(log.slice(0, 4).map((x) => [x.action, x.weightKg])).toEqual([["start", null], ["increase", 72], ["increase", 74], ["light", 62]]);
    const plank = run.log[0].state.exercises.find((e) => e.exercise.slug === "plank")!;
    expect(plank.sets.map((s) => [s.durationSec, s.reps])).toEqual([[60, null], [60, null], [60, null]]);
    expect(plank.techniqueConfig).toEqual({ holdSec: 60 });
  });
});
