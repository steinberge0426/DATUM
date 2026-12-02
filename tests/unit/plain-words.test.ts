import { describe, expect, it } from "vitest";
import { effortWords, phaseWord, prescriptionWords, restWords, setLineWords, tempoWords, weekPhrase, workoutsDone, TECHNIQUE_PLAIN } from "@/lib/format";
import { macroPills, macroSentence } from "@/features/nutrition/format";
import { forLine, phaseBlocks, GOAL_ICON } from "@/features/programs/labels";

/* The plasma-glow boards put plain words on screen instead of coach shorthand. */
describe("plain words", () => {
  it("writes a set with its unit and the word reps", () => {
    expect(setLineWords(127.0059, 8, "imperial")).toBe("280 lb × 8 reps");
    expect(setLineWords(100, 1, "metric")).toBe("100 kg × 1 rep");
    expect(setLineWords(null, 12, "metric")).toBe("12 reps");
    expect(setLineWords(null, null, "metric", 45)).toBe("45 sec hold");
  });

  it("writes a prescription as sets of reps", () => {
    expect(prescriptionWords({ sets: 4, repsMin: 6, repsMax: 8 })).toBe("4 sets of 6–8 reps");
    expect(prescriptionWords({ sets: 3, repsMin: 10, repsMax: 10 })).toBe("3 sets of 10 reps");
    expect(prescriptionWords({ sets: 1, repsMin: 1, repsMax: 1 })).toBe("1 set of 1 rep");
    expect(prescriptionWords({ sets: 3, repsMin: 1, repsMax: 1, durationSec: 45 })).toBe("3 holds of 45 sec");
    expect(prescriptionWords(null)).toBe("");
  });

  it("writes rest in minutes or seconds", () => {
    expect(restWords(180)).toBe("3 min");
    expect(restWords(90)).toBe("90 sec");
    expect(restWords(150)).toBe("2 min 30 sec");
    expect(restWords(60)).toBe("1 min");
    expect(restWords(0)).toBe("none");
  });

  it("writes effort in the tank", () => {
    expect(effortWords(1)).toBe("leave 1 rep in the tank");
    expect(effortWords(2)).toBe("leave 2 reps in the tank");
    expect(effortWords(0)).toBe("go to failure");
    expect(effortWords(8, "rpe")).toBe("effort 8 of 10");
    expect(effortWords(null)).toBe("");
  });

  it("renames the seed's phases for beginners", () => {
    expect(phaseWord("Deload", true)).toBe("Easy");
    expect(phaseWord("Wave 2 deload", true)).toBe("Easy");
    expect(phaseWord("Express")).toBe("Test");
    expect(phaseWord("Build")).toBe("Build");
    expect(phaseWord(null)).toBe("");
  });

  it("counts workouts and weeks in sentences", () => {
    expect(workoutsDone(21, 48)).toBe("21 of 48 workouts done");
    expect(weekPhrase(6, 12, 2)).toBe("Week 6 of 12, day 2.");
    expect(weekPhrase(6, 12)).toBe("Week 6 of 12.");
  });

  it("turns a tempo code into one sentence", () => {
    expect(tempoWords("3-1-1-0")).toBe("Tempo: lower for 3 seconds, hold for 1, then lift in 1.");
    expect(tempoWords("3010")).toBe("Tempo: lower for 3 seconds, then lift in 1.");
    expect(tempoWords("2-2-X-0")).toBe("Tempo: lower for 2 seconds, hold for 2, then drive up.");
    expect(tempoWords("")).toBe("");
  });

  it("explains techniques in a few words", () => {
    expect(TECHNIQUE_PLAIN.drop_set).toBe("drop set: lighten and keep going");
    expect(TECHNIQUE_PLAIN.myo_reps).toBe("myo-reps, short rests and go again");
  });
});

describe("nutrition words", () => {
  const m = { proteinG: 42, carbsG: 85.4, fatG: 2.25 };
  it("writes macros as a sentence, not P · C · F", () => {
    expect(macroSentence(m)).toBe("Protein 42 g, carbs 85 g, fat 2.3 g");
  });
  it("gives three pills in order", () => {
    expect(macroPills(m).map((p) => p.text)).toEqual(["Protein 42 g", "Carbs 85 g", "Fat 2.3 g"]);
    expect(macroPills(m).map((p) => p.key)).toEqual(["protein", "carbs", "fat"]);
  });
});

describe("program blocks", () => {
  it("folds consecutive weeks of one phase into a block", () => {
    const weeks = [
      { weekNumber: 1, name: "Build" }, { weekNumber: 2, name: "Build" }, { weekNumber: 3, name: "Build" },
      { weekNumber: 4, name: "Deload", isDeload: true },
      { weekNumber: 5, name: "Load" }, { weekNumber: 6, name: "Load" }, { weekNumber: 7, name: "Load" },
      { weekNumber: 8, name: "Deload", isDeload: true },
      { weekNumber: 9, name: "Intensify" }, { weekNumber: 10, name: "Intensify" }, { weekNumber: 11, name: "Intensify" },
      { weekNumber: 12, name: "Express" },
    ];
    expect(phaseBlocks(weeks).map((b) => `${b.label}:${b.start}+${b.span}${b.easy ? "e" : ""}`)).toEqual([
      "Build:1+3", "Easy:4+1e", "Load:5+3", "Easy:8+1e", "Intensify:9+3", "Test:12+1",
    ]);
  });
  it("keeps wave deloads apart", () => {
    const weeks = Array.from({ length: 8 }, (_, i) => ({ weekNumber: i + 1, name: (i + 1) % 4 === 0 ? `Wave ${Math.ceil((i + 1) / 4)} deload` : `Wave ${Math.ceil((i + 1) / 4)}: fives`, isDeload: (i + 1) % 4 === 0 }));
    expect(phaseBlocks(weeks).map((b) => b.label)).toEqual(["Wave 1: fives", "Easy", "Wave 2: fives", "Easy"]);
  });
  it("says who a program is for", () => {
    expect(forLine("get_stronger", "intermediate")).toBe("For intermediates who want to get stronger.");
    expect(forLine("general_fitness", "beginner")).toBe("For beginners who want to get fit.");
    expect(forLine("athletic", "advanced")).toBe("For advanced lifters who want to train for sport.");
  });
  it("has an icon for every goal", () => {
    for (const goal of ["get_stronger", "build_muscle", "lose_fat", "general_fitness", "athletic"]) expect(GOAL_ICON[goal]?.d).toMatch(/^M/);
  });
});
