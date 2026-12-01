import { describe, expect, it } from "vitest";
import { cmToFeetInches, displayWeight, formatDuration, formatWeight, toKg } from "@/domain/units";

describe("units", () => {
  it("round-trips pounds through canonical kilograms", () => {
    expect(displayWeight(toKg(225, "imperial"), "imperial")).toBe(225);
    expect(formatWeight(toKg(230, "imperial"), "imperial")).toBe("230 lb");
    expect(formatWeight(102.5, "metric")).toBe("102.5 kg");
  });
  it("formats heights and durations", () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(95)).toBe("1:35");
  });
});
