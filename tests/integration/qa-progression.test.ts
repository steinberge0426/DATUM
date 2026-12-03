/**
 * QA: progression correctness at the service level (imperial increments, "no increase
 * on missed reps", recommendations from completed sets, exact holds, deload weeks,
 * top-set/back-off programs, stall deloads) and mid-workout substitution.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, makeProgram, seedLibrary, seedProgram, sets, type LogPlan } from "./qa-seed";
import { fromKg, toKg } from "@/domain/units";
import { addDays } from "@/domain/dates";
import type { SetState } from "@/lib/workout-types";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;

const lb = (v: number) => toKg(v, "imperial");
const asLb = (kg: number | null | undefined) => (kg == null ? null : Math.round(fromKg(kg, "imperial") * 2) / 2);

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

async function newUser(email: string, units: "metric" | "imperial") {
  const { registerUser } = await import("@/server/services/auth-service");
  const { saveOnboarding } = await import("@/server/services/profile");
  const u = await registerUser({ email, password: "correct horse battery", name: email, timezone: "UTC" });
  await saveOnboarding(u.id, { goal: "get_stronger", experience: "intermediate", daysPerWeek: 3, equipment: ["barbell", "dumbbell"], location: "commercial_gym", units, bodyweight: null, heightCm: null });
  return u;
}

/** Start the slot, capture state, log with the plan, finish. */
async function session(userId: string, enrollmentId: string, week: number, day: number, date: string, plan: (slug: string) => LogPlan = () => ({}), opts: { skipLast?: string } = {}) {
  const W = await import("@/server/services/workouts");
  const workoutId = uid();
  expect(await W.startWorkout(userId, { workoutId, kind: "program", enrollmentId, weekNumber: week, dayNumber: day }, { now: at(date, "17:00") })).toBe(workoutId);
  const state = (await W.getWorkoutState(userId, workoutId))!;
  let ops = acceptAll(workoutId, state.exercises, at(date, "17:00"), plan);
  if (opts.skipLast) {
    const ex = state.exercises.find((e) => e.exercise.slug === opts.skipLast)!;
    const lastId = ex.sets[ex.sets.length - 1].id;
    ops = ops.filter((o) => o.set.id !== lastId);
  }
  const res = await W.applyOps(userId, ops);
  expect(res.rejected).toEqual([]);
  const summary = await W.finishWorkout(userId, workoutId, { now: at(date, "17:45") });
  return { workoutId, state, summary, ops };
}

const rec = (state: Awaited<ReturnType<typeof session>>["state"], slug: string) => state.exercises.find((e) => e.exercise.slug === slug)!;

describe("double progression in pounds", () => {
  let user: { id: string };
  let enrollmentId: string;
  const mondays = ["2026-08-03", "2026-08-10", "2026-08-17", "2026-08-24", "2026-08-31"];

  beforeAll(async () => {
    user = await newUser("imperial@example.com", "imperial");
    const { programId } = await makeProgram({
      slug: "imp-4x8",
      durationWeeks: 5,
      defaultWeekdays: [1],
      week: () => [
        {
          name: "Press",
          exercises: [
            { exerciseId: exId.get("barbell-bench-press")!, sets: sets(4, [8, 8], 2) },
            { exerciseId: exId.get("back-squat")!, sets: sets(3, [8, 12], 2) },
            { exerciseId: exId.get("hammer-curl")!, sets: sets(3, [8, 12], 2) },
          ],
        },
      ],
    });
    const { enroll } = await import("@/server/services/programs");
    enrollmentId = await enroll(user.id, programId, { startDate: mondays[0], trainingWeekdays: [1] });
  });

  it("225 x 8 x 4 at RIR 2 -> 230 next time; squat 315 x 12 x 3 -> 325 x 8", async () => {
    const s1 = await session(user.id, enrollmentId, 1, 1, mondays[0], (slug) => ({ startKg: slug === "barbell-bench-press" ? lb(225) : slug === "back-squat" ? lb(315) : lb(27.5) }));
    expect(rec(s1.state, "barbell-bench-press").recommendation).toMatchObject({ action: "start", weightKg: null, reps: 8 });
    // The stored sets are what the lifter typed, in kg.
    const S = await import("@/server/db/schema");
    const benchSets = await env.db.select().from(S.workoutSets).where(and(eq(S.workoutSets.workoutId, s1.workoutId), eq(S.workoutSets.exerciseId, exId.get("barbell-bench-press")!)));
    expect(benchSets.map((s) => asLb(s.weightKg))).toEqual([225, 225, 225, 225]);
    expect(benchSets.every((s) => s.reps === 8 && s.rir === 2 && s.isCompleted)).toBe(true);
    expect(s1.summary.volumeKg).toBeCloseTo(lb(225) * 32 + lb(315) * 36 + lb(27.5) * 36, 6);

    const W = await import("@/server/services/workouts");
    const w2 = uid();
    await W.startWorkout(user.id, { workoutId: w2, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at(mondays[1], "17:00") });
    const state = (await W.getWorkoutState(user.id, w2))!;
    const bench = rec(state, "barbell-bench-press");
    expect(bench.recommendation).toMatchObject({ action: "increase", reps: 8 });
    expect(asLb(bench.recommendation!.weightKg)).toBe(230);
    expect(bench.recommendation!.reason).toMatch(/Add 5 lb/);
    expect(bench.previous!.sets.map((s) => [asLb(s.weightKg), s.reps, s.rir])).toEqual([[225, 8, 2], [225, 8, 2], [225, 8, 2], [225, 8, 2]]);
    expect(bench.sets.map((s) => [asLb(s.weightKg), s.reps, s.isCompleted])).toEqual([[230, 8, false], [230, 8, false], [230, 8, false], [230, 8, false]]);
    const squat = rec(state, "back-squat");
    expect(squat.recommendation).toMatchObject({ action: "increase", reps: 8 });
    expect(asLb(squat.recommendation!.weightKg)).toBe(325); // lower-body increment 10 lb
    const curl = rec(state, "hammer-curl");
    // Accessory step 5 lb from an off-grid 27.5 lb: 32.5 snaps to the 5 lb plate grid (documented in roundToIncrement).
    expect(asLb(curl.recommendation!.weightKg)).toBe(35);
    await W.discardWorkout(user.id, w2);
  });

  it("missing a rep means no increase, and the recommendation follows what was lifted, not what was planned", async () => {
    // Week 2: 230 x 8, 8, 8, 7 (one rep short on the last set). Squat and curl as recommended.
    const s2 = await session(user.id, enrollmentId, 2, 1, mondays[1], (slug) => (slug === "barbell-bench-press" ? { reps: (_s: SetState, i: number) => (i === 3 ? 7 : 8) } : {}));
    expect(rec(s2.state, "barbell-bench-press").sets.map((s) => asLb(s.weightKg))).toEqual([230, 230, 230, 230]);

    const W = await import("@/server/services/workouts");
    const w3 = uid();
    await W.startWorkout(user.id, { workoutId: w3, kind: "program", enrollmentId, weekNumber: 3, dayNumber: 1 }, { now: at(mondays[2], "17:00") });
    let state = (await W.getWorkoutState(user.id, w3))!;
    const bench = rec(state, "barbell-bench-press");
    expect(bench.recommendation!.action).toBe("hold");
    expect(asLb(bench.recommendation!.weightKg)).toBe(230);
    expect(bench.sets.every((s) => asLb(s.weightKg) === 230)).toBe(true);
    // Squat hit 325 x 8 (bottom of 8-12) -> same load, 9 reps.
    expect(rec(state, "back-squat").recommendation).toMatchObject({ action: "reps", reps: 9 });
    expect(asLb(rec(state, "back-squat").recommendation!.weightKg)).toBe(325);
    await W.discardWorkout(user.id, w3);

    // Week 3: the lifter ignores the 230 suggestion and benches 235 x 8 x 4; skips the last squat set.
    const s3 = await session(user.id, enrollmentId, 3, 1, mondays[2], (slug) => (slug === "barbell-bench-press" ? { weightKg: lb(235), reps: 8 } : {}), { skipLast: "back-squat" });
    expect(s3.summary.sets).toBe(4 + 2 + 3);

    const w4 = uid();
    await W.startWorkout(user.id, { workoutId: w4, kind: "program", enrollmentId, weekNumber: 4, dayNumber: 1 }, { now: at(mondays[3], "17:00") });
    state = (await W.getWorkoutState(user.id, w4))!;
    const b4 = rec(state, "barbell-bench-press");
    expect(b4.recommendation!.action).toBe("increase");
    expect(asLb(b4.recommendation!.weightKg)).toBe(240); // from the 235 actually lifted, not the 230 prescribed
    expect(asLb(b4.previous!.sets[0].weightKg)).toBe(235);
    const sq4 = rec(state, "back-squat");
    expect(sq4.recommendation!.action).toBe("hold");
    expect(sq4.recommendation!.reason).toMatch(/Not every set was completed/);
    expect(asLb(sq4.recommendation!.weightKg)).toBe(325);
    await W.discardWorkout(user.id, w4);
  });

  it("'same load' recommendations return the load actually lifted, even off the plate grid", async () => {
    // 227.5 lb with micro plates, 8/8/8/7: the hold must say 227.5, not round it to 230.
    const s4 = await session(user.id, enrollmentId, 4, 1, mondays[3], (slug) => (slug === "barbell-bench-press" ? { weightKg: lb(227.5), reps: (_s: SetState, i: number) => (i === 3 ? 7 : 8) } : {}));
    expect(s4.summary.sets).toBe(10);
    const W = await import("@/server/services/workouts");
    const w5 = uid();
    await W.startWorkout(user.id, { workoutId: w5, kind: "program", enrollmentId, weekNumber: 5, dayNumber: 1 }, { now: at(mondays[4], "17:00") });
    const state = (await W.getWorkoutState(user.id, w5))!;
    const bench = rec(state, "barbell-bench-press");
    expect(bench.recommendation!.action).toBe("hold");
    expect(asLb(bench.recommendation!.weightKg)).toBe(227.5);
    expect(bench.sets.every((s) => asLb(s.weightKg) === 227.5)).toBe(true);
    await W.discardWorkout(user.id, w5);
  });
});

describe("metric rounding", () => {
  it("holds 12.5 kg dumbbells at 12.5 and adds the configured 2 kg step on an increase", async () => {
    const user = await newUser("metric-db@example.com", "metric");
    const { programId } = await makeProgram({
      slug: "metric-db",
      durationWeeks: 3,
      defaultWeekdays: [1],
      week: () => [{ name: "Arms", exercises: [{ exerciseId: exId.get("hammer-curl")!, sets: sets(3, [8, 12], 2) }, { exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [5, 5], 2) }] }],
    });
    const { enroll } = await import("@/server/services/programs");
    const enrollmentId = await enroll(user.id, programId, { startDate: "2026-08-03", trainingWeekdays: [1] });
    await session(user.id, enrollmentId, 1, 1, "2026-08-03", (slug) => (slug === "hammer-curl" ? { startKg: 12.5, reps: 10 } : { startKg: 101.25, reps: 5 }));
    const W = await import("@/server/services/workouts");
    const w2 = uid();
    await W.startWorkout(user.id, { workoutId: w2, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at("2026-08-10", "17:00") });
    const state = (await W.getWorkoutState(user.id, w2))!;
    const curl = rec(state, "hammer-curl");
    expect(curl.recommendation).toMatchObject({ action: "reps", reps: 11, weightKg: 12.5 });
    expect(curl.sets.map((s) => s.weightKg)).toEqual([12.5, 12.5, 12.5]);
    // Bench at 101.25 kg (1.25 plates) x 5 x 3 at target -> +2.5 kg = 103.75, snapped to the 2.5 kg plate grid.
    const bench = rec(state, "barbell-bench-press");
    expect(bench.recommendation!.action).toBe("increase");
    expect(bench.recommendation!.weightKg).toBe(105);
    await W.discardWorkout(user.id, w2);
    // Curls 12.5 x 12 x 3 -> increase by the 2 kg accessory step.
    await session(user.id, enrollmentId, 2, 1, "2026-08-10", (slug) => (slug === "hammer-curl" ? { reps: 12 } : {}));
    const w3 = uid();
    await W.startWorkout(user.id, { workoutId: w3, kind: "program", enrollmentId, weekNumber: 3, dayNumber: 1 }, { now: at("2026-08-17", "17:00") });
    const c3 = rec((await W.getWorkoutState(user.id, w3))!, "hammer-curl");
    expect(c3.recommendation!.action).toBe("increase");
    expect(c3.recommendation!.weightKg).toBeGreaterThanOrEqual(14);
    expect(c3.recommendation!.weightKg).toBeLessThanOrEqual(14.5);
    await W.discardWorkout(user.id, w3);
  });
});

describe("Peak (real program): deload week, top set and back-offs", () => {
  let user: { id: string };
  let enrollmentId: string;
  const start = "2026-08-03";
  const monday = (week: number) => addDays(start, (week - 1) * 7);
  const START_KG: Record<string, number> = { "back-squat": 140, "front-squat": 100, "leg-curl": 50, "cable-crunch": 40 };

  beforeAll(async () => {
    user = await newUser("peak@example.com", "metric");
    const programId = await seedProgram("strength-peak", exId);
    const { enroll } = await import("@/server/services/programs");
    enrollmentId = await enroll(user.id, programId, { startDate: start, trainingWeekdays: [1, 3, 5] });
  });

  it("week 4 (5 x 5) -> week 5 deload at ~85%, which never drives progression", async () => {
    const s4 = await session(user.id, enrollmentId, 4, 1, monday(4), (slug) => ({ startKg: START_KG[slug], rir: 2 }));
    const sq4 = rec(s4.state, "back-squat");
    expect(sq4.sets.map((s) => s.setType)).toEqual(["warmup", "warmup", "warmup", "working", "working", "working", "working", "working"]);
    expect(sq4.prescription).toMatchObject({ sets: 5, repsMin: 5, repsMax: 5, targetRir: 1 });
    expect(s4.summary.sets).toBe(5 + 3 + 2 + 2);

    const W = await import("@/server/services/workouts");
    const w5 = uid();
    await W.startWorkout(user.id, { workoutId: w5, kind: "program", enrollmentId, weekNumber: 5, dayNumber: 1 }, { now: at(monday(5), "17:00") });
    const sq5 = rec((await W.getWorkoutState(user.id, w5))!, "back-squat");
    expect(sq5.prescription).toMatchObject({ sets: 2, repsMin: 5, repsMax: 5, targetRir: 4 });
    expect(sq5.recommendation).toMatchObject({ action: "light", weightKg: 120, reps: 5 }); // 85% of 140 = 119 -> 120
    const working = sq5.sets.filter((s) => s.setType === "working");
    expect(working.map((s) => [s.weightKg, s.reps, s.targetRir])).toEqual([[120, 5, 4], [120, 5, 4]]);
    expect(sq5.sets.filter((s) => s.setType === "warmup").map((s) => s.weightKg)).toEqual([60, 85]);
    await W.discardWorkout(user.id, w5);
    await session(user.id, enrollmentId, 5, 1, monday(5), () => ({ rir: 4 }));
  });

  it("week 6: the top triple is estimated from week 4's fives (deload ignored, new rep target: S-31), back-offs derive from it", async () => {
    const W = await import("@/server/services/workouts");
    const w6 = uid();
    await W.startWorkout(user.id, { workoutId: w6, kind: "program", enrollmentId, weekNumber: 6, dayNumber: 1 }, { now: at(monday(6), "17:00") });
    const sq6 = rec((await W.getWorkoutState(user.id, w6))!, "back-squat");
    expect(sq6.sets.map((s) => s.setType)).toEqual(["warmup", "warmup", "warmup", "top", "backoff", "backoff", "backoff"]);
    expect(sq6.prescription).toMatchObject({ sets: 4, repsMin: 3, repsMax: 3, targetRir: 2 });
    // 140 x 5 at RIR 2 is a 7-rep capacity (e1RM 172.7); a triple at RIR 2 (5 in capacity) is 148 -> 147.5.
    expect(sq6.recommendation).toMatchObject({ action: "start", weightKg: 147.5, reps: 3 });
    expect(sq6.recommendation!.reason).toMatch(/New rep target: 3 instead of 5/);
    expect(sq6.recommendation!.previous).toMatchObject({ weightKg: 140, reps: 5 });
    // "Previous" is the session progression read (week 4), not the deload in between (S-25).
    expect(sq6.previous!.date).toBe(sq6.recommendation!.previous!.date);
    expect(sq6.previous!.date).toBe(at(monday(4), "17:00"));
    expect(sq6.previous!.sets.filter((s) => s.setType === "working").every((s) => s.weightKg === 140)).toBe(true);
    const top = sq6.sets.find((s) => s.setType === "top")!;
    const backoffs = sq6.sets.filter((s) => s.setType === "backoff");
    expect([top.weightKg, top.reps]).toEqual([147.5, 3]);
    expect(backoffs.map((s) => [s.weightKg, s.reps, s.targetRepsMin, s.targetRepsMax])).toEqual([[125, 5, 5, 5], [125, 5, 5, 5], [125, 5, 5, 5]]); // 85% of 147.5 = 125.4 -> 125
    await W.discardWorkout(user.id, w6);
    await session(user.id, enrollmentId, 6, 1, monday(6));
    // Week 7: only the top set counts. 147.5 x 3 at RIR 2 (target now 1) -> 152.5; back-offs 130.
    const w7 = uid();
    await W.startWorkout(user.id, { workoutId: w7, kind: "program", enrollmentId, weekNumber: 7, dayNumber: 1 }, { now: at(monday(7), "17:00") });
    const sq7 = rec((await W.getWorkoutState(user.id, w7))!, "back-squat");
    expect(sq7.recommendation).toMatchObject({ action: "increase", weightKg: 152.5, reps: 3 });
    expect(sq7.recommendation!.previous).toMatchObject({ weightKg: 147.5, reps: 3 });
    expect(sq7.sets.filter((s) => s.setType === "backoff").every((s) => s.weightKg === 130)).toBe(true);
    await W.discardWorkout(user.id, w7);
  });
});

describe("stall", () => {
  it("three exposures without e1RM progress and a missed set -> 10% deload", async () => {
    const user = await newUser("stall@example.com", "metric");
    const { programId } = await makeProgram({ slug: "stall", durationWeeks: 4, defaultWeekdays: [1], week: () => [{ name: "Bench", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }] }] });
    const { enroll } = await import("@/server/services/programs");
    const enrollmentId = await enroll(user.id, programId, { startDate: "2026-08-03", trainingWeekdays: [1] });
    const reps = (list: number[]) => ({ weightKg: 100, reps: (_s: SetState, i: number) => list[i] });
    await session(user.id, enrollmentId, 1, 1, "2026-08-03", () => reps([8, 8, 8]));
    await session(user.id, enrollmentId, 2, 1, "2026-08-10", () => reps([8, 8, 7]));
    await session(user.id, enrollmentId, 3, 1, "2026-08-17", () => reps([8, 7, 6]));
    const W = await import("@/server/services/workouts");
    const w4 = uid();
    await W.startWorkout(user.id, { workoutId: w4, kind: "program", enrollmentId, weekNumber: 4, dayNumber: 1 }, { now: at("2026-08-24", "17:00") });
    const bench = rec((await W.getWorkoutState(user.id, w4))!, "barbell-bench-press");
    expect(bench.recommendation).toMatchObject({ action: "deload", weightKg: 90, reps: 8 });
    expect(bench.sets.every((s) => s.weightKg === 90)).toBe(true);
  });
});

describe("substitution", () => {
  let user: { id: string };
  let other: { id: string };
  let enrollmentId: string;
  let programId: string;
  const bench = () => exId.get("barbell-bench-press")!;
  const dbBench = () => exId.get("dumbbell-bench-press")!;

  beforeAll(async () => {
    user = await newUser("sub@example.com", "metric");
    other = await newUser("sub-other@example.com", "metric");
    ({ programId } = await makeProgram({ slug: "sub", durationWeeks: 3, defaultWeekdays: [1], week: () => [{ name: "Upper", exercises: [{ exerciseId: bench(), sets: sets(3, [8, 8], 2) }, { exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) }] }] }));
    const { enroll } = await import("@/server/services/programs");
    enrollmentId = await enroll(user.id, programId, { startDate: "2026-08-03", trainingWeekdays: [1] });
    await session(user.id, enrollmentId, 1, 1, "2026-08-03", () => ({ startKg: 100 }));
  });

  it("swaps for one session: program untouched, history shows the replacement, previous attaches correctly", async () => {
    const W = await import("@/server/services/workouts");
    const S = await import("@/server/db/schema");
    const H = await import("@/server/services/history");
    const E = await import("@/server/services/exercise-history");
    const w2 = uid();
    await W.startWorkout(user.id, { workoutId: w2, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at("2026-08-10", "17:00") });
    let state = (await W.getWorkoutState(user.id, w2))!;
    const we = rec(state, "barbell-bench-press");
    expect(we.recommendation).toMatchObject({ action: "increase", weightKg: 102.5 });

    const swapped = await W.substituteExercise(user.id, w2, we.id, dbBench(), "Bench taken");
    expect(swapped.exercise.id).toBe(dbBench());
    expect(swapped.originalExercise).toMatchObject({ id: bench(), name: "Barbell Bench Press" });
    expect(swapped.substitutionReason).toBe("Bench taken");
    expect(swapped.recommendation?.action).toBe("start"); // no dumbbell history
    expect(swapped.previous).toBeNull();
    expect(swapped.sets.map((s) => [s.weightKg, s.targetRepsMin, s.targetRepsMax, s.isCompleted])).toEqual([[null, 8, 8, false], [null, 8, 8, false], [null, 8, 8, false]]);
    // Same substitute again is a no-op; the original stays the program's exercise.
    const again = await W.substituteExercise(user.id, w2, we.id, dbBench(), "x");
    expect(again.originalExercise?.id).toBe(bench());
    // Another user's custom exercise is not usable as a substitute.
    const { createCustomExercise } = await import("@/server/services/exercises");
    const theirs = await createCustomExercise(other.id, { name: "Secret Press", primaryMuscles: ["chest"], equipment: "machine", trackingType: "weight_reps", bodyRegion: "upper" });
    await expect(W.substituteExercise(user.id, w2, we.id, theirs.id)).rejects.toMatchObject({ code: "not_found" });

    state = (await W.getWorkoutState(user.id, w2))!;
    const ops = acceptAll(w2, state.exercises, at("2026-08-10", "17:00"), (slug) => ({ startKg: slug === "dumbbell-bench-press" ? 40 : 100 }));
    await W.applyOps(user.id, ops);
    // Once sets are logged, the exercise can no longer be swapped.
    await expect(W.substituteExercise(user.id, w2, we.id, bench())).rejects.toMatchObject({ code: "invalid" });
    const summary = await W.finishWorkout(user.id, w2, { now: at("2026-08-10", "17:45") });
    expect(summary.sets).toBe(6);

    // Program rows are unchanged.
    const programRows = await env.db.select().from(S.programDayExercises).innerJoin(S.programDays, eq(S.programDays.id, S.programDayExercises.dayId)).where(eq(S.programDays.programId, programId));
    expect(programRows.map((r) => r.program_day_exercises.exerciseId).filter((x) => x === dbBench())).toHaveLength(0);
    expect(programRows.filter((r) => r.program_day_exercises.exerciseId === bench())).toHaveLength(3);

    // History shows the replacement with the original.
    const detail = (await H.workoutDetail(user.id, w2))!;
    const dex = detail.exercises.find((e) => e.id === we.id)!;
    expect(dex.exercise.id).toBe(dbBench());
    expect(dex.originalExercise).toMatchObject({ name: "Barbell Bench Press" });
    expect(dex.substitutionReason).toBe("Bench taken");
    expect(dex.sets.map((s) => s.weightKg)).toEqual([40, 40, 40]);
    // Sets and records belong to the exercise performed.
    const rows = await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.workoutExerciseId, we.id));
    expect(rows.every((s) => s.exerciseId === dbBench())).toBe(true);
    const prs = await env.db.select().from(S.personalRecords).where(and(eq(S.personalRecords.userId, user.id), eq(S.personalRecords.workoutId, w2)));
    expect(new Set(prs.map((p) => p.exerciseId))).toEqual(new Set([dbBench(), exId.get("barbell-row")!]));
    expect((await E.exerciseSessions(user.id, dbBench())).map((s) => s.workoutId)).toEqual([w2]);
    expect((await E.exerciseSessions(user.id, bench()))).toHaveLength(1);

    // Next week the program exercise is back, with its own previous (week 1), unaffected by the dumbbell session.
    const w3 = uid();
    await W.startWorkout(user.id, { workoutId: w3, kind: "program", enrollmentId, weekNumber: 3, dayNumber: 1 }, { now: at("2026-08-17", "17:00") });
    const b3 = rec((await W.getWorkoutState(user.id, w3))!, "barbell-bench-press");
    expect(b3.originalExercise).toBeNull();
    expect(b3.recommendation).toMatchObject({ action: "increase", weightKg: 102.5 });
    expect(b3.previous!.date).toBe(at("2026-08-03", "17:00"));
    await W.discardWorkout(user.id, w3);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
