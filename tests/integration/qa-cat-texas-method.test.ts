/**
 * QA round 2: seven weeks on the Texas Method (Mon/Wed/Fri): volume Monday at 78 % of the
 * estimated max, light Wednesday at 62 % (prescribed light, so it never drives progression),
 * a Friday top five at 88 % that moves one plate step a week, bench and press swapping weeks,
 * and the Easy week 6.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-03-02"; // Monday

const run = describeProgramRun({ slug: "texas-method", email: "pendlay@example.com", start: START, days: 49, startKg: CATALOGUE_START_KG });

describe("Texas Method: three intensities of the same lift in one week", () => {
  it("swaps bench and press week by week, in the day names and the exercises", () => {
    const mondays = run.log.filter((l) => l.day === 1);
    expect(mondays.map((l) => l.name)).toEqual(["Volume — Squat & Bench", "Volume — Squat & Press", "Volume — Squat & Bench", "Volume — Squat & Press", "Volume — Squat & Bench", "Volume — Squat & Press", "Volume — Squat & Bench"]);
    expect(mondays.map((l) => l.state.exercises[1].exercise.slug)).toEqual(["barbell-bench-press", "overhead-press", "barbell-bench-press", "overhead-press", "barbell-bench-press", "overhead-press", "barbell-bench-press"]);
    const wednesdays = run.log.filter((l) => l.day === 2);
    expect(wednesdays.map((l) => l.state.exercises[1].exercise.slug)).toEqual(["overhead-press", "barbell-bench-press", "overhead-press", "barbell-bench-press", "overhead-press", "barbell-bench-press", "overhead-press"]);
  });

  it("Friday's squat five climbs one plate step a week from the previous Friday, drops in the Easy week and resumes", () => {
    const fridays = run.log.filter((l) => l.day === 3);
    const topSquat = fridays.map((l) => Math.max(...l.sent.filter((s) => s.slug === "back-squat" && s.set.setType === "top").map((s) => s.set.weightKg ?? 0)));
    // Monday W1 at 120 x 5 x 5 -> e1RM 140 -> Friday 88 % = 122.5; then 88 % of each Friday's e1RM: +2.5 a week.
    expect(topSquat.slice(0, 5)).toEqual([122.5, 125, 127.5, 130, 132.5]);
    expect(topSquat[5]).toBeLessThan(topSquat[4]); // Easy week: 75 %
    expect(topSquat[6]).toBeGreaterThan(topSquat[4]); // and the climb resumes above week 5
    // Monday's five sets sit at 78 % of the same e1RM: a notch under Friday's five.
    const mondays = run.log.filter((l) => l.day === 1);
    const volume = mondays.map((l) => l.sent.filter((s) => s.slug === "back-squat" && s.set.setType === "working").map((s) => s.set.weightKg));
    expect(volume[1]).toEqual([112.5, 112.5, 112.5, 112.5, 112.5]); // 78 % of 142.9 (122.5 x 5) = 111.5 -> 112.5
    expect(volume[1][0]!).toBeLessThan(topSquat[0]);
  });

  it("Wednesday's light squats are prescribed light and never count as last time", () => {
    const wed = run.log.filter((l) => l.day === 2)[1];
    const light = wed.state.exercises[0];
    expect(light.sets.filter((s) => s.setType !== "warmup").every((s) => s.targetRir === 4)).toBe(true);
    // Friday's "previous" is the session the recommendation used, not Wednesday's light squats (S-25)...
    const fri = run.log.filter((l) => l.day === 3)[1];
    const sq = fri.state.exercises[0];
    expect(sq.previous?.date).not.toBe(wed.state.startedAt);
    expect(sq.previous?.date).toBe(sq.recommendation?.previous?.date);
    // ...and the load comes from the percentage of the estimated max.
    expect(sq.recommendation?.reason).toMatch(/Top set at 88% of your/);
  });

  it("the power cleans (5 x 3 fixed) and chin-ups progress by double progression every Friday", () => {
    // Fixed 5 x 3 at RIR 2 every week (the Easy week does not touch fixed prescriptions): +2.5 kg a week.
    expect(run.recs["power-clean"].map((r) => [r.action, r.weightKg])).toEqual([["start", null], ["increase", 72.5], ["increase", 75], ["increase", 77.5], ["increase", 80], ["increase", 82.5], ["increase", 85]]);
    // Chin-ups are bodyweight: no load recommendation, reps from the range, no weight record.
    const chin = run.log.filter((l) => l.day === 2)[0].state.exercises.find((e) => e.exercise.slug === "chin-up")!;
    expect(chin.exercise.trackingType).toBe("bodyweight_reps");
    expect(chin.recommendation).toBeNull();
    expect(run.bests.has("chin-up")).toBe(false);
  });
});
