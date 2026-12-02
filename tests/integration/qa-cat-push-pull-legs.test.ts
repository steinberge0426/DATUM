/**
 * QA round 2: eight weeks on Push Pull Legs, six days a week (Mon–Sat): week rollover with a
 * single rest day, the week-5 ramp (one more set, one rep closer), and the Easy week 8 where
 * every set is prescribed light and the engine backs off to 85 %.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "push-pull-legs", email: "ppl@example.com", start: START, days: 56, startKg: CATALOGUE_START_KG });

describe("Push Pull Legs: six days, two versions, an Easy week", () => {
  it("trains Monday to Saturday, rests Sunday, and the summary knows which", () => {
    expect(run.log).toHaveLength(48);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 6));
    expect(run.log.filter((l) => l.summary.program?.weekCompleted).map((l) => l.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(run.log.map((l) => l.name)).toEqual(Array.from({ length: 48 }, (_, i) => ["Push A — Chest first", "Pull A — Rows first", "Legs A — Squat first", "Push B — Shoulders first", "Pull B — Pull-ups first", "Legs B — Hamstrings first"][i % 6]));
  });

  it("week 3 adds a set to the main lifts and takes a rep off the reserve, week 6 another rep; week 8 is light everywhere", () => {
    const bench = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!.state.exercises[0];
    expect(bench(2).sets.filter((s) => s.setType !== "warmup")).toHaveLength(3);
    expect(bench(3).sets.filter((s) => s.setType !== "warmup")).toHaveLength(4);
    expect(bench(2).sets.filter((s) => s.setType !== "warmup")[0].targetRir).toBe(3);
    expect(bench(3).sets.filter((s) => s.setType !== "warmup")[0].targetRir).toBe(2);
    expect(bench(6).sets.filter((s) => s.setType !== "warmup")[0].targetRir).toBe(1);
    // The week notes describe these changes on the weeks they happen (S-33).
    expect(run.p.weekName(3).notes).toMatch(/One more set/);
    expect(run.p.weekName(5).notes).toBeUndefined();
    expect(bench(8).sets.filter((s) => s.setType !== "warmup")).toHaveLength(2);
    expect(bench(8).sets.filter((s) => s.setType !== "warmup").every((s) => s.targetRir === 4)).toBe(true);
    // The engine answers "light" at 85 % of week 7's load in the Easy week.
    const r8 = run.recs["barbell-bench-press"].find((r) => r.week === 8)!;
    const r7 = run.recs["barbell-bench-press"].find((r) => r.week === 7)!;
    expect(r8.action).toBe("light");
    expect(r8.weightKg!).toBeLessThan(r7.weightKg!);
    expect(r8.reason).toMatch(/Deload/);
  });

  it("the main lifts climb by double progression across the seven working weeks", () => {
    const sq = run.recs["back-squat"];
    expect(sq.map((r) => r.action)).toEqual(["start", "increase", "reps", "reps", "reps", "reps", "increase", "light"]);
    // 120 x 10 x 3 (top of 6-10 at RIR 3) -> 125 x 6; then +1 rep a week from 6 up to 10; then +5 again.
    expect(sq.map((r) => [r.weightKg, r.reps])).toEqual([[null, 10], [125, 6], [125, 7], [125, 8], [125, 9], [125, 10], [130, 6], [110, 8]]); // 85 % of 130 = 110.5 -> 110
  });

  it("pull-ups are bodyweight reps: no load, reps from the range, a most-reps record", async () => {
    const pullDay = run.log.find((l) => l.week === 1 && l.day === 5)!;
    const pu = pullDay.state.exercises[0];
    expect(pu.exercise.slug).toBe("pull-up");
    expect(pu.sets.filter((s) => s.setType !== "warmup").map((s) => [s.weightKg, s.reps])).toEqual([[null, 10], [null, 10], [null, 10]]);
    const A = await import("@/server/services/analytics");
    const ov = await A.recordsOverview(run.user.id);
    const rec = ov.perExercise.find((p) => p.exercise.slug === "pull-up")!;
    expect(rec.maxReps?.value).toBe(10);
    expect(rec.maxWeight).toBeNull();
  });
});
