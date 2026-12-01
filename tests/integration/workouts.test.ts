import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, seedContent, makeUser, uid } from "./helpers";
import type { SetState, SyncOp } from "@/lib/workout-types";
import { addDays, startOfWeek, todayInTz } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let content: Awaited<ReturnType<typeof seedContent>>;
let alice: { id: string };
let bob: { id: string };
let enrollmentId: string;

// Dates relative to the real clock so the suite never runs "in the future".
const base = addDays(startOfWeek(todayInTz("UTC"), 1), -14); // Monday, two weeks ago
const at = (dayOffset: number, hhmm: string) => Date.parse(`${addDays(base, dayOffset)}T${hhmm}:00Z`);

beforeAll(async () => {
  env = await setupDb();
  content = await seedContent();
  alice = await makeUser("alice@example.com");
  bob = await makeUser("bob@example.com");
  const { enroll } = await import("@/server/services/programs");
  enrollmentId = await enroll(alice.id, content.programId, { startDate: base, trainingWeekdays: [1, 4] });
});
afterAll(() => env.cleanup());

const W = () => import("@/server/services/workouts");

type UpsertOp = Extract<SyncOp, { type: "set.upsert" }>;
function completeOps(workoutId: string, weId: string, sets: SetState[], weightKg: number, reps: number, ts: number): UpsertOp[] {
  return sets.map((s, i) => ({
    opId: uid(),
    ts: ts + i,
    type: "set.upsert" as const,
    workoutId,
    workoutExerciseId: weId,
    set: { ...s, weightKg, reps, rir: 2, isCompleted: true, completedAt: ts + i, clientUpdatedAt: ts + i },
  }));
}

describe("workout lifecycle", () => {
  const w1 = uid();

  it("starts a program workout idempotently and pre-fills prescribed sets", async () => {
    const { startWorkout, getWorkoutState } = await W();
    const S = await import("@/server/db/schema");
    const input = { workoutId: w1, kind: "program" as const, enrollmentId, weekNumber: 1, dayNumber: 1 };
    expect(await startWorkout(alice.id, input, { now: at(0, "17:00") })).toBe(w1);
    expect(await startWorkout(alice.id, input)).toBe(w1); // duplicate submission
    const rows = await env.db.select().from(S.workouts).where(eq(S.workouts.userId, alice.id));
    expect(rows).toHaveLength(1);
    const state = (await getWorkoutState(alice.id, w1))!;
    expect(state.exercises.map((e) => e.exercise.name)).toEqual(["Barbell Bench Press", "Barbell Row"]);
    expect(state.exercises[0].sets).toHaveLength(3);
    expect(state.exercises[0].recommendation?.action).toBe("start");
  });

  it("returns the live workout instead of opening a second one", async () => {
    const { startWorkout } = await W();
    expect(await startWorkout(alice.id, { workoutId: uid(), kind: "empty" })).toBe(w1);
  });

  it("autosaves sets idempotently and ignores stale replays", async () => {
    const { applyOps, getWorkoutState } = await W();
    const S = await import("@/server/db/schema");
    const state = (await getWorkoutState(alice.id, w1))!;
    const bench = state.exercises[0];
    const ops = completeOps(w1, bench.id, bench.sets, 100, 8, at(0, "17:10"));
    const r1 = await applyOps(alice.id, ops);
    expect(r1.applied).toHaveLength(3);
    // The same batch again (lost response, retry) changes nothing
    const r2 = await applyOps(alice.id, ops);
    expect(r2.applied).toHaveLength(3);
    const sets = await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.workoutExerciseId, bench.id));
    expect(sets).toHaveLength(3);
    expect(sets.every((s) => s.isCompleted && s.weightKg === 100 && s.reps === 8)).toBe(true);
    expect(sets[0].estOneRmKg).toBeCloseTo(126.67, 1);
    // An older write arriving late must not overwrite the newer one
    const stale = { ...ops[0], opId: uid(), ts: ops[0].ts - 60_000, set: { ...ops[0].set, reps: 3 } };
    await applyOps(alice.id, [stale]);
    const after = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.id, ops[0].set.id)))[0];
    expect(after.reps).toBe(8);
  });

  it("creates new client-side sets (added / split sets) through the same endpoint", async () => {
    const { applyOps, getWorkoutState } = await W();
    const state = (await getWorkoutState(alice.id, w1))!;
    const bench = state.exercises[0];
    const parent = bench.sets[2];
    const drop: SetState = { ...parent, id: uid(), position: parent.position + 0.5, setType: "drop", parentSetId: parent.id, weightKg: 80, reps: 6, isCompleted: true, completedAt: at(0, "17:30"), clientUpdatedAt: at(0, "17:30") };
    const res = await applyOps(alice.id, [{ opId: uid(), ts: at(0, "17:30"), type: "set.upsert", workoutId: w1, workoutExerciseId: bench.id, set: drop }]);
    expect(res.applied).toHaveLength(1);
    const again = (await getWorkoutState(alice.id, w1))!;
    const ids = again.exercises[0].sets.map((s) => s.id);
    expect(ids.indexOf(drop.id)).toBe(ids.indexOf(parent.id) + 1);
  });

  it("finishes: totals, baseline records, activity, and program slot", async () => {
    const { finishWorkout, completedSlots } = await W();
    const S = await import("@/server/db/schema");
    const summary = await finishWorkout(alice.id, w1, { now: at(0, "17:50") });
    expect(summary.sets).toBe(4);
    expect(summary.volumeKg).toBe(3 * 800 + 480);
    expect(summary.durationSec).toBe(50 * 60);
    expect(summary.records).toHaveLength(0); // first exposure is a baseline, not a celebration
    const prs = await env.db.select().from(S.personalRecords).where(eq(S.personalRecords.userId, alice.id));
    expect(prs.length).toBeGreaterThan(0);
    expect((await completedSlots(alice.id, enrollmentId)).has("1:1")).toBe(true);
    const events = await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, alice.id), eq(S.activityEvents.kind, "workout_completed")));
    expect(events).toHaveLength(1);
    // Finishing twice returns the same summary and writes nothing new
    const again = await finishWorkout(alice.id, w1);
    expect(again.sets).toBe(4);
    expect((await env.db.select().from(S.personalRecords).where(eq(S.personalRecords.userId, alice.id))).length).toBe(prs.length);
  });

  it("recommends progression from the last session and detects a real PR", async () => {
    const { startWorkout, getWorkoutState, applyOps, finishWorkout } = await W();
    const w2 = uid();
    await startWorkout(alice.id, { workoutId: w2, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at(7, "17:00") });
    const state = (await getWorkoutState(alice.id, w2))!;
    const bench = state.exercises[0];
    expect(bench.recommendation?.action).toBe("increase");
    expect(bench.recommendation?.weightKg).toBe(102.5); // +2.5 kg after 3 x 8 at target
    expect(bench.previous?.sets[0]).toMatchObject({ weightKg: 100, reps: 8 });
    expect(bench.sets[0].weightKg).toBe(102.5); // pre-filled
    await applyOps(alice.id, completeOps(w2, bench.id, bench.sets, 102.5, 8, at(7, "17:10")));
    const summary = await finishWorkout(alice.id, w2, { now: at(7, "17:45") });
    expect(summary.records.map((r) => r.exerciseName)).toEqual(["Barbell Bench Press"]);
    expect(summary.records[0].kind).toBe("est_1rm");
  });

  it("requires at least one logged set to finish", async () => {
    const { startWorkout, finishWorkout, discardWorkout } = await W();
    const w3 = uid();
    await startWorkout(alice.id, { workoutId: w3, kind: "empty" });
    await expect(finishWorkout(alice.id, w3)).rejects.toMatchObject({ code: "invalid" });
    await discardWorkout(alice.id, w3);
  });
});

describe("substitution", () => {
  it("swaps the exercise for one session without touching the program", async () => {
    const { startWorkout, substituteExercise, discardWorkout } = await W();
    const S = await import("@/server/db/schema");
    const w = uid();
    await startWorkout(alice.id, { workoutId: w, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 2 });
    const { getWorkoutState } = await W();
    // day 2 is squat; add bench to test the curated substitution
    const { addExercise } = await W();
    const weId = uid();
    await addExercise(alice.id, w, { workoutExerciseId: weId, exerciseId: content.ex.bench, sets: 3 });
    const swapped = await substituteExercise(alice.id, w, weId, content.ex.dbBench, "Bench taken");
    expect(swapped.exercise.name).toBe("Dumbbell Bench Press");
    expect(swapped.originalExercise?.name).toBe("Barbell Bench Press");
    const state = (await getWorkoutState(alice.id, w))!;
    expect(state.exercises.find((e) => e.id === weId)?.substitutionReason).toBe("Bench taken");
    const programRows = await env.db.select().from(S.programDayExercises).where(eq(S.programDayExercises.exerciseId, content.ex.dbBench));
    expect(programRows).toHaveLength(0);
    await discardWorkout(alice.id, w);
  });
});

describe("authorization and data ownership", () => {
  it("never exposes or mutates another user's workout", async () => {
    const W_ = await W();
    const S = await import("@/server/db/schema");
    const aliceWorkout = (await env.db.select().from(S.workouts).where(and(eq(S.workouts.userId, alice.id), eq(S.workouts.status, "completed"))))[0];
    expect(await W_.getWorkoutState(bob.id, aliceWorkout.id)).toBeNull();
    await expect(W_.finishWorkout(bob.id, aliceWorkout.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(W_.getCompletionSummary(bob.id, aliceWorkout.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(W_.deleteWorkout(bob.id, aliceWorkout.id)).rejects.toMatchObject({ code: "not_found" });
    const aSet = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.workoutId, aliceWorkout.id)))[0];
    const res = await W_.applyOps(bob.id, [
      { opId: "x1", ts: Date.now(), type: "set.upsert", workoutId: aliceWorkout.id, workoutExerciseId: aSet.workoutExerciseId, set: { ...(aSet as unknown as SetState), reps: 99, isCompleted: true, completedAt: Date.now(), clientUpdatedAt: Date.now() } },
      { opId: "x2", ts: Date.now(), type: "set.delete", workoutId: aliceWorkout.id, setId: aSet.id },
    ]);
    expect(res.applied).toHaveLength(0);
    expect(res.rejected.map((r) => r.reason)).toEqual(["not_found", "not_found"]);
    const unchanged = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.id, aSet.id)))[0];
    expect(unchanged.reps).toBe(aSet.reps);
    expect(unchanged.deletedAt).toBeNull();
  });

  it("rejects a set ID that belongs to someone else even inside your own workout", async () => {
    const W_ = await W();
    const S = await import("@/server/db/schema");
    const aSet = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.userId, alice.id)))[0];
    const bw = uid();
    await W_.startWorkout(bob.id, { workoutId: bw, kind: "empty" });
    const we = uid();
    await W_.addExercise(bob.id, bw, { workoutExerciseId: we, exerciseId: content.ex.squat });
    const res = await W_.applyOps(bob.id, [
      { opId: "y1", ts: Date.now() + 1000, type: "set.upsert", workoutId: bw, workoutExerciseId: we, set: { ...(aSet as unknown as SetState), reps: 1, isCompleted: true, completedAt: Date.now(), clientUpdatedAt: Date.now() } },
    ]);
    expect(res.rejected[0]?.reason).toBe("not_found");
    const unchanged = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.id, aSet.id)))[0];
    expect(unchanged.userId).toBe(alice.id);
    expect(unchanged.reps).toBe(aSet.reps);
  });

  it("keeps history, records and custom exercises private", async () => {
    const { exerciseSessions } = await import("@/server/services/exercise-history");
    const { createCustomExercise, searchExercises, getExercise } = await import("@/server/services/exercises");
    expect((await exerciseSessions(alice.id, content.ex.bench)).length).toBe(2);
    expect(await exerciseSessions(bob.id, content.ex.bench)).toHaveLength(0);
    const mine = await createCustomExercise(alice.id, { name: "Landmine Press", primaryMuscles: ["front_delts"], equipment: "barbell", trackingType: "weight_reps", bodyRegion: "upper" });
    expect((await searchExercises(alice.id, { q: "landmine" })).map((e) => e.name)).toContain("Landmine Press");
    expect(await searchExercises(bob.id, { q: "landmine" })).toHaveLength(0);
    expect(await getExercise(bob.id, mine.id)).toBeNull();
    const { addExercise } = await W();
    const S = await import("@/server/db/schema");
    const bobLive = (await env.db.select().from(S.workouts).where(and(eq(S.workouts.userId, bob.id), eq(S.workouts.status, "in_progress"))))[0];
    await expect(addExercise(bob.id, bobLive.id, { workoutExerciseId: uid(), exerciseId: mine.id })).rejects.toMatchObject({ code: "not_found" });
  });

  it("finds exercises by partial name", async () => {
    const { searchExercises } = await import("@/server/services/exercises");
    const names = (await searchExercises(bob.id, { q: "bench" })).map((e) => e.name);
    expect(names).toEqual(expect.arrayContaining(["Barbell Bench Press", "Dumbbell Bench Press"]));
  });
});

describe("program progression", () => {
  it("tracks completion and resolves the next session", async () => {
    const { getActiveEnrollment } = await import("@/server/services/today");
    const { programProgress, resolveToday } = await import("@/domain/schedule");
    const a = (await getActiveEnrollment(alice.id))!;
    const p = programProgress(a.schedule, 2, addDays(base, 8), a.completed);
    expect(p.completed).toBe(2);
    expect(p.weeks[0]).toMatchObject({ completed: 1, missed: 1 }); // Thu of week 1 was skipped
    const r = resolveToday(a.schedule, 2, addDays(base, 10), a.completed);
    expect(r.kind).toBe("scheduled");
    expect(r.slot).toMatchObject({ weekNumber: 2, dayNumber: 2 });
  });
});

describe("clock skew", () => {
  it("accepts the first edit from a device whose clock runs behind the server", async () => {
    const W_ = await W();
    const S = await import("@/server/db/schema");
    const carol = await makeUser("carol@example.com");
    const w = uid();
    await W_.startWorkout(carol.id, { workoutId: w, kind: "empty" });
    const we = uid();
    await W_.addExercise(carol.id, w, { workoutExerciseId: we, exerciseId: content.ex.squat, sets: 1 });
    const set = (await W_.getWorkoutState(carol.id, w))!.exercises[0].sets[0];
    const behind = Date.now() - 5 * 60_000;
    const res = await W_.applyOps(carol.id, [{ opId: uid(), ts: behind, type: "set.upsert", workoutId: w, workoutExerciseId: we, set: { ...set, weightKg: 140, reps: 5, isCompleted: true, completedAt: behind, clientUpdatedAt: behind } }]);
    expect(res.applied).toHaveLength(1);
    const row = (await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.id, set.id)))[0];
    expect(row).toMatchObject({ weightKg: 140, reps: 5, isCompleted: true });
  });
});

