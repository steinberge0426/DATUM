import { describe, expect, it } from "vitest";
import { celebratable, detectRecords } from "@/domain/records";

const set = (id: string, weightKg: number, reps: number, setType = "working") => ({ id, weightKg, reps, completed: true, setType });
const opts = { formula: "epley" as const, trackingType: "weight_reps" };

describe("detectRecords", () => {
  it("detects heavier weight and higher e1RM", () => {
    const r = detectRecords([set("a", 105, 5), set("b", 100, 8)], { max_weight: 100, est_1rm: 125, best_set_volume: 800, session_volume: 1500 }, opts);
    const kinds = r.map((x) => x.kind);
    expect(kinds).toContain("max_weight");
    expect(r.find((x) => x.kind === "max_weight")!.setId).toBe("a");
    expect(kinds).toContain("est_1rm"); // 100 x 8 = 126.7 > 125
    expect(r.find((x) => x.kind === "est_1rm")!.setId).toBe("b");
  });

  it("ignores warm-ups and incomplete sets", () => {
    const r = detectRecords(
      [set("w", 200, 5, "warmup"), { id: "x", weightKg: 300, reps: 3, completed: false, setType: "working" }],
      { max_weight: 150 },
      opts,
    );
    expect(r).toHaveLength(0);
  });

  it("records a first baseline without celebrating it", () => {
    const r = detectRecords([set("a", 60, 10)], {}, opts);
    expect(r.length).toBeGreaterThan(0);
    expect(celebratable(r)).toHaveLength(0);
  });

  it("requires a real improvement, not a tie", () => {
    const r = detectRecords([set("a", 100, 5)], { max_weight: 100, est_1rm: 200, best_set_volume: 1000, session_volume: 1000 }, opts);
    expect(r).toHaveLength(0);
  });

  it("tracks max reps for bodyweight movements", () => {
    const r = detectRecords([{ id: "p", weightKg: 0, reps: 14, completed: true, setType: "working" }], { max_reps: 12 }, { formula: "epley", trackingType: "bodyweight_reps" });
    expect(r.map((x) => x.kind)).toEqual(["max_reps"]);
    expect(celebratable(r)).toHaveLength(1);
  });
});
