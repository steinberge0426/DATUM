import { describe, expect, it } from "vitest";
import { estimateOneRm, weightForReps } from "@/domain/one-rm";

describe("estimateOneRm", () => {
  it("uses Epley by default: 100 x 10 = 133.3", () => {
    expect(estimateOneRm(100, 10)).toBeCloseTo(133.33, 1);
  });
  it("returns the weight itself for a single", () => {
    expect(estimateOneRm(140, 1)).toBe(140);
  });
  it("matches the spec example (230 lb x 8 is about 291 lb)", () => {
    expect(Math.round(estimateOneRm(230, 8)!)).toBe(291);
  });
  it("supports alternative formulas", () => {
    expect(estimateOneRm(100, 10, "brzycki")).toBeCloseTo(133.33, 1);
    expect(estimateOneRm(100, 10, "lombardi")).toBeCloseTo(125.89, 1);
    expect(estimateOneRm(100, 10, "oconner")).toBeCloseTo(125, 1);
  });
  it("rejects empty or invalid input", () => {
    expect(estimateOneRm(null, 5)).toBeNull();
    expect(estimateOneRm(100, 0)).toBeNull();
    expect(estimateOneRm(0, 5)).toBeNull();
  });
  it("caps reps used for estimation at 15", () => {
    expect(estimateOneRm(50, 30)).toBe(estimateOneRm(50, 15));
  });
  it("weightForReps inverts the estimate", () => {
    const orm = estimateOneRm(100, 8)!;
    expect(weightForReps(orm, 8)).toBeCloseTo(100, 5);
  });
});
