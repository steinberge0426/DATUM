/**
 * Twelve weeks on the Six-Day Volume Ramp (Mike Israetel's volume landmarks), Monday to Saturday:
 * two six-week blocks in which every muscle's weekly sets climb from RP's starting volume to the
 * top of its productive range over five weeks, effort rises from three reps in reserve to none, and
 * a deload drops to maintenance sets the engine prescribes light.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_START_KG, describeProgramRun } from "./qa-catalogue";

const START = "2026-01-05"; // Monday

const run = describeProgramRun({ slug: "volume-ramp", email: "ramp@example.com", start: START, days: 84, startKg: CATALOGUE_START_KG });

const MUSCLE: Record<string, string> = {
  "barbell-bench-press": "chest", "incline-dumbbell-press": "chest", "machine-chest-press": "chest",
  "lat-pulldown": "back", "seated-cable-row": "back", "pull-up": "back", "chest-supported-row": "back", "dumbbell-row": "back",
  "barbell-curl": "biceps", "incline-dumbbell-curl": "biceps", "preacher-curl": "biceps",
  "overhead-triceps-extension": "triceps", "skull-crusher": "triceps", "triceps-pushdown": "triceps",
  "back-squat": "quads", "hack-squat": "quads", "leg-press": "quads",
  "romanian-deadlift": "hamstrings", "lying-leg-curl": "hamstrings", "leg-curl": "hamstrings",
  "standing-calf-raise": "calves", "seated-calf-raise": "calves",
  "lateral-raise": "sideDelts", "cable-lateral-raise": "sideDelts",
  "reverse-pec-deck": "rearDelts", "face-pull": "rearDelts",
};
/**
 * Weekly sets by week of the block (1–5, then the deload), from RP's tables: the top of the minimum
 * effective volume, rising evenly to the top of the productive range, then maintenance. Hamstrings'
 * maintenance is 2, but every exercise keeps one set, so its deload is 3 over three sessions.
 */
const EXPECTED: Record<string, number[]> = {
  chest: [6, 9, 11, 14, 16, 4],
  back: [10, 13, 15, 18, 20, 6],
  biceps: [10, 13, 15, 18, 20, 8],
  triceps: [6, 9, 11, 14, 16, 4],
  quads: [6, 8, 10, 12, 14, 4],
  hamstrings: [4, 5, 6, 7, 8, 3],
  calves: [6, 9, 11, 14, 16, 4],
  sideDelts: [8, 12, 16, 20, 24, 6],
  rearDelts: [4, 6, 8, 10, 12, 4],
};

describe("Six-Day Volume Ramp: sets climb every week, then a deload", () => {
  it("alternates upper and lower Monday to Saturday", () => {
    expect(run.log).toHaveLength(72);
    expect(run.log.map((l) => l.summary.restTomorrow)).toEqual(run.log.map((l) => l.day === 6));
    expect(run.log.slice(0, 6).map((l) => l.name)).toEqual(["Upper A — Chest, back and arms", "Lower A — Legs and shoulders", "Upper B — Chest, back and arms", "Lower B — Legs and shoulders", "Upper C — Chest, back and arms", "Lower C — Legs and shoulders"]);
  });

  it("every muscle gets exactly RP's weekly sets, week by week, in both blocks", () => {
    for (let w = 1; w <= 12; w++) {
      const counts: Record<string, number> = {};
      for (const l of run.log.filter((x) => x.week === w)) {
        for (const s of l.sent) {
          if (s.set.setType === "warmup") continue;
          const m = MUSCLE[s.slug];
          expect(m, `unmapped ${s.slug}`).toBeDefined();
          counts[m] = (counts[m] ?? 0) + 1;
        }
      }
      const k = ((w - 1) % 6) + 1;
      expect(counts, `week ${w}`).toEqual(Object.fromEntries(Object.entries(EXPECTED).map(([m, v]) => [m, v[k - 1]])));
    }
  });

  it("effort goes 3, 2, 2, 1, 0 reps in reserve; the squat and bench stop at 1; the deload is light", () => {
    const rirOf = (w: number, d: number, i: number) => run.log.find((l) => l.week === w && l.day === d)!.state.exercises[i].sets.filter((s) => s.setType !== "warmup").map((s) => s.targetRir);
    // Lateral raise (Lower A, 4th) and bench (Upper A, 1st) across block 1.
    expect([1, 2, 3, 4, 5].map((w) => rirOf(w, 2, 3)[0])).toEqual([3, 2, 2, 1, 0]);
    expect([1, 2, 3, 4, 5].map((w) => rirOf(w, 1, 0)[0])).toEqual([3, 2, 2, 1, 1]);
    expect([1, 2, 3, 4, 5].map((w) => rirOf(w, 2, 0)[0])).toEqual([3, 2, 2, 1, 1]);
    for (const w of [6, 12]) {
      for (let d = 1; d <= 6; d++) expect(rirOf(w, d, 0).every((r) => r === 5)).toBe(true);
      expect(run.recs["barbell-bench-press"].find((r) => r.week === w)!.action).toBe("light");
    }
    expect(run.p.weekName(6).deload).toBe(true);
    expect(run.p.weekName(7).name).toBe("Block 2");
  });

  it("week 5 sessions are long but within RP's limit of about 8–12 sets per muscle per session", () => {
    for (const l of run.log.filter((x) => x.week === 5)) {
      const per: Record<string, number> = {};
      for (const s of l.sent) if (s.set.setType !== "warmup") per[MUSCLE[s.slug]] = (per[MUSCLE[s.slug]] ?? 0) + 1;
      expect(Math.max(...Object.values(per)), l.name).toBeLessThanOrEqual(8);
    }
  });
});
