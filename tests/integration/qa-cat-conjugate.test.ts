/**
 * QA round 2: twelve weeks on Conjugate (Mon/Wed/Fri/Sat) in pounds. The heavy days rotate
 * their top lift every week (box squat, deadlift, good morning; bench, close-grip, floor press),
 * the speed days wave 12 / 10 / 8 doubles at 50 / 55 / 60 %, and there are no easy weeks.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";
import { fromKg } from "@/domain/units";

const START = "2026-01-05"; // Monday
const lb = (kg: number | null | undefined) => (kg == null ? null : Math.round(fromKg(kg, "imperial") * 2) / 2);

const run = describeProgramRun({ slug: "conjugate", email: "westside@example.com", start: START, days: 84, units: "imperial", startKg: CATALOGUE_START_KG });

describe("Conjugate: rotating top lifts and three-week speed waves, in pounds", () => {
  it("rotates the heavy lower and upper lifts every week and starts the rotation again in week 4", () => {
    const lower = run.log.filter((l) => l.day === 1).map((l) => l.state.exercises[0].exercise.slug);
    expect(lower).toEqual(["box-squat", "deadlift", "good-morning", "box-squat", "deadlift", "good-morning", "box-squat", "deadlift", "good-morning", "box-squat", "deadlift", "good-morning"]);
    const upper = run.log.filter((l) => l.day === 2).map((l) => l.state.exercises[0].exercise.slug);
    expect(upper).toEqual(["barbell-bench-press", "close-grip-bench-press", "barbell-floor-press", "barbell-bench-press", "close-grip-bench-press", "barbell-floor-press", "barbell-bench-press", "close-grip-bench-press", "barbell-floor-press", "barbell-bench-press", "close-grip-bench-press", "barbell-floor-press"]);
  });

  it("speed squats wave 12 x 2 at 50 %, 10 x 2 at 55 %, 8 x 2 at 60 % of the e1RM, rounded to 5 lb", () => {
    const fridays = run.log.filter((l) => l.day === 3);
    expect(fridays.map((l) => l.sent.filter((s) => s.slug === "box-squat" && s.set.setType === "working").length)).toEqual([12, 10, 8, 12, 10, 8, 12, 10, 8, 12, 10, 8]);
    // Week 1 (first speed day): the box squat has an e1RM from Monday's top single.
    const w1 = fridays[0].state.exercises[0];
    const working = w1.sets.filter((s) => s.setType === "working");
    expect(new Set(working.map((s) => s.weightKg)).size).toBe(1);
    const mondaySingle = Math.max(...run.log[0].sent.filter((s) => s.slug === "box-squat" && s.set.setType !== "warmup").map((s) => s.set.weightKg ?? 0));
    // 50 % of a 140 kg single, in pounds: 154.3 lb -> 155 lb.
    expect(lb(working[0].weightKg)).toBe(Math.round((fromKg(mondaySingle, "imperial") * 0.5) / 5) * 5);
    expect(working.every((s) => s.reps === 2 && s.targetRir === 4)).toBe(true);
    expect(w1.recommendation?.reason).toMatch(/Top set at 50% of your \d+ lb estimated max/);
    // Every speed-day load is a whole 5 lb.
    for (const f of fridays) for (const s of f.sent.filter((x) => x.slug === "box-squat")) expect(fromKg(s.set.weightKg!, "imperial") % 5, `${f.date}`).toBeCloseTo(0, 6);
  });

  it("works up to a top single: two warm-ups, 80 and 88 % singles, then a top set pre-filled at 88 % for the lifter to add to", () => {
    const w4 = run.log.find((l) => l.week === 4 && l.day === 1)!; // box squat again
    const bs = w4.state.exercises[0];
    expect(bs.sets.map((s) => s.setType)).toEqual(["warmup", "warmup", "working", "working", "top"]);
    expect(bs.sets.map((s) => s.reps)).toEqual([3, 2, 1, 1, 1]);
    expect(bs.sets[4].weightKg).toBe(bs.sets[3].weightKg);
    expect(bs.prescription).toMatchObject({ repsMin: 1, repsMax: 1, targetRir: 0 });
    expect(bs.recommendation?.reason).toMatch(/Top set at 88%/);
    // The summary compares the single with the last heavy box-squat single, not with the speed day
    // in between (S-40): the latest earlier session whose rep target overlaps today's.
    const lift = w4.summary.lifts.find((l) => l.slug === "box-squat")!;
    const singles = run.log.filter((l) => l.date < w4.date && l.summary.lifts.some((x) => x.slug === "box-squat" && x.topReps === 1));
    const lastSingle = singles[singles.length - 1].summary.lifts.find((x) => x.slug === "box-squat")!;
    expect(lift.delta.kind).toBe("weight");
    expect(lift.delta.value).toBeCloseTo(lift.topWeightKg! - lastSingle.topWeightKg!, 6);
    const speed = run.log.filter((l) => l.date < w4.date && l.summary.lifts.some((x) => x.slug === "box-squat" && (x.topReps ?? 0) > 1));
    expect(speed.length).toBeGreaterThan(0); // there was a speed day in between, and it was skipped
  });

  it("accessories progress in 5 lb steps and the supersets keep their group keys", () => {
    const rdl = run.recs["romanian-deadlift"];
    expect(rdl[0].action).toBe("start");
    // 100 kg = 220.5 lb x 8 x 4 tops 5-8: +10 lb (lower-body barbell) rounded to the 5 lb plate -> 230, back to 5 reps, then a rep a week.
    expect(rdl.slice(1, 5).map((r) => [r.action, lb(r.weightKg), r.reps])).toEqual([["increase", 230, 5], ["reps", 230, 6], ["reps", 230, 7], ["reps", 230, 8]]);
    expect(rdl[5]).toMatchObject({ action: "increase", reps: 5 });
    expect(lb(rdl[5].weightKg)).toBe(240);
    const upper = run.log.find((l) => l.week === 1 && l.day === 2)!;
    const faces = upper.state.exercises.filter((e) => e.groupKey === "A");
    expect(faces.map((e) => e.exercise.slug)).toEqual(["face-pull", "hammer-curl"]);
    expect(faces.every((e) => e.groupType === "superset")).toBe(true);
  });
});
