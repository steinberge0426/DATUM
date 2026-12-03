/**
 * QA round 2: the workout engine's API edges through applyOps, and what happens to records when a
 * finished workout is edited.
 *
 * - S-21: out-of-range or non-numeric set values are refused per op (reason "invalid", with a
 *   message), never clamped into a 1000 kg x 1000 "set".
 * - S-20: editing, deleting or removing sets of a completed workout rebuilds that lift's records
 *   and the workouts' PR counts, like deleting a workout does; it writes no new activity.
 * - Decimal weights, zero, empty, un-completing, notes, add / remove / reorder / skip, custom
 *   exercise, finishing with incomplete sets, finishing empty or twice, discarding and resuming.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, makeProgram, newUser, seedLibrary, sets } from "./qa-seed";
import type { SetState, SyncOp } from "@/lib/workout-types";
import { addDays } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let user: { id: string };
let enrollmentId: string;
const DAY = "2026-09-07"; // Monday
const week = (n: number) => addDays(DAY, 7 * (n - 1));

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  user = await newUser("edges@example.com");
  const { programId } = await makeProgram({
    slug: "edges",
    durationWeeks: 6,
    defaultWeekdays: [1],
    week: () => [{ name: "Upper", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }, { exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) }] }],
  });
  const { enroll } = await import("@/server/services/programs");
  enrollmentId = await enroll(user.id, programId, { startDate: DAY, trainingWeekdays: [1] });
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

const W = () => import("@/server/services/workouts");
const S = () => import("@/server/db/schema");

const upsert = (workoutId: string, weId: string, set: SetState, ts: number, patch: Partial<SetState> = {}): SyncOp => ({
  opId: uid(),
  ts,
  type: "set.upsert",
  workoutId,
  workoutExerciseId: weId,
  set: { ...set, ...patch, clientUpdatedAt: ts, completedAt: (patch.isCompleted ?? set.isCompleted) ? (patch.completedAt ?? ts) : null },
});

beforeEach(async () => {
  const w = await W();
  const live = await w.getActiveWorkoutId(user.id);
  if (live) await w.discardWorkout(user.id, live);
});

async function startSlot(weekNumber: number, now = at(week(weekNumber), "17:00")) {
  const w = await W();
  const live = await w.getActiveWorkoutId(user.id);
  if (live) await w.discardWorkout(user.id, live);
  const workoutId = uid();
  expect(await w.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber, dayNumber: 1 }, { now })).toBe(workoutId);
  const state = (await w.getWorkoutState(user.id, workoutId))!;
  return { workoutId, state };
}

describe("S-21: values outside the schema's range are refused, not clamped", () => {
  it("rejects each bad op with a reason and message, applies the good ones, and stores nothing invented", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(1);
    const bench = state.exercises[0];
    const [s1, s2, s3] = bench.sets;
    const t = at(DAY, "17:05");
    const bad: [string, Partial<SetState>][] = [
      ["weight 1e9", { weightKg: 1e9, reps: 8, isCompleted: true }],
      ["weight -50", { weightKg: -50, reps: 8, isCompleted: true }],
      ["weight NaN", { weightKg: Number.NaN, reps: 8, isCompleted: true }],
      ["weight Infinity", { weightKg: Number.POSITIVE_INFINITY, reps: 8, isCompleted: true }],
      ["reps 5000", { weightKg: 100, reps: 5000, isCompleted: true }],
      ["reps -1", { weightKg: 100, reps: -1, isCompleted: true }],
      ["rir 99", { weightKg: 100, reps: 8, rir: 99, isCompleted: true }],
      ["rir -1", { weightKg: 100, reps: 8, rir: -1, isCompleted: true }],
      ["rpe 0", { weightKg: 100, reps: 8, rir: null, rpe: 0, isCompleted: true }],
      ["rpe 11", { weightKg: 100, reps: 8, rir: null, rpe: 11, isCompleted: true }],
      ["duration -5", { durationSec: -5, isCompleted: true }],
      ["duration 2 days", { durationSec: 2 * 86_400, isCompleted: true }],
      ["distance -1", { distanceM: -1, isCompleted: true }],
      ["calories 1e6", { calories: 1_000_000, isCompleted: true }],
      ["position 9999", { position: 9999, weightKg: 100, reps: 8, isCompleted: true }],
      ["target weight -1", { targetWeightKg: -1, weightKg: 100, reps: 8, isCompleted: true }],
      ["target reps 5000", { targetRepsMax: 5000, weightKg: 100, reps: 8, isCompleted: true }],
    ];
    const ops = bad.map(([, patch], i) => upsert(workoutId, bench.id, s2, t + i, patch));
    const res = await w.applyOps(user.id, ops);
    expect(res.applied).toEqual([]);
    expect(res.rejected.map((r) => r.reason)).toEqual(bad.map(() => "invalid"));
    for (const [i, r] of res.rejected.entries()) expect(r.message, bad[i][0]).toMatch(/weight|reps|effort|seconds|metres|calories|position|target/i);
    // The pre-filled set is untouched: nothing was written.
    const row = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, s2.id)))[0];
    expect(row).toMatchObject({ isCompleted: false, weightKg: s2.weightKg, reps: s2.reps, clientUpdatedAt: null });

    // Good values at the edges still land: decimals, zero weight, zero reps, the upper bounds.
    const good = await w.applyOps(user.id, [
      upsert(workoutId, bench.id, s1, t + 100, { weightKg: 62.5, reps: 7.6, rir: 1.5, isCompleted: true }),
      upsert(workoutId, bench.id, s2, t + 101, { weightKg: 0, reps: 0, rir: 0, isCompleted: true, note: "x".repeat(600) }),
      upsert(workoutId, bench.id, s3, t + 102, { weightKg: 1000, reps: 1000, rir: 10, isCompleted: true }),
    ]);
    expect(good.rejected).toEqual([]);
    const rows = Object.fromEntries((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.workoutExerciseId, bench.id))).map((r) => [r.id, r]));
    expect(rows[s1.id]).toMatchObject({ weightKg: 62.5, reps: 8, rir: 1.5, volumeKg: 500 });
    expect(rows[s2.id]).toMatchObject({ weightKg: 0, reps: 0, volumeKg: 0, estOneRmKg: null });
    expect(rows[s2.id].note).toHaveLength(500);
    expect(rows[s3.id]).toMatchObject({ weightKg: 1000, reps: 1000, rir: 10 });
    // A mixed batch: the invalid op is refused, the valid ones in the same batch still apply.
    const mixed = await w.applyOps(user.id, [
      upsert(workoutId, bench.id, s1, t + 200, { weightKg: 65, reps: 8, isCompleted: true }),
      upsert(workoutId, bench.id, s2, t + 201, { weightKg: 1e9, reps: 8, isCompleted: true }),
      { opId: uid(), ts: t + 202, type: "exercise.update", workoutId, workoutExerciseId: bench.id, patch: { restSec: 99_999 } },
      { opId: uid(), ts: t + 203, type: "exercise.update", workoutId, workoutExerciseId: bench.id, patch: { position: -4 } },
      { opId: uid(), ts: t + 204, type: "exercise.update", workoutId, workoutExerciseId: bench.id, patch: { notes: "felt heavy", restSec: 150 } },
    ]);
    expect(mixed.applied).toHaveLength(2);
    expect(mixed.rejected.map((r) => r.reason)).toEqual(["invalid", "invalid", "invalid"]);
    expect((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, s1.id)))[0].weightKg).toBe(65);
    const we = (await env.db.select().from(s.workoutExercises).where(eq(s.workoutExercises.id, bench.id)))[0];
    expect(we).toMatchObject({ notes: "felt heavy", restSec: 150 });
    await w.discardWorkout(user.id, workoutId);
  });
});

describe("S-20: edits to a finished workout rebuild its records", () => {
  let first: string;
  let second: string;
  const benchId = () => exId.get("barbell-bench-press")!;

  beforeAll(async () => {
    const w = await W();
    const a = await startSlot(2);
    await w.applyOps(user.id, acceptAll(a.workoutId, a.state.exercises, at(week(2), "17:00"), () => ({ startKg: 100 })));
    await w.finishWorkout(user.id, a.workoutId, { now: at(week(2), "17:45") });
    first = a.workoutId;
    const b = await startSlot(3);
    await w.applyOps(user.id, acceptAll(b.workoutId, b.state.exercises, at(week(3), "17:00"), (slug) => ({ weightKg: slug === "barbell-bench-press" ? 105 : 80 })));
    await w.finishWorkout(user.id, b.workoutId, { now: at(week(3), "17:45") });
    second = b.workoutId;
  });

  async function bests() {
    const A = await import("@/server/services/analytics");
    const ov = await A.recordsOverview(user.id, { exerciseId: benchId() });
    const rec = ov.perExercise.find((p) => p.exercise.id === benchId());
    return { maxWeight: rec?.maxWeight ?? null, est1rm: rec?.est1rm ?? null, timeline: ov.timeline.map((t) => [t.workoutId, t.kind, t.value]) };
  }
  async function prCounts() {
    const s = await S();
    const rows = await env.db.select({ id: s.workouts.id, prCount: s.workouts.prCount }).from(s.workouts).where(and(eq(s.workouts.userId, user.id), eq(s.workouts.status, "completed")));
    return Object.fromEntries(rows.map((r) => [r.id, r.prCount]));
  }

  it("lowering the PR set moves the record back to the earlier session; raising an old set makes it the record", async () => {
    const w = await W();
    const s = await S();
    expect((await bests()).maxWeight).toMatchObject({ value: 105, workoutId: second });
    expect((await prCounts())[second]).toBe(1);
    const events = async () => (await env.db.select().from(s.activityEvents).where(eq(s.activityEvents.userId, user.id))).length;
    const before = await events();

    // The 105 x 8 sets were mis-typed: they were 95.
    const benchSets = await env.db.select().from(s.workoutSets).where(and(eq(s.workoutSets.workoutId, second), eq(s.workoutSets.exerciseId, benchId()), isNull(s.workoutSets.deletedAt)));
    const toState = (r: (typeof benchSets)[number]): SetState => ({ ...(r as unknown as SetState), completedAt: r.completedAt!.getTime(), clientUpdatedAt: r.clientUpdatedAt!.getTime() });
    const res = await w.applyOps(
      user.id,
      benchSets.map((r, i) => upsert(second, r.workoutExerciseId, toState(r), at(week(3), "18:00") + i, { weightKg: 95, reps: 8, isCompleted: true })),
    );
    expect(res.rejected).toEqual([]);
    let b = await bests();
    expect(b.maxWeight).toMatchObject({ value: 100, workoutId: first });
    expect(b.est1rm).toMatchObject({ workoutId: first });
    expect(b.timeline.filter((t) => t[0] === second)).toEqual([]);
    expect((await prCounts())[second]).toBe(0);
    const H = await import("@/server/services/history");
    expect((await H.workoutDetail(user.id, second))!.workout).toMatchObject({ prCount: 0, volumeKg: 3 * 95 * 8 + 3 * 80 * 8 });
    expect((await H.workoutDetail(user.id, second))!.records).toEqual([]);
    // No new activity or notification rows for an edit.
    expect(await events()).toBe(before);

    // Raise a set of the first workout to 110: it becomes the heaviest and the e1RM record.
    const firstSets = await env.db.select().from(s.workoutSets).where(and(eq(s.workoutSets.workoutId, first), eq(s.workoutSets.exerciseId, benchId()), isNull(s.workoutSets.deletedAt)));
    await w.applyOps(user.id, [upsert(first, firstSets[0].workoutExerciseId, toState(firstSets[0]), at(week(3), "18:10"), { weightKg: 110, reps: 8, isCompleted: true })]);
    b = await bests();
    expect(b.maxWeight).toMatchObject({ value: 110, workoutId: first });
    // The first session is the baseline (no previous value), so it still has no celebrated PR.
    expect((await prCounts())[first]).toBe(0);
    expect(await integrityViolations()).toEqual([]);
  });

  it("deleting the record-holding set and removing a whole exercise leave no record pointing at deleted data", async () => {
    const w = await W();
    const s = await S();
    const firstSets = await env.db.select().from(s.workoutSets).where(and(eq(s.workoutSets.workoutId, first), eq(s.workoutSets.exerciseId, benchId()), isNull(s.workoutSets.deletedAt)));
    const holder = firstSets.find((r) => r.weightKg === 110)!;
    await w.applyOps(user.id, [{ opId: uid(), ts: at(week(3), "18:20"), type: "set.delete", workoutId: first, setId: holder.id }]);
    expect((await bests()).maxWeight).toMatchObject({ value: 100, workoutId: first });
    expect(await integrityViolations()).toEqual([]);
    // Remove the bench from the second workout entirely: its sets stop counting and the records follow.
    const we = (await env.db.select().from(s.workoutExercises).where(and(eq(s.workoutExercises.workoutId, second), eq(s.workoutExercises.exerciseId, benchId()))))[0];
    await w.applyOps(user.id, [{ opId: uid(), ts: at(week(3), "18:30"), type: "exercise.delete", workoutId: second, workoutExerciseId: we.id }]);
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(user.id, second))!;
    expect(detail.exercises.map((e) => e.exercise.slug)).toEqual(["barbell-row"]);
    expect(detail.workout.volumeKg).toBe(3 * 80 * 8);
    const E = await import("@/server/services/exercise-history");
    expect((await E.exerciseSessions(user.id, benchId())).map((x) => x.workoutId)).toEqual([first]);
    expect(await integrityViolations()).toEqual([]);
  });
});

describe("workout lifecycle edges", () => {
  it("resumes after a 'refresh' with every set intact, finishes with incomplete sets, refuses an empty finish, and is idempotent", async () => {
    const w = await W();
    const { workoutId, state } = await startSlot(4);
    const bench = state.exercises[0];
    const t = at(week(4), "17:05");
    await w.applyOps(user.id, [
      upsert(workoutId, bench.id, bench.sets[0], t, { weightKg: 100, reps: 8, rir: 2, isCompleted: true, note: "paused reps" }),
      upsert(workoutId, bench.id, bench.sets[1], t + 1, { weightKg: 100, reps: 8, rir: 1, isCompleted: true }),
      { opId: uid(), ts: t + 2, type: "workout.update", workoutId, patch: { notes: "late night" } },
    ]);
    // "Refresh": the active workout is found again and the state is what was saved.
    expect(await w.getActiveWorkoutId(user.id)).toBe(workoutId);
    const resumed = (await w.getWorkoutState(user.id, workoutId))!;
    expect(resumed.notes).toBe("late night");
    expect(resumed.exercises[0].sets.map((x) => [x.isCompleted, x.weightKg, x.reps, x.note])).toEqual([[true, 100, 8, "paused reps"], [true, 100, 8, null], [false, bench.sets[2].weightKg, bench.sets[2].reps, null]]);
    expect(resumed.exercises[0].status).toBe("active");
    // Starting "another" workout while this one is live hands back the live one.
    expect(await w.startWorkout(user.id, { workoutId: uid(), kind: "program", enrollmentId, weekNumber: 5, dayNumber: 1 })).toBe(workoutId);
    // Finish with the third bench set and the whole row untouched.
    const summary = await w.finishWorkout(user.id, workoutId, { now: at(week(4), "17:40") });
    expect(summary.sets).toBe(2);
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(user.id, workoutId))!;
    expect(detail.exercises.map((e) => [e.status, e.skippedSets])).toEqual([["done", 1], ["skipped", 3]]);
    expect(detail.workout.notes).toBe("late night");
    // Finishing again changes nothing; discarding a finished workout is refused.
    const again = await w.finishWorkout(user.id, workoutId, { now: at(week(4), "18:00") });
    expect(again.completedAt).toBe(summary.completedAt);
    await expect(w.discardWorkout(user.id, workoutId)).rejects.toMatchObject({ code: "invalid" });
    // An empty workout cannot be finished, but can be discarded and then is gone.
    const empty = uid();
    await w.startWorkout(user.id, { workoutId: empty, kind: "empty", name: "  " }, { now: at(week(4), "19:00") });
    expect((await w.getWorkoutState(user.id, empty))!.name).toBe("Open session");
    await expect(w.finishWorkout(user.id, empty)).rejects.toMatchObject({ code: "invalid" });
    await w.discardWorkout(user.id, empty);
    expect(await w.getWorkoutState(user.id, empty)).toBeNull();
  });

  it("an ad-hoc carry added to a workout gets a distance target, and a substituted lift keeps the program untouched", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(5);
    const weYoke = uid();
    const yoke = await w.addExercise(user.id, workoutId, { workoutExerciseId: weYoke, exerciseId: exId.get("yoke-walk")!, sets: 2 });
    expect(yoke.exercise.trackingType).toBe("distance");
    expect(yoke.sets.map((x) => [x.targetRepsMin, x.targetRepsMax, x.distanceM])).toEqual([[null, null, 20], [null, null, 20]]);
    expect(yoke.recommendation).toBeNull();
    const sub = await w.substituteExercise(user.id, workoutId, state.exercises[0].id, exId.get("dumbbell-bench-press")!, "bench taken");
    expect(sub.exercise.slug).toBe("dumbbell-bench-press");
    expect(sub.originalExercise?.name).toBe("Barbell Bench Press");
    const pde = (await env.db.select().from(s.programDayExercises).where(eq(s.programDayExercises.id, state.exercises[0].id.length ? (await env.db.select().from(s.workoutExercises).where(eq(s.workoutExercises.id, state.exercises[0].id)))[0].programDayExerciseId! : "")))[0];
    expect(pde.exerciseId).toBe(exId.get("barbell-bench-press"));
    await w.discardWorkout(user.id, workoutId);
  });

  it("a loaded carry keeps its load, and the summary does not read it as a weight × reps top set (S-37)", async () => {
    const w = await W();
    const workoutId = uid();
    await w.startWorkout(user.id, { workoutId, kind: "empty", name: "Events" }, { now: at(week(6), "10:00") });
    const weYoke = uid();
    const yoke = await w.addExercise(user.id, workoutId, { workoutExerciseId: weYoke, exerciseId: exId.get("yoke-walk")!, sets: 2 });
    const t = at(week(6), "10:05");
    await w.applyOps(user.id, [
      upsert(workoutId, weYoke, yoke.sets[0], t, { distanceM: 20, weightKg: 100, isCompleted: true }),
      upsert(workoutId, weYoke, yoke.sets[1], t + 1, { distanceM: 15, isCompleted: true }),
    ]);
    const saved = (await w.getWorkoutState(user.id, workoutId))!.exercises.find((e) => e.id === weYoke)!;
    expect(saved.sets.map((x) => [x.distanceM, x.weightKg, x.reps])).toEqual([[20, 100, null], [15, null, null]]);
    const summary = await w.finishWorkout(user.id, workoutId, { now: at(week(6), "10:30") });
    // Before the fix: topWeightKg 100 with topReps null, printed "100 kg × null".
    expect(summary.lifts.find((l) => l.slug === "yoke-walk")).toMatchObject({ topWeightKg: null, topReps: null, delta: { kind: "first" } });
    expect(summary.volumeKg).toBe(0);
    expect(summary.records.filter((r) => r.exerciseName === "Yoke Walk")).toEqual([]);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
