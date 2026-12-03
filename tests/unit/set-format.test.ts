import { describe, expect, it } from "vitest";
import { bestSet, formatDistance, setLabel } from "@/features/history/set-format";
import { nameLines, weekWorkoutsDone } from "@/lib/format";

const set = (p: Partial<{ weightKg: number | null; reps: number | null; durationSec: number | null; distanceM: number | null; calories: number | null }>) => ({
  weightKg: null,
  reps: null,
  durationSec: null,
  distanceM: null,
  calories: null,
  ...p,
});

describe("setLabel for measured work", () => {
  it("a loaded carry names the load and the distance (S-37)", () => {
    expect(setLabel(set({ distanceM: 15, weightKg: 100 }), "distance", "metric")).toBe("100 kg for 15 m");
    expect(setLabel(set({ distanceM: 15 }), "distance", "metric")).toBe("15 m");
  });
  it("short carries stay in metres in pounds mode (S-44)", () => {
    expect(formatDistance(15, "imperial")).toBe("15 m");
    expect(formatDistance(1609.344, "imperial")).toBe("1 mi");
  });
  it("holds and intervals read in their own measure", () => {
    expect(setLabel(set({ durationSec: 45 }), "duration", "metric")).toBe("45 s");
    expect(setLabel(set({ calories: 18 }), "calories", "metric")).toBe("18 cal");
  });
});

describe("bestSet picks last time's best in the exercise's own terms (S-30)", () => {
  it("longest hold, furthest then heaviest carry, most calories", () => {
    expect(bestSet([set({ durationSec: 45 }), set({ durationSec: 60 }), set({ durationSec: 50 })], "duration")?.durationSec).toBe(60);
    const carry = bestSet([set({ distanceM: 20 }), set({ distanceM: 20, weightKg: 100 }), set({ distanceM: 15, weightKg: 140 })], "distance");
    expect(carry).toMatchObject({ distanceM: 20, weightKg: 100 });
    expect(bestSet([set({ calories: 12 }), set({ calories: 18 })], "calories")?.calories).toBe(18);
  });
  it("bodyweight work: added load first, then reps", () => {
    expect(bestSet([set({ reps: 12 }), set({ reps: 8, weightKg: 10 }), set({ reps: 10 })], "bodyweight_reps")).toMatchObject({ reps: 8, weightKg: 10 });
    expect(bestSet([], "duration")).toBeUndefined();
  });
});

describe("nameLines", () => {
  it("stacks two different halves", () => {
    expect(nameLines("Upper A — Bench")).toEqual(["Upper A", "Bench"]);
  });
  it("shows a half once when the other already says it", () => {
    expect(nameLines("Squat — Back Squat")).toEqual(["Back Squat"]);
    expect(nameLines("Press — Overhead Press")).toEqual(["Overhead Press"]);
    expect(nameLines("Bench Press — Bench")).toEqual(["Bench Press"]);
  });
  it("leaves plain names alone", () => {
    expect(nameLines("Chest & Biceps")).toEqual(["Chest & Biceps"]);
  });
});

describe("weekWorkoutsDone", () => {
  it("counts against the plan", () => {
    expect(weekWorkoutsDone(3, 5)).toBe("3 of 5 workouts done");
    expect(weekWorkoutsDone(5, 5)).toBe("5 of 5 workouts done");
  });
  it("says an extra session instead of 6 of 5 (S-39)", () => {
    expect(weekWorkoutsDone(6, 5)).toBe("5 of 5 workouts done, plus 1 extra");
  });
});

describe("formatEstimate (E-11)", () => {
  it("keeps the formula's decimal instead of rounding to plate steps", async () => {
    const { formatEstimate, formatEstimateValue, formatWeight } = await import("@/domain/units");
    expect(formatEstimate(40 * (1 + 5 / 30), "metric")).toBe("46.7 kg");
    expect(formatWeight(40 * (1 + 5 / 30), "metric")).toBe("46.75 kg"); // loadable weights still round
    expect(formatEstimateValue(60, "metric")).toBe("60");
    expect(formatEstimate(100, "imperial")).toBe("220.5 lb");
    expect(formatEstimate(null, "metric")).toBe("—");
  });
});
