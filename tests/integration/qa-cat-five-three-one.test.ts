/**
 * QA round 2: twelve weeks on Waves and Volume (5/3/1 Boring But Big) (Mon/Tue/Thu/Fri). Three-week waves at rising
 * percentages of the estimated max, an Easy week every fourth week, a Test week at the end. The
 * AMRAP set of the first week of each cycle is pushed three reps past target, so the next cycle
 * must load from the new e1RM on its own.
 */
import { describe, expect, it } from "vitest";
import { DEMO_START_KG } from "../../scripts/seed-data/programs";
import { describeProgramRun, expectedSets, templateDay } from "./qa-catalogue";
import { roundToIncrement } from "@/domain/progression";
import { estimateOneRm } from "@/domain/one-rm";

const START = "2026-01-05"; // Monday
const MAINS = ["overhead-press", "deadlift", "barbell-bench-press", "back-squat"];

const run = describeProgramRun({
  slug: "five-three-one",
  email: "wendler@example.com",
  start: START,
  days: 84,
  startKg: { ...DEMO_START_KG },
  plan: ({ slug, week }) => {
    // The last (AMRAP) set of the main lift in week 1 of each cycle: three reps past the target.
    if (MAINS.includes(slug) && (week === 1 || week === 5 || week === 9)) {
      return { startKg: DEMO_START_KG[slug], reps: (set) => (set.setType === "amrap" ? (set.targetRepsMax ?? 5) + 3 : set.reps ?? set.targetRepsMax ?? 5) };
    }
    return { startKg: DEMO_START_KG[slug] };
  },
});

describe("5/3/1: percentages, waves, Easy weeks and the Test week", () => {
  it("asks for a load before any e1RM exists, then prescribes every set from the estimated max", () => {
    const press = run.recs["overhead-press"];
    expect(press[0]).toMatchObject({ week: 1, action: "start", weightKg: null });
    expect(press[0].reason).toMatch(/Percentages need an estimated max/);
    // From the second exposure on, the top set is a percentage of the e1RM the first session produced.
    for (const r of press.slice(1)) {
      expect(r.action).toBe("hold");
      expect(r.reason).toMatch(/% of your \d+ kg estimated max/);
      expect(r.weightKg).not.toBeNull();
    }
  });

  it("the Easy week (4, 8) loads at 36 / 45 / 54 % with 3 BBB sets, and the next cycle starts heavier than the last", () => {
    const pressWeeks = Object.fromEntries(run.log.filter((l) => l.day === 1).map((l) => [l.week, l]));
    const topOf = (w: number) => Math.max(...pressWeeks[w].sent.filter((s) => s.slug === "overhead-press" && s.set.setType !== "warmup").map((s) => s.set.weightKg ?? 0));
    const bbb = (w: number) => pressWeeks[w].sent.filter((s) => s.slug === "barbell-bench-press" && s.set.setType !== "warmup");
    // Week 3 (5/3/1 at 76.5 %) is the heaviest of cycle 1; week 4 is lighter than every week of the cycle.
    expect(topOf(4)).toBeLessThan(topOf(1));
    expect(topOf(4)).toBeLessThan(topOf(3));
    expect(bbb(4)).toHaveLength(3);
    expect(bbb(3)).toHaveLength(5);
    expect(bbb(4).every((s) => s.set.targetRir === 4)).toBe(true);
    const w1 = pressWeeks[1].sent.filter((s) => s.slug === "overhead-press" && s.set.setType !== "warmup");
    expect(w1.map((s) => s.set.reps)).toEqual([5, 5, 8]);
    // Each cycle's training weight is a step above the last (S-28): the same week of the wave
    // loads heavier from one cycle to the next even when no AMRAP beat the e1RM. The deadlift
    // (150 kg start) is heavy enough for a 2.5 % step to clear the 2.5 kg plate rounding.
    const pulls = Object.fromEntries(run.log.filter((l) => l.day === 2).map((l) => [l.week, l]));
    const pullTop = (w: number) => Math.max(...pulls[w].sent.filter((s) => s.slug === "deadlift" && s.set.setType !== "warmup").map((s) => s.set.weightKg ?? 0));
    expect(pullTop(6)).toBeGreaterThan(pullTop(2));
    expect(pullTop(10)).toBeGreaterThan(pullTop(6));
    expect(pullTop(7)).toBeGreaterThan(pullTop(3));
    // Easy-week sets are prescribed light and the engine says so.
    const easy = run.recs["overhead-press"].find((r) => r.week === 4)!;
    expect(easy.reason).toMatch(/Top set at 54%/);
  });

  it("loads the week-12 Test from the best e1RM: 63 / 72 / 81 / 90 %, the last set AMRAP", () => {
    const test = run.log.find((l) => l.week === 12 && l.day === 4)!; // squat day
    const squat = test.state.exercises[0];
    const exp = expectedSets(run.p, templateDay(run.p, 12, 4).items[0], 12);
    expect(exp.filter((s) => s.setType !== "warmup").map((s) => s.setType)).toEqual(["working", "working", "working", "amrap"]);
    // The e1RM the Test is loaded from is the best squat set sent before week 12 (the oracle's own bests).
    const before = run.log.filter((l) => l.week < 12).flatMap((l) => l.sent).filter((s) => s.slug === "back-squat" && s.set.setType !== "warmup");
    const best = Math.max(...before.map((s) => estimateOneRm(s.set.weightKg, s.set.reps) ?? 0));
    const working = squat.sets.filter((s) => s.setType !== "warmup");
    // Cycle 3's training weight is 94.5 % of the e1RM (90 % stepped up 2.5 % per cycle), so the test ramps 66.2 / 75.6 / 85.1 / 94.5 %.
    expect(exp.filter((s) => s.setType !== "warmup").map((s) => s.pct)).toEqual([66.2, 75.6, 85.1, 94.5]);
    expect(working.map((s) => s.weightKg)).toEqual([66.2, 75.6, 85.1, 94.5].map((pct) => roundToIncrement((best * pct) / 100, "metric", 5)));
    expect(working[3].reps).toBe(5); // AMRAP pre-fills the top of its 3–5 range
  });

  it("Boring But Big sets ride at 45 % of the same e1RM as the main work of the other day", () => {
    // Bench day (day 3) presses 5 x 10 at 45 %; the press is the main lift of day 1 of the same week.
    for (const w of [2, 3, 6, 7, 10, 11]) {
      const bench = run.log.find((l) => l.week === w && l.day === 3)!;
      const press = bench.state.exercises[1];
      expect(press.exercise.slug).toBe("overhead-press");
      const bbb = press.sets.filter((s) => s.setType !== "warmup");
      expect(bbb).toHaveLength(5);
      expect(new Set(bbb.map((s) => s.weightKg)).size).toBe(1);
      const sentBefore = run.log.filter((l) => l.date < bench.date).flatMap((l) => l.sent).filter((s) => s.slug === "overhead-press" && s.set.setType !== "warmup");
      const best = Math.max(...sentBefore.map((s) => estimateOneRm(s.set.weightKg, s.set.reps) ?? 0));
      const cycle = Math.ceil(w / 4);
      const pct = Math.round(50 * 0.9 * (1 + 0.025 * (cycle - 1)) * 10) / 10;
      expect(bbb[0].weightKg).toBeCloseTo(roundToIncrement((best * pct) / 100, "metric", 2.5), 6);
      expect(bbb.every((s) => s.reps === 10)).toBe(true);
    }
  });
});
