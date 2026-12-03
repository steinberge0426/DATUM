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

  it("judges last time's sets against the range they were prescribed when the ranges overlap (QA S-2)", () => {
    const withTargets = (sets: [number, number][], min: number, max: number): Exposure => ({
      date: 0,
      sets: sets.map(([w, r]) => ({ weightKg: w, reps: r, rir: 3, completed: true, setType: "working", targetRepsMin: min, targetRepsMax: max })),
    });
    const metric = { ...cfg, units: "metric" as const, increment: 2 };
    // 26 x 8 on an 8-12 day is the bottom of its range: on a 10-15 day that is "add reps", not a miss.
    const r1 = recommend({ repsMin: 10, repsMax: 15, sets: 2, targetRir: 3 }, [withTargets([[26, 8], [26, 8]], 8, 12)], metric);
    expect(r1).toMatchObject({ action: "reps", weightKg: 26, reps: 10 });
    // 24 x 15 on a 10-15 day topped its range: the 8-12 day adds load.
    const r2 = recommend({ repsMin: 8, repsMax: 12, sets: 2, targetRir: 3 }, [withTargets([[24, 15], [24, 15]], 10, 15)], metric);
    expect(r2).toMatchObject({ action: "increase", weightKg: 26, reps: 8 });
    // Disjoint ranges (3 x 5 block -> 8-12 block): a block change is neither a miss nor a make (QA S-31).
    // 100 x 5 at RIR 3 is an 8-rep capacity (e1RM 126.7): a twelve at RIR 2 (14 in capacity) is 86.4 -> 87.5.
    const r3 = recommend({ repsMin: 8, repsMax: 12, sets: 3, targetRir: 2 }, [withTargets([[100, 5], [100, 5], [100, 5]], 5, 5)], { ...metric, increment: 2.5 });
    expect(r3).toMatchObject({ action: "start", weightKg: 87.5, reps: 12 });
    expect(r3.reason).toBe("New rep target: 8–12 instead of 5. About 87.5 kg from last time's sets, leaving 2 in reserve.");
    // Rotating targets (8s, 6s, 3s, 8s): the latest session at today's target is the one judged, so the 8s progress.
    const r4 = recommend(
      { repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 },
      [withTargets([[116, 3], [116, 3], [116, 3], [116, 3]], 3, 3), withTargets([[106, 6], [106, 6], [106, 6]], 6, 6), withTargets([[100, 8], [100, 8], [100, 8]], 8, 8)],
      { ...metric, increment: 2, style: "standard" },
    );
    expect(r4).toMatchObject({ action: "increase", weightKg: 102, reps: 8 });
  });

  it("'same load' answers (hold, reps) return the exact load, never a plate-rounded one (QA S-5)", () => {
    const metric = { ...cfg, units: "metric" as const, increment: 2 };
    const hold = recommend({ repsMin: 8, repsMax: 8, sets: 3 }, [{ date: 0, sets: [[12.5, 8], [12.5, 8], [12.5, 7]].map(([w, r]) => ({ weightKg: w, reps: r, completed: true, setType: "working" })) }], metric);
    expect(hold).toMatchObject({ action: "hold", weightKg: 12.5 });
    const reps = recommend({ repsMin: 8, repsMax: 12, sets: 3 }, [{ date: 0, sets: [[12.5, 10], [12.5, 10], [12.5, 10]].map(([w, r]) => ({ weightKg: w, reps: r, completed: true, setType: "working" })) }], metric);
    expect(reps).toMatchObject({ action: "reps", weightKg: 12.5, reps: 11 });
    const imperialHold = recommend({ repsMin: 8, repsMax: 8, sets: 4 }, [exposure([[227.5, 8], [227.5, 8], [227.5, 8], [227.5, 7]])], cfg);
    expect(asLb(imperialHold.weightKg)).toBe(227.5);
  });

  it("keeps pound loads exact when computing the next jump (27.5 lb + 5 -> 32.5, not 32.49) (QA S-6)", () => {
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 }, [exposure([[27.5, 8, 2], [27.5, 8, 2], [27.5, 8, 2]])], cfg);
    expect(rec.action).toBe("increase");
    // 32.5 is not on the 5 lb plate grid; it rounds up, never down to 30.
    expect(asLb(rec.weightKg)).toBe(35);
    const fine = recommend({ repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 }, [exposure([[27.5, 8, 2], [27.5, 8, 2], [27.5, 8, 2]])], { ...cfg, increment: 2.5 });
    expect(asLb(fine.weightKg)).toBe(30);
  });

  it("ignores a session where the lift was skipped outright (QA S-12)", () => {
    const skipped: Exposure = { date: 2, sets: [{ weightKg: lb(230), reps: 8, completed: false, setType: "working" }, { weightKg: lb(230), reps: 8, completed: false, setType: "working" }] };
    const real = exposure([[225, 8, 2], [225, 8, 2], [225, 8, 2]], 1);
    const rec = recommend({ repsMin: 8, repsMax: 8, sets: 3, targetRir: 2 }, [skipped, real], cfg, lb(280));
    expect(rec.action).toBe("increase");
    expect(asLb(rec.weightKg)).toBe(230);
    expect(asLb(rec.previous!.weightKg)).toBe(225);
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

