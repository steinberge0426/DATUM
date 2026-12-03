/**
 * QA round 2: eight weeks on the Body Part Split (Mon/Tue/Wed/Fri/Sat): a five-day week with
 * two rest days, the seven-set finisher with 40 s rests, the week-5 effort change and the
 * Easy week 8 (two sets per lift, three on the finisher).
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "olympia-split", email: "cutler@example.com", start: START, days: 56, startKg: CATALOGUE_START_KG });

describe("Body Part Split: five days, FST-7 finishers", () => {
  it("rests Thursday and Sunday; restTomorrow is true on Wednesday and Saturday only", () => {
    expect(run.log).toHaveLength(40);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 3 || l.day === 5));
    expect(run.log.map((l) => l.name)).toEqual(Array.from({ length: 40 }, (_, i) => ["Chest", "Arms", "Back", "Shoulders", "Legs"][i % 5]));
  });

  it("every finisher is seven sets of 8–12 with 40 s rest (three sets in week 8) and progresses by reps then load", () => {
    const chest = (w: number) => run.log.find((l) => l.week === w && l.day === 1)!.state.exercises[3];
    expect(chest(1).exercise.slug).toBe("pec-deck");
    expect(chest(1).sets).toHaveLength(7);
    expect(chest(1).restSec).toBe(40);
    expect(chest(1).sets.every((s) => s.targetRepsMin === 8 && s.targetRepsMax === 12 && s.targetRir === 1)).toBe(true);
    expect(chest(8).sets).toHaveLength(3);
    expect(chest(8).sets.every((s) => s.targetRir === 3)).toBe(true);
    // 55 x 12 x 7 at RIR 1 tops the range at target effort: +2 kg (machine accessory) lands on the 2 kg grid at 58
    // and the reason says so ("Add 3 kg", S-22), back to 8; then a rep a week.
    expect(run.recs["pec-deck"].map((r) => [r.action, r.weightKg, r.reps])).toEqual([
      ["start", null, 12],
      ["increase", 58, 8],
      ["reps", 58, 9],
      ["reps", 58, 10],
      ["reps", 58, 11],
      ["reps", 58, 12],
      ["increase", 60, 8],
      ["reps", 60, 9],
    ]);
    expect(run.recs["pec-deck"][1].reason).toBe("All sets hit 12. Add 3 kg and work back up from 8.");
  });

  it("the arms day has two finishers on two muscles and the week-5 effort change reaches every lift", () => {
    const arms = run.log.find((l) => l.week === 5 && l.day === 2)!;
    const fst = arms.state.exercises.filter((e) => e.sets.length === 7).map((e) => e.exercise.slug);
    expect(fst).toEqual(["triceps-pushdown", "preacher-curl"]);
    const cg = arms.state.exercises[0];
    expect(cg.exercise.slug).toBe("close-grip-bench-press");
    expect(cg.sets.filter((s) => s.setType !== "warmup").every((s) => s.targetRir === 1)).toBe(true);
    const cg4 = run.log.find((l) => l.week === 4 && l.day === 2)!.state.exercises[0];
    expect(cg4.sets.filter((s) => s.setType !== "warmup").every((s) => s.targetRir === 2)).toBe(true);
  });
});
