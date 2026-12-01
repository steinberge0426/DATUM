import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, uid } from "./helpers";
import { addDays, startOfWeek, todayInTz } from "@/domain/dates";
import { fromKg, toKg } from "@/domain/units";

let env: Awaited<ReturnType<typeof setupDb>>;
beforeAll(async () => {
  env = await setupDb();
});
afterAll(() => env.cleanup());

const lb = (v: number) => toKg(v, "imperial");
const asLb = (kg: number | null) => (kg == null ? null : Math.round(fromKg(kg, "imperial") * 2) / 2);

describe("percentage wave programs", () => {
  it("loads each wave set from the estimated max and recommends the top set", async () => {
    const S = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    const { db } = env;
    const squat = uid();
    await db.insert(S.exercises).values({ id: squat, slug: "back-squat", name: "Back Squat", primaryMuscles: ["quads"], equipment: "barbell", bodyRegion: "lower" });
    const programId = uid();
    await db.insert(S.programs).values({ id: programId, slug: "wave", name: "Wave", goal: "get_stronger", difficulty: "intermediate", durationWeeks: 1, daysPerWeek: 1, defaultWeekdays: [1], equipment: ["barbell"], status: "published" });
    const weekId = uid();
    await db.insert(S.programWeeks).values({ id: weekId, programId, weekNumber: 1 });
    const dayId = uid();
    await db.insert(S.programDays).values({ id: dayId, programId, weekId, dayNumber: 1, name: "Squat" });
    const pde = uid();
    await db.insert(S.programDayExercises).values({ id: pde, dayId, exerciseId: squat, position: 1, technique: "amrap" });
    await db.insert(S.programDaySets).values([
      { id: uid(), dayExerciseId: pde, setNumber: 1, setType: "working", targetRepsMin: 5, targetRepsMax: 5, targetPercent1rm: 58.5 },
      { id: uid(), dayExerciseId: pde, setNumber: 2, setType: "working", targetRepsMin: 5, targetRepsMax: 5, targetPercent1rm: 67.5 },
      { id: uid(), dayExerciseId: pde, setNumber: 3, setType: "amrap", targetRepsMin: 5, targetRepsMax: 5, targetPercent1rm: 76.5 },
    ]);

    const u = await makeUser("wave@example.com");
    await db.update(S.userSettings).set({ units: "imperial", progressionPrefs: { upperIncrement: 5, lowerIncrement: 10, accessoryIncrement: 5, style: "standard" } }).where(eq(S.userSettings.userId, u.id));
    // An existing 300 lb estimated max
    await db.insert(S.personalRecords).values({ id: uid(), userId: u.id, exerciseId: squat, kind: "est_1rm", value: lb(300), achievedAt: new Date() });

    const { enroll } = await import("@/server/services/programs");
    const { startWorkout, getWorkoutState } = await import("@/server/services/workouts");
    const enrollmentId = await enroll(u.id, programId, { startDate: addDays(startOfWeek(todayInTz("UTC"), 1), 0), trainingWeekdays: [1] });
    const w = uid();
    await startWorkout(u.id, { workoutId: w, kind: "program", enrollmentId, weekNumber: 1, dayNumber: 1 });
    const ex = (await getWorkoutState(u.id, w))!.exercises[0];
    expect(ex.sets.map((s) => asLb(s.weightKg))).toEqual([175, 205, 230]); // 175.5 -> 175, 202.5 -> 205, 229.5 -> 230
    expect(ex.recommendation).toMatchObject({ reps: 5 });
    expect(asLb(ex.recommendation!.weightKg)).toBe(230);
    expect(ex.recommendation!.reason).toMatch(/76.5% of your 300 lb/);
  });
});
