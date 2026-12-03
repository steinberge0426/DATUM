/**
 * Eight weeks on Beginner Split, the program of Evangelista et al. 2021 (CC BY 4.0) as written:
 * day A on Monday and Thursday, day B on Tuesday and Friday, four sets of 8–12 to the last rep
 * (eight for squats and leg curls), 60 s rest, one warm-up set, sixteen sets per muscle a week.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "beginner-split", email: "evangelista@example.com", start: START, days: 56, startKg: CATALOGUE_START_KG });

const MUSCLE: Record<string, string> = {
  "barbell-bench-press": "chest", "incline-barbell-bench-press": "chest",
  "triceps-pushdown": "triceps", "triceps-kickback": "triceps",
  "machine-shoulder-press": "shoulders", "front-raise": "shoulders",
  "seated-cable-row": "back", "lat-pulldown": "back",
  "barbell-curl": "biceps", "hammer-curl": "biceps",
  "back-squat": "quads", "leg-curl": "hamstrings",
};

describe("Beginner Split: the study's program as written", () => {
  it("A on Monday and Thursday, B on Tuesday and Friday", () => {
    expect(run.log).toHaveLength(32);
    expect(run.log.map((l) => l.name)).toEqual(Array.from({ length: 32 }, (_, i) => (i % 2 === 0 ? "Day A — Chest, shoulders, triceps" : "Day B — Back, biceps, legs")));
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 2 || l.day === 4));
  });

  it("every working set is 8–12 to the last rep with 60 s rest after one warm-up set", () => {
    for (const l of run.log.filter((x) => x.week === 3)) {
      for (const ex of l.state.exercises) {
        expect(ex.restSec).toBe(60);
        expect(ex.sets.filter((s) => s.setType === "warmup")).toHaveLength(1);
        expect(ex.sets.filter((s) => s.setType !== "warmup").every((s) => s.targetRepsMin === 8 && s.targetRepsMax === 12 && s.targetRir === 0)).toBe(true);
      }
    }
  });

  it("sixteen sets per muscle every week", () => {
    for (let w = 1; w <= 8; w++) {
      const counts: Record<string, number> = {};
      for (const l of run.log.filter((x) => x.week === w)) for (const s of l.sent) if (s.set.setType !== "warmup") counts[MUSCLE[s.slug]] = (counts[MUSCLE[s.slug]] ?? 0) + 1;
      expect(Object.values(counts).every((n) => n === 16), `week ${w}: ${JSON.stringify(counts)}`).toBe(true);
      expect(Object.keys(counts).sort()).toEqual(["back", "biceps", "chest", "hamstrings", "quads", "shoulders", "triceps"]);
    }
  });

  it("loads move to keep the sets inside 8–12", () => {
    const bench = run.recs["barbell-bench-press"];
    expect(bench[0].action).toBe("start");
    expect(bench.some((r) => r.action === "increase")).toBe(true);
  });
});
