import { describe, expect, it } from "vitest";
import { describeTempo, parseTempo, tempoPhaseAt } from "@/domain/tempo";

describe("parseTempo", () => {
  it("reads slashes, dashes and bare digits", () => {
    expect(parseTempo("3/1/1/0")?.text).toBe("3/1/1/0");
    expect(parseTempo("3-1-1-0")?.text).toBe("3/1/1/0");
    expect(parseTempo("3110")?.text).toBe("3/1/1/0");
    expect(parseTempo(" 2 / 0 / 1 / 2 ")?.perRepSeconds).toBe(5);
  });

  it("accepts three parts (no top pause) and X for explosive", () => {
    const t = parseTempo("2-0-X");
    expect(t?.text).toBe("2/0/X/0");
    expect(t?.phases[2].explosive).toBe(true);
    expect(t?.phases[3].seconds).toBe(0);
  });

  it("rejects things that are not a tempo", () => {
    expect(parseTempo(null)).toBeNull();
    expect(parseTempo("")).toBeNull();
    expect(parseTempo("fast")).toBeNull();
    expect(parseTempo("3/1")).toBeNull();
    expect(parseTempo("0/0/0/0")).toBeNull();
    expect(parseTempo("3/1/1/0/2")).toBeNull();
  });

  it("describes itself for assistive tech", () => {
    expect(describeTempo(parseTempo("3/1/1/0")!)).toBe("Tempo 3, 1, 1, 0: lower for 3 seconds, hold 1, lift in 1, no pause at the top");
  });
});

describe("tempoPhaseAt", () => {
  const t = parseTempo("3/1/1/0")!;
  it("walks the phases in order, skipping zero-second ones, and loops", () => {
    expect(tempoPhaseAt(t, 0).index).toBe(0);
    expect(tempoPhaseAt(t, 2999).index).toBe(0);
    expect(tempoPhaseAt(t, 3000).index).toBe(1);
    expect(tempoPhaseAt(t, 4000).index).toBe(2);
    expect(tempoPhaseAt(t, 5000).index).toBe(0); // top pause is 0 s: straight back to lowering
    expect(tempoPhaseAt(t, 3500).progress).toBeCloseTo(0.5);
  });
});
