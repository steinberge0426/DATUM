import { describe, expect, it } from "vitest";
import { percentRecommendation, recommend, roundToIncrement, type Exposure, type ProgressionConfig } from "@/domain/progression";
import { fromKg, toKg } from "@/domain/units";

const lb = (v: number) => toKg(v, "imperial");
const asLb = (kg: number | null) => (kg == null ? null : Math.round(fromKg(kg, "imperial") * 2) / 2);

const cfg: ProgressionConfig = {
  units: "imperial",
  increment: 5,
  style: "standard",
  formula: "epley",
  stallExposures: 3,
  deloadPercent: 10,
};

const exposure = (sets: [number, number, number?][], date = 0): Exposure => ({
  date,
  sets: sets.map(([w, r, rir]) => ({ weightKg: lb(w), reps: r, rir: rir ?? null, completed: true, setType: "working" })),
});

describe("progression engine", () => {
  it("spec example: 4 x 225 x 8 at fixed 8 reps -> 230 x 8", () => {
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 4 }, [exposure([[225, 8], [225, 8], [225, 8], [225, 8]])], cfg);
    expect(rec.action).toBe("increase");
    expect(asLb(rec.weightKg)).toBe(230);
    expect(rec.reps).toBe(8);
    expect(asLb(rec.previous!.weightKg)).toBe(225);
  });

  it("does not add weight when the top of the range took much more effort than prescribed", () => {
    const rec = recommend(
      { repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 },
      [exposure([[225, 8, 0], [225, 8, 0], [225, 8, 0]])],
      cfg,
    );
    expect(rec.action).toBe("hold");
    expect(asLb(rec.weightKg)).toBe(225);
  });

  it("adds reps inside a rep range before adding load (double progression)", () => {
    const rec = recommend({ repsMin: 8, repsMax: 12, sets: 3 }, [exposure([[100, 10], [100, 9], [100, 9]])], cfg);
    expect(rec.action).toBe("reps");
    expect(asLb(rec.weightKg)).toBe(100);
    expect(rec.reps).toBe(10);
  });

  it("resets to the bottom of the range after adding load", () => {
    const rec = recommend({ repsMin: 8, repsMax: 12, sets: 3 }, [exposure([[100, 12, 2], [100, 12, 2], [100, 12, 2]])], cfg);
    expect(rec.action).toBe("increase");
    expect(asLb(rec.weightKg)).toBe(105);
    expect(rec.reps).toBe(8);
  });

  it("jumps two increments when it was very easy (standard style)", () => {
    const rec = recommend(
      { repsMin: 5, repsMax: 5, sets: 3, targetRir: 2 },
      [exposure([[200, 5, 4], [200, 5, 4], [200, 5, 4]])],
      cfg,
    );
    expect(asLb(rec.weightKg)).toBe(210);
  });

  it("conservative style requires effort data at or above target", () => {
    const rec = recommend(
      { repsMin: 5, repsMax: 5, sets: 3, targetRir: 2 },
      [exposure([[200, 5], [200, 5], [200, 5]])],
      { ...cfg, style: "conservative" },
    );
    expect(rec.action).toBe("hold");
  });

  it("holds when reps were just below the range", () => {
    const rec = recommend({ repsMin: 8, repsMax: 10, sets: 3 }, [exposure([[100, 8], [100, 8], [100, 7]])], cfg);
    expect(rec.action).toBe("hold");
    expect(asLb(rec.weightKg)).toBe(100);
  });

  it("decreases when reps fell well short", () => {
    const rec = recommend({ repsMin: 8, repsMax: 10, sets: 3 }, [exposure([[100, 8], [100, 6], [100, 5]])], cfg);
    expect(rec.action).toBe("decrease");
    expect(asLb(rec.weightKg)).toBe(95);
  });

  it("holds when planned sets were left incomplete last time", () => {
    const e = exposure([[225, 8], [225, 8]]);
    e.sets.push({ weightKg: lb(225), reps: null, completed: false, setType: "working" });
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 3 }, [e], cfg);
    expect(rec.action).toBe("hold");
  });

  it("does not treat a block change (more sets) as missed work", () => {
    const rec = recommend({ repsMin: 6, repsMax: 8, sets: 4, targetRir: 2 }, [exposure([[215, 8, 2], [215, 8, 2], [215, 8, 2]])], cfg);
    expect(rec.action).toBe("increase");
    expect(asLb(rec.weightKg)).toBe(220);
    expect(rec.reps).toBe(6);
  });

  it("ignores deload sessions and prescribes light work on deload days", () => {
    const deload: Exposure = { date: 1, sets: [{ weightKg: lb(185), reps: 6, completed: true, setType: "working", targetRir: 4 }] };
    const real = exposure([[215, 8, 2], [215, 8, 2]]);
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 2, targetRir: 2 }, [deload, real], cfg);
    expect(asLb(rec.weightKg)).toBe(220);
    const light = recommend({ repsMin: 6, repsMax: 6, sets: 2, targetRir: 4 }, [real], cfg);
    expect(light.action).toBe("light");
    expect(asLb(light.weightKg)).toBe(185);
  });

  it("suggests a deload after stalling", () => {
    const h = [exposure([[225, 6], [225, 6]]), exposure([[225, 7], [225, 6]]), exposure([[225, 7], [225, 7]])];
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 2 }, h, cfg);
    expect(rec.action).toBe("deload");
    expect(asLb(rec.weightKg)).toBe(205);
  });

  it("ignores warm-up sets, including unfinished ones", () => {
    const e: Exposure = {
      date: 0,
      sets: [
        { weightKg: lb(135), reps: 10, completed: true, setType: "warmup" },
        { weightKg: lb(225), reps: 8, completed: true, setType: "working" },
        { weightKg: lb(225), reps: 8, completed: true, setType: "working" },
        { weightKg: lb(95), reps: 0, completed: false, setType: "warmup" },
      ],
    };
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 2 }, [e], cfg);
    expect(rec.action).toBe("increase");
  });

  it("starts from a known e1RM when there is no history for the exercise", () => {
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 }, [], { ...cfg, units: "metric", increment: 2.5 }, 100);
    expect(rec.action).toBe("start");
    // 100 / (1 + 10/30) = 75
    expect(rec.weightKg).toBe(75);
  });

  it("asks the user to find a load with no history at all", () => {
    const rec = recommend({ repsMin: 8, repsMax: 12, sets: 3 }, [], cfg);
    expect(rec.action).toBe("start");
    expect(rec.weightKg).toBeNull();
  });

  it("adds a 10 lb jump without snapping to multiples of 10 (135 -> 145)", () => {
    const rec = recommend({ repsMin: 5, repsMax: 5, sets: 3 }, [exposure([[135, 5], [135, 5], [135, 5]])], { ...cfg, increment: 10 });
    expect(asLb(rec.weightKg)).toBe(145);
  });

  it("rounds loads to plate increments in the user's unit", () => {
    expect(roundToIncrement(101.2, "metric", 2.5)).toBe(100);
    expect(asLb(roundToIncrement(lb(232), "imperial", 5))).toBe(230);
  });

  it("anchors top-set + back-off sessions on the top set, not the back-off load", () => {
    const e: Exposure = {
      date: 0,
      sets: [
        { weightKg: lb(300), reps: 5, rir: 1, completed: true, setType: "top" },
        { weightKg: lb(255), reps: 7, rir: 2, completed: true, setType: "backoff" },
        { weightKg: lb(255), reps: 7, rir: 2, completed: true, setType: "backoff" },
        { weightKg: lb(255), reps: 7, rir: 2, completed: true, setType: "backoff" },
      ],
    };
    const rec = recommend({ repsMin: 4, repsMax: 6, sets: 4, targetRir: 1 }, [e], cfg);
    expect(asLb(rec.weightKg)).toBeGreaterThanOrEqual(300);
    expect(asLb(rec.previous!.weightKg)).toBe(300);
  });

  it("prescribes wave sets from the estimated max", () => {
    const sets = [
      { setType: "working", targetPercent1rm: 58.5, targetRepsMin: 5, targetRepsMax: 5 },
      { setType: "working", targetPercent1rm: 67.5, targetRepsMin: 5, targetRepsMax: 5 },
      { setType: "amrap", targetPercent1rm: 76.5, targetRepsMin: 5, targetRepsMax: 5 },
    ];
    const rec = percentRecommendation(sets, lb(300), { units: "imperial", increment: 5 })!;
    expect(asLb(rec.weightKg)).toBe(230); // 76.5% of 300 = 229.5 -> 230
    expect(rec.reps).toBe(5);
    expect(percentRecommendation(sets, null, { units: "imperial", increment: 5 })!.weightKg).toBeNull();
    expect(percentRecommendation([{ setType: "working", targetPercent1rm: null, targetRepsMin: 8, targetRepsMax: 8 }], lb(300), { units: "imperial", increment: 5 })).toBeNull();
  });
});

