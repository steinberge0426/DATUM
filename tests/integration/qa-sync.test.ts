/**
 * QA: interruption, idempotency and set edge cases through the sync endpoint
 * (applyOps), plus start/finish/discard lifecycle guarantees.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, makeProgram, seedLibrary, sets } from "./qa-seed";
import type { SetState, SyncOp } from "@/lib/workout-types";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let user: { id: string };
let enrollmentId: string;
const DAY = "2026-09-07";

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  const { registerUser } = await import("@/server/services/auth-service");
  user = await registerUser({ email: "sync@example.com", password: "correct horse battery", name: "Sync", timezone: "UTC" });
  const { programId } = await makeProgram({
    slug: "sync",
    durationWeeks: 4,
    defaultWeekdays: [1],
    week: () => [{ name: "Upper", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }, { exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) }, { exerciseId: exId.get("push-up")!, sets: sets(2, [10, 15], 2) }] }],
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

/** Each test starts from "no live workout", even after an earlier failure. */
beforeEach(async () => {
  const w = await W();
  const live = await w.getActiveWorkoutId(user.id);
  if (live) await w.discardWorkout(user.id, live);
});

async function startSlot(week: number, now = at(DAY, "17:00")) {
  const w = await W();
  const workoutId = uid();
  expect(await w.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: week, dayNumber: 1 }, { now })).toBe(workoutId);
  const state = (await w.getWorkoutState(user.id, workoutId))!;
  return { workoutId, state };
}

describe("start / resume / one live workout", () => {
  it("is idempotent on the workout id, returns the live workout for any other start, and survives a double tap", async () => {
    const w = await W();
    const s = await S();
    const { workoutId } = await startSlot(1);
    expect(await w.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: 1, dayNumber: 1 })).toBe(workoutId);
    expect(await w.startWorkout(user.id, { workoutId: uid(), kind: "empty" })).toBe(workoutId);
    expect(await w.getActiveWorkoutId(user.id)).toBe(workoutId);
    await w.discardWorkout(user.id, workoutId);
    expect(await w.getActiveWorkoutId(user.id)).toBeNull();
    expect(await w.getWorkoutState(user.id, workoutId)).toBeNull();
    // Back-to-back (not simultaneous) starts: the second returns the first. Simultaneous
    // ones are covered in qa-concurrency.test.ts.
    const a = await w.startWorkout(user.id, { workoutId: uid(), kind: "empty", name: "A" }, { now: at(DAY, "17:00") });
    const b = await w.startWorkout(user.id, { workoutId: uid(), kind: "empty", name: "B" }, { now: at(DAY, "17:00") });
    expect(b).toBe(a);
    const live = await env.db.select().from(s.workouts).where(and(eq(s.workouts.userId, user.id), eq(s.workouts.status, "in_progress"), isNull(s.workouts.deletedAt)));
    expect(live).toHaveLength(1);
    await w.discardWorkout(user.id, a);
  });

  it("refuses to finish an empty workout, and a discarded one is gone for every service", async () => {
    const w = await W();
    const id = uid();
    await w.startWorkout(user.id, { workoutId: id, kind: "empty" }, { now: at(DAY, "17:00") });
    await expect(w.finishWorkout(user.id, id)).rejects.toMatchObject({ code: "invalid" });
    await w.discardWorkout(user.id, id);
    await expect(w.finishWorkout(user.id, id)).rejects.toMatchObject({ code: "not_found" });
    await expect(w.discardWorkout(user.id, id)).rejects.toMatchObject({ code: "not_found" });
    const res = await w.applyOps(user.id, [{ opId: uid(), ts: Date.now(), type: "workout.update", workoutId: id, patch: { notes: "x" } }]);
    expect(res.rejected[0].reason).toBe("not_found");
    const H = await import("@/server/services/history");
    expect(await H.workoutDetail(user.id, id)).toBeNull();
    expect((await H.listWorkouts(user.id, { timezone: "UTC", limit: 10 })).items.map((i) => i.id)).not.toContain(id);
  });
});

describe("applyOps replay and ordering", () => {
  it("same opId twice, out-of-order timestamps and stale deletes converge on the newest write", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(1);
    const bench = state.exercises[0];
    const set = bench.sets[0];
    const t0 = at(DAY, "17:05");
    const op = upsert(workoutId, bench.id, set, t0, { weightKg: 100, reps: 8, rir: 2, isCompleted: true });
    expect((await w.applyOps(user.id, [op])).applied).toEqual([op.opId]);
    expect((await w.applyOps(user.id, [op])).applied).toEqual([op.opId]);
    expect((await w.applyOps(user.id, [op, op])).applied).toEqual([op.opId, op.opId]);
    let rows = await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, set.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ weightKg: 100, reps: 8, isCompleted: true });

    // Newer edit arrives first, older one later: the older one is acknowledged but ignored.
    const newer = upsert(workoutId, bench.id, set, t0 + 60_000, { weightKg: 102.5, reps: 8, isCompleted: true });
    const older = upsert(workoutId, bench.id, set, t0 + 30_000, { weightKg: 90, reps: 8, isCompleted: true });
    const res = await w.applyOps(user.id, [newer, older]);
    expect(res.applied).toEqual([newer.opId, older.opId]);
    rows = await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, set.id));
    expect(rows[0].weightKg).toBe(102.5);
    expect(rows[0].clientUpdatedAt!.getTime()).toBe(t0 + 60_000);

    // A delete that predates the last edit is stale too: it must not remove a newer set.
    const staleDelete: SyncOp = { opId: uid(), ts: t0 + 45_000, type: "set.delete", workoutId, setId: set.id };
    await w.applyOps(user.id, [staleDelete]);
    rows = await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, set.id));
    expect(rows[0].deletedAt).toBeNull();
    // A later delete wins; a still-later upsert restores it.
    await w.applyOps(user.id, [{ opId: uid(), ts: t0 + 90_000, type: "set.delete", workoutId, setId: set.id }]);
    expect((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, set.id)))[0].deletedAt).not.toBeNull();
    await w.applyOps(user.id, [upsert(workoutId, bench.id, set, t0 + 120_000, { weightKg: 105, reps: 8, isCompleted: true })]);
    const restored = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, set.id)))[0];
    expect(restored.deletedAt).toBeNull();
    expect(restored.weightKg).toBe(105);

    // A stale exercise note must not overwrite a newer one.
    await w.applyOps(user.id, [{ opId: uid(), ts: t0 + 200_000, type: "exercise.update", workoutId, workoutExerciseId: bench.id, patch: { notes: "new" } }]);
    await w.applyOps(user.id, [{ opId: uid(), ts: t0 + 100_000, type: "exercise.update", workoutId, workoutExerciseId: bench.id, patch: { notes: "old" } }]);
    expect((await env.db.select().from(s.workoutExercises).where(eq(s.workoutExercises.id, bench.id)))[0].notes).toBe("new");

    // A set id that belongs to one of my other workouts cannot be pulled into this one.
    await w.discardWorkout(user.id, workoutId);
  });

  it("rejects a set id from another of the user's own workouts and an unknown exercise", async () => {
    const w = await W();
    const s = await S();
    const first = await startSlot(1);
    const foreignSet = first.state.exercises[0].sets[0];
    await w.applyOps(user.id, [upsert(first.workoutId, first.state.exercises[0].id, foreignSet, at(DAY, "17:05"), { weightKg: 100, reps: 8, isCompleted: true })]);
    await w.finishWorkout(user.id, first.workoutId, { now: at(DAY, "17:40") });
    const second = await startSlot(2, at("2026-09-14", "17:00"));
    const res = await w.applyOps(user.id, [
      upsert(second.workoutId, second.state.exercises[0].id, foreignSet, at("2026-09-14", "17:05"), { weightKg: 1, reps: 1, isCompleted: true }),
      upsert(second.workoutId, uid(), second.state.exercises[0].sets[0], at("2026-09-14", "17:05"), { weightKg: 1, reps: 1, isCompleted: true }),
    ]);
    expect(res.rejected.map((r) => r.reason)).toEqual(["not_found", "exercise_not_found"]);
    const untouched = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, foreignSet.id)))[0];
    expect(untouched).toMatchObject({ workoutId: first.workoutId, weightKg: 100, reps: 8 });
    await w.discardWorkout(user.id, second.workoutId);
    const H = await import("@/server/services/history");
    // History still has the first workout; a re-finish is a no-op.
    expect((await H.workoutDetail(user.id, first.workoutId))!.workout.sets).toBe(1);
    await env.db.delete(s.workouts).where(eq(s.workouts.id, first.workoutId));
    await env.db.delete(s.personalRecords).where(eq(s.personalRecords.userId, user.id));
    await env.db.delete(s.activityEvents).where(eq(s.activityEvents.userId, user.id));
  });
});

describe("set edge cases", () => {
  it("decimal and extreme values, notes, reps 0, un-completing", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(1);
    const bench = state.exercises[0];
    const [s1, s2, s3] = bench.sets;
    const t = at(DAY, "17:05");
    const res = await w.applyOps(user.id, [
      upsert(workoutId, bench.id, s1, t, { weightKg: 62.5, reps: 7.6 as number, rir: 1.5, isCompleted: true, note: "x".repeat(600) }),
      upsert(workoutId, bench.id, s2, t + 1, { weightKg: 1e9, reps: 5000, rir: 99, isCompleted: true }),
      upsert(workoutId, bench.id, s3, t + 2, { weightKg: -50, reps: 0, isCompleted: true }),
    ]);
    // Out-of-range values are refused per op, never clamped into a 1000 kg x 1000 set (QA S-21).
    expect(res.applied).toHaveLength(1);
    expect(res.rejected.map((r) => r.reason)).toEqual(["invalid", "invalid"]);
    const rows = Object.fromEntries((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.workoutExerciseId, bench.id))).map((r) => [r.id, r]));
    // Decimal reps are rounded; volume and e1RM must use the stored (rounded) reps.
    expect(rows[s1.id]).toMatchObject({ weightKg: 62.5, reps: 8, rir: 1.5 });
    expect(rows[s1.id].volumeKg).toBe(62.5 * 8);
    expect(rows[s1.id].estOneRmKg).toBeCloseTo(62.5 * (1 + 8 / 30), 6);
    expect(rows[s1.id].note).toHaveLength(500);
    expect(rows[s2.id]).toMatchObject({ isCompleted: false, weightKg: s2.weightKg, reps: s2.reps });
    expect(rows[s3.id]).toMatchObject({ isCompleted: false });
    // Zero is a value (a failed rep, an unloaded bar); a completed set can then be un-completed and stops counting everywhere.
    await w.applyOps(user.id, [upsert(workoutId, bench.id, s3, t + 3, { weightKg: 0, reps: 0, isCompleted: true })]);
    expect((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, s3.id)))[0]).toMatchObject({ weightKg: 0, reps: 0, volumeKg: 0, estOneRmKg: null, isCompleted: true });
    await w.applyOps(user.id, [upsert(workoutId, bench.id, s2, t + 9, { weightKg: 100, reps: 8, isCompleted: true })]);
    await w.applyOps(user.id, [upsert(workoutId, bench.id, s2, t + 10, { weightKg: 100, reps: 8, isCompleted: false })]);
    const un = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, s2.id)))[0];
    expect(un).toMatchObject({ isCompleted: false, completedAt: null, estOneRmKg: null, volumeKg: 0 });
    const summary = await w.finishWorkout(user.id, workoutId, { now: at(DAY, "17:40") });
    expect(summary.sets).toBe(2); // s1 and the reps-0 set; s2 is not completed
    expect(summary.volumeKg).toBe(500);
    expect(summary.reps).toBe(8);
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(user.id, workoutId))!;
    expect(detail.exercises[0].skippedSets).toBe(1);
    expect(detail.exercises.map((e) => e.status)).toEqual(["done", "skipped", "skipped"]);
    await env.db.delete(s.workouts).where(eq(s.workouts.id, workoutId));
    await env.db.delete(s.personalRecords).where(eq(s.personalRecords.userId, user.id));
  });

  it("adds, removes and reorders: child sets follow their parent, removed exercises leave the totals", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(1);
    const [bench, row, pushup] = state.exercises;
    // A monotonic device clock: every op is later than the one before.
    let clock = at(DAY, "17:05");
    const tick = (ms = 1000) => (clock += ms);
    // Log bench fully (two minutes per set); add a drop set and a myo set under the last bench set.
    const ops = acceptAll(workoutId, [bench], clock, () => ({ startKg: 100 }));
    clock = Math.max(...ops.map((o) => o.ts));
    const parent = bench.sets[2];
    const mk = (patch: Partial<SetState>): SetState => ({ ...parent, id: uid(), isCompleted: true, completedAt: tick(), clientUpdatedAt: clock, ...patch });
    const drop = mk({ position: parent.position + 0.5, setType: "drop", parentSetId: parent.id, weightKg: 80, reps: 6 });
    const myo = mk({ position: parent.position + 0.6, setType: "myo", parentSetId: parent.id, weightKg: 100, reps: 4 });
    const added = mk({ position: 4, setType: "working", parentSetId: null, weightKg: 100, reps: 8 });
    const res = await w.applyOps(user.id, [
      ...ops,
      { opId: uid(), ts: drop.clientUpdatedAt, type: "set.upsert", workoutId, workoutExerciseId: bench.id, set: drop },
      { opId: uid(), ts: myo.clientUpdatedAt, type: "set.upsert", workoutId, workoutExerciseId: bench.id, set: myo },
      { opId: uid(), ts: added.clientUpdatedAt, type: "set.upsert", workoutId, workoutExerciseId: bench.id, set: added },
    ]);
    expect(res.rejected).toEqual([]);
    let st = (await w.getWorkoutState(user.id, workoutId))!;
    expect(st.exercises[0].sets.map((x) => x.setType)).toEqual(["working", "working", "working", "drop", "myo", "working"]);
    // Remove the added set.
    await w.applyOps(user.id, [{ opId: uid(), ts: tick(), type: "set.delete", workoutId, setId: added.id }]);
    st = (await w.getWorkoutState(user.id, workoutId))!;
    expect(st.exercises[0].sets).toHaveLength(5);
    // Deleting the parent takes its drop/myo children with it.
    await w.applyOps(user.id, [{ opId: uid(), ts: tick(), type: "set.delete", workoutId, setId: parent.id }]);
    st = (await w.getWorkoutState(user.id, workoutId))!;
    expect(st.exercises[0].sets.map((x) => x.id)).toEqual([bench.sets[0].id, bench.sets[1].id]);

    // Log the row, then remove the whole exercise: its sets must not count anywhere.
    const rowOps = acceptAll(workoutId, [row], tick(), () => ({ startKg: 80 }));
    clock = Math.max(...rowOps.map((o) => o.ts));
    await w.applyOps(user.id, rowOps);
    await w.applyOps(user.id, [{ opId: uid(), ts: tick(), type: "exercise.delete", workoutId, workoutExerciseId: row.id }]);
    // Skip the push-ups and reorder what is left.
    await w.applyOps(user.id, [
      { opId: uid(), ts: tick(), type: "exercise.update", workoutId, workoutExerciseId: pushup.id, patch: { status: "skipped" } },
      { opId: uid(), ts: tick(), type: "exercise.update", workoutId, workoutExerciseId: pushup.id, patch: { position: 0 } },
    ]);
    st = (await w.getWorkoutState(user.id, workoutId))!;
    expect(st.exercises.map((e) => e.id)).toEqual([pushup.id, bench.id]);
    expect(st.exercises[0].status).toBe("skipped");

    // Add an exercise and a custom exercise mid-workout.
    const { createCustomExercise } = await import("@/server/services/exercises");
    const custom = await createCustomExercise(user.id, { name: "Band Pull-Apart", primaryMuscles: ["rear_delts"], equipment: "bands", trackingType: "reps", bodyRegion: "upper" });
    const weCurl = uid();
    const curl = await w.addExercise(user.id, workoutId, { workoutExerciseId: weCurl, exerciseId: exId.get("hammer-curl")!, sets: 2 });
    expect(curl.sets.map((x) => [x.targetRepsMin, x.targetRepsMax, x.isCompleted])).toEqual([[8, 12, false], [8, 12, false]]);
    expect((await w.addExercise(user.id, workoutId, { workoutExerciseId: weCurl, exerciseId: exId.get("hammer-curl")!, sets: 2 })).id).toBe(weCurl); // idempotent
    const weBand = uid();
    const band = await w.addExercise(user.id, workoutId, { workoutExerciseId: weBand, exerciseId: custom.id, sets: 1 });
    expect(band.exercise.name).toBe("Band Pull-Apart");
    const curlOps = acceptAll(workoutId, [curl], tick(), () => ({ startKg: 12 }));
    clock = Math.max(...curlOps.map((o) => o.ts));
    await w.applyOps(user.id, [...curlOps, upsert(workoutId, weBand, band.sets[0], tick(), { weightKg: null, reps: 20, isCompleted: true })]);

    const summary = await w.finishWorkout(user.id, workoutId, { now: at(DAY, "17:50") });
    // bench 2 x 100 x 8, curls 2 x 12 x 12, band 20 reps, nothing from the removed row.
    expect(summary.sets).toBe(2 + 2 + 1);
    expect(summary.volumeKg).toBe(1600 + 288);
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(user.id, workoutId))!;
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(["Push-Up", "Barbell Bench Press", "Hammer Curl", "Band Pull-Apart"]);
    expect(detail.exercises.reduce((a, e) => a + e.volumeKg, 0)).toBe(summary.volumeKg);
    expect(detail.workout.sets).toBe(summary.sets);
    const rowPrs = await env.db.select().from(s.personalRecords).where(and(eq(s.personalRecords.workoutId, workoutId), eq(s.personalRecords.exerciseId, exId.get("barbell-row")!)));
    expect(rowPrs).toHaveLength(0);
    const E = await import("@/server/services/exercise-history");
    expect(await E.exerciseSessions(user.id, exId.get("barbell-row")!)).toHaveLength(0);
    // Row sets are soft-deleted with their exercise, not orphaned behind it.
    const rowSets = await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.workoutExerciseId, row.id));
    expect(rowSets.every((x) => x.deletedAt != null)).toBe(true);
    // A late set op for the removed exercise (older or newer than the removal) cannot revive it.
    const late = await w.applyOps(user.id, [
      upsert(workoutId, row.id, row.sets[0], at(DAY, "17:06"), { weightKg: 80, reps: 8, isCompleted: true }),
      upsert(workoutId, row.id, row.sets[1], tick(), { weightKg: 80, reps: 8, isCompleted: true }),
    ]);
    expect(late.rejected.map((r) => r.reason)).toEqual(["exercise_not_found", "exercise_not_found"]);
    const stillGone = await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.workoutExerciseId, row.id));
    expect(stillGone.every((x) => x.deletedAt != null)).toBe(true);
    expect((await H.workoutDetail(user.id, workoutId))!.workout.volumeKg).toBe(summary.volumeKg);
  });

  it("edits to a finished workout keep its totals honest", async () => {
    const w = await W();
    const s = await S();
    const H = await import("@/server/services/history");
    const done = (await env.db.select().from(s.workouts).where(and(eq(s.workouts.userId, user.id), eq(s.workouts.status, "completed"))))[0];
    const benchSets = await env.db.select().from(s.workoutSets).where(and(eq(s.workoutSets.workoutId, done.id), eq(s.workoutSets.exerciseId, exId.get("barbell-bench-press")!), isNull(s.workoutSets.deletedAt)));
    const target = benchSets[0];
    const stateSet: SetState = { ...(target as unknown as SetState), completedAt: target.completedAt!.getTime(), clientUpdatedAt: target.clientUpdatedAt!.getTime() };
    const res = await w.applyOps(user.id, [upsert(done.id, target.workoutExerciseId, stateSet, Date.now(), { weightKg: 110, reps: 8, isCompleted: true })]);
    expect(res.applied).toHaveLength(1);
    const after = (await H.workoutDetail(user.id, done.id))!;
    expect(after.workout.volumeKg).toBe(done.totalVolumeKg! + 80);
    expect(after.workout.sets).toBe(done.totalSets!);
  });
});

describe("finish", () => {
  it("is idempotent: a second and third finish return the stored summary and write nothing new", async () => {
    const w = await W();
    const s = await S();
    const { workoutId, state } = await startSlot(3, at("2026-09-21", "17:00"));
    await w.applyOps(user.id, acceptAll(workoutId, state.exercises, at("2026-09-21", "17:00"), () => ({ startKg: 120 })));
    const a = await w.finishWorkout(user.id, workoutId, { now: at("2026-09-21", "17:45") });
    const b = await w.finishWorkout(user.id, workoutId, { now: at("2026-09-21", "17:46") });
    const c = await w.finishWorkout(user.id, workoutId, { now: at("2026-09-21", "18:00") });
    expect(b.completedAt).toBe(a.completedAt);
    expect(c.completedAt).toBe(a.completedAt);
    expect(c.sets).toBe(a.sets);
    expect(c.durationSec).toBe(45 * 60);
    const events = await env.db.select().from(s.activityEvents).where(and(eq(s.activityEvents.userId, user.id), eq(s.activityEvents.refId, workoutId), eq(s.activityEvents.kind, "workout_completed")));
    expect(events).toHaveLength(1);
    const prs = await env.db.select().from(s.personalRecords).where(eq(s.personalRecords.workoutId, workoutId));
    const keys = prs.map((p) => `${p.exerciseId}:${p.kind}`);
    expect(new Set(keys).size).toBe(keys.length);
    const shares = await env.db.select().from(s.workoutShares).where(eq(s.workoutShares.workoutId, workoutId));
    expect(shares).toHaveLength(1);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
