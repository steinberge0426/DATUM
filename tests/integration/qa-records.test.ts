/**
 * QA: personal records (detection, formulas, dates, duplicates, deletion) and the
 * ownership boundary between two users across every workout/history/analytics service.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, makeProgram, newUser, runSession, seedLibrary, sets } from "./qa-seed";
import { estimateOneRm } from "@/domain/one-rm";
import type { SetState } from "@/lib/workout-types";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let alice: { id: string };
let bob: { id: string };
let enrollmentId: string;
const mondays = ["2026-08-03", "2026-08-10", "2026-08-17", "2026-08-24", "2026-08-31", "2026-09-07"];
const sessions: { workoutId: string; summary: Awaited<ReturnType<typeof runSession>>["summary"] }[] = [];

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  alice = await newUser("alice-pr@example.com");
  bob = await newUser("bob-pr@example.com");
  const { programId } = await makeProgram({
    slug: "pr",
    durationWeeks: 6,
    defaultWeekdays: [1],
    week: () => [{ name: "Push", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }, { exerciseId: exId.get("push-up")!, sets: sets(2, [10, 15], 2) }, { exerciseId: exId.get("plank")!, sets: [{ reps: null, durationSec: 45 }, { reps: null, durationSec: 45 }] }] }],
  });
  const { enroll } = await import("@/server/services/programs");
  enrollmentId = await enroll(alice.id, programId, { startDate: mondays[0], trainingWeekdays: [1] });
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

const bench = () => exId.get("barbell-bench-press")!;
const pushup = () => exId.get("push-up")!;
const S = () => import("@/server/db/schema");
const prRows = async (exerciseId: string) => {
  const s = await S();
  return env.db.select().from(s.personalRecords).where(and(eq(s.personalRecords.userId, alice.id), eq(s.personalRecords.exerciseId, exerciseId))).orderBy(s.personalRecords.achievedAt);
};

describe("personal records", () => {
  it("first exposure writes baselines and celebrates nothing", async () => {
    const r = await runSession(alice.id, enrollmentId, 1, 1, mondays[0], (slug) => (slug === "barbell-bench-press" ? { startKg: 100 } : slug === "push-up" ? { reps: 12 } : {}));
    sessions.push(r);
    expect(r.summary.records).toEqual([]);
    const s = await S();
    const row = (await env.db.select().from(s.workouts).where(eq(s.workouts.id, r.workoutId)))[0];
    expect(row.prCount).toBe(0);
    expect((await prRows(bench())).map((p) => [p.kind, p.value, p.previousValue]).sort()).toEqual([
      ["best_set_volume", 800, null],
      ["est_1rm", estimateOneRm(100, 8)!, null],
      ["max_weight", 100, null],
      ["session_volume", 2400, null],
    ]);
    // Bodyweight reps: "most reps" only. Duration work (plank) sets no records.
    expect((await prRows(pushup())).map((p) => [p.kind, p.value])).toEqual([["max_reps", 12]]);
    expect(await prRows(exId.get("plank")!)).toEqual([]);
    const events = await env.db.select().from(s.activityEvents).where(and(eq(s.activityEvents.userId, alice.id), eq(s.activityEvents.kind, "personal_record")));
    expect(events).toHaveLength(0);
  });

  it("detects heavier weight, higher e1RM and more reps, dated by the set, once per exercise", async () => {
    const r = await runSession(alice.id, enrollmentId, 2, 1, mondays[1], (slug) => (slug === "barbell-bench-press" ? { weightKg: 102.5, reps: 8 } : slug === "push-up" ? { reps: 15 } : {}));
    sessions.push(r);
    expect(r.summary.records.map((x) => [x.exerciseName, x.kind, x.previousValue])).toEqual([
      ["Barbell Bench Press", "est_1rm", estimateOneRm(100, 8)!],
      ["Push-Up", "max_reps", 12],
    ]);
    expect(r.summary.records[0].value).toBeCloseTo(estimateOneRm(102.5, 8)!, 9);
    const s = await S();
    const row = (await env.db.select().from(s.workouts).where(eq(s.workouts.id, r.workoutId)))[0];
    expect(row.prCount).toBe(2);
    const benchPrs = (await prRows(bench())).filter((p) => p.workoutId === r.workoutId);
    expect(benchPrs.map((p) => p.kind).sort()).toEqual(["best_set_volume", "est_1rm", "max_weight", "session_volume"]);
    const maxW = benchPrs.find((p) => p.kind === "max_weight")!;
    expect(maxW).toMatchObject({ value: 102.5, previousValue: 100, weightKg: 102.5, reps: 8 });
    // The PR is dated by the set that achieved it, which is a real bench set of this workout.
    const set = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, maxW.setId!)))[0];
    expect(set).toMatchObject({ workoutId: r.workoutId, exerciseId: bench(), weightKg: 102.5 });
    expect(maxW.achievedAt.getTime()).toBe(set.completedAt!.getTime());
    const events = await env.db.select().from(s.activityEvents).where(and(eq(s.activityEvents.userId, alice.id), eq(s.activityEvents.kind, "personal_record")));
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe("2 new personal records");
    const notes = await env.db.select().from(s.notifications).where(and(eq(s.notifications.userId, alice.id), eq(s.notifications.kind, "personal_record")));
    expect(notes).toHaveLength(1);
    // History and the records screen agree with the summary.
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(alice.id, r.workoutId))!;
    expect(detail.records.map((x) => x.kind).sort()).toEqual(["est_1rm", "max_reps"]);
    expect(detail.exercises[0].sets.filter((x) => x.isPr)).toHaveLength(1);
    const A = await import("@/server/services/analytics");
    const ov = await A.recordsOverview(alice.id);
    expect(ov.totalPrs).toBe(2);
    expect(ov.timeline.map((x) => x.kind).sort()).toEqual(["est_1rm", "max_reps"]);
  });

  it("uses the configured e1RM formula for new estimates", async () => {
    const { updateSettings } = await import("@/server/services/profile");
    await updateSettings(alice.id, { oneRmFormula: "brzycki" });
    const r = await runSession(alice.id, enrollmentId, 3, 1, mondays[2], (slug) => (slug === "barbell-bench-press" ? { weightKg: 102.5, reps: 9 } : slug === "push-up" ? { reps: 15 } : {}));
    sessions.push(r);
    const s = await S();
    const benchSets = await env.db.select().from(s.workoutSets).where(and(eq(s.workoutSets.workoutId, r.workoutId), eq(s.workoutSets.exerciseId, bench())));
    const brzycki = (102.5 * 36) / (37 - 9);
    expect(benchSets[0].estOneRmKg).toBeCloseTo(brzycki, 9);
    expect(benchSets[0].estOneRmKg).toBeCloseTo(estimateOneRm(102.5, 9, "brzycki")!, 9);
    const e1 = (await prRows(bench())).filter((p) => p.workoutId === r.workoutId && p.kind === "est_1rm");
    expect(e1).toHaveLength(1);
    expect(e1[0].value).toBeCloseTo(brzycki, 9);
    const H = await import("@/server/services/history");
    const log = await H.exerciseLog(alice.id, bench(), "brzycki");
    expect(log[0].bestE1rmKg).toBeCloseTo(brzycki, 9);
    expect((await H.exerciseLog(alice.id, bench(), "epley"))[0].bestE1rmKg).toBeCloseTo(estimateOneRm(102.5, 9)!, 9);
    expect(r.summary.records.map((x) => x.kind)).toEqual(["est_1rm"]);
    await updateSettings(alice.id, { oneRmFormula: "epley" });
  });

  it("a session where the lift was skipped entirely does not reset progression to 'start'", async () => {
    const W = await import("@/server/services/workouts");
    const w4 = uid();
    await W.startWorkout(alice.id, { workoutId: w4, kind: "program", enrollmentId, weekNumber: 4, dayNumber: 1 }, { now: at(mondays[3], "17:00") });
    const st = (await W.getWorkoutState(alice.id, w4))!;
    const benchWe = st.exercises[0];
    // Bench skipped (shoulder tweak); push-ups and plank done.
    await W.applyOps(alice.id, [
      { opId: uid(), ts: at(mondays[3], "17:01"), type: "exercise.update", workoutId: w4, workoutExerciseId: benchWe.id, patch: { status: "skipped" } },
      ...acceptAll(w4, st.exercises.slice(1), at(mondays[3], "17:02"), () => ({ reps: 15 })),
    ]);
    const summary = await W.finishWorkout(alice.id, w4, { now: at(mondays[3], "17:40") });
    sessions.push({ workoutId: w4, summary });
    const H = await import("@/server/services/history");
    expect((await H.workoutDetail(alice.id, w4))!.exercises[0]).toMatchObject({ status: "skipped", skippedSets: 3, sets: [] });
    const w5 = uid();
    await W.startWorkout(alice.id, { workoutId: w5, kind: "program", enrollmentId, weekNumber: 5, dayNumber: 1 }, { now: at(mondays[4], "17:00") });
    const b5 = (await W.getWorkoutState(alice.id, w5))!.exercises[0];
    // Last real exposure: 102.5 x 9, 9, 9 (fixed 8) -> add 2.5 kg.
    expect(b5.recommendation).toMatchObject({ action: "increase", weightKg: 105, reps: 8 });
    expect(b5.previous?.sets.map((x) => [x.weightKg, x.reps])).toEqual([[102.5, 9], [102.5, 9], [102.5, 9]]);
    await W.discardWorkout(alice.id, w5);
  });

  it("deleting a workout removes its records and later sessions keep the bests they earned", async () => {
    const W = await import("@/server/services/workouts");
    const A = await import("@/server/services/analytics");
    const H = await import("@/server/services/history");
    const s = await S();
    // A record that was never earned in a workout (an imported max) must survive the rebuild and
    // act as the baseline the remaining sessions are judged against.
    await env.db.insert(s.personalRecords).values({ id: uid(), userId: alice.id, exerciseId: pushup(), kind: "max_reps", value: 20, achievedAt: new Date("2026-07-01T00:00:00Z") });
    // Session 2 holds max_weight 102.5 and the session-3 e1RM record was measured against it.
    await W.deleteWorkout(alice.id, sessions[1].workoutId);
    const pushupRows = await prRows(pushup());
    expect(pushupRows.filter((p) => p.workoutId == null).map((p) => p.value)).toEqual([20]);
    // 15 reps in sessions 3/4 never beat the imported 20, so no workout row remains for push-ups.
    expect(pushupRows.filter((p) => p.workoutId != null)).toEqual([]);
    expect((await env.db.select().from(s.personalRecords).where(eq(s.personalRecords.workoutId, sessions[1].workoutId)))).toHaveLength(0);
    expect(await H.workoutDetail(alice.id, sessions[1].workoutId)).toBeNull();
    const ov = await A.recordsOverview(alice.id, { exerciseId: bench() });
    const b = ov.perExercise.find((p) => p.exercise.id === bench())!;
    // Session 3 lifted 102.5 x 9: still the heaviest weight and best e1RM on record.
    expect(b.maxWeight).toMatchObject({ value: 102.5, workoutId: sessions[2].workoutId });
    expect(b.est1rm!.workoutId).toBe(sessions[2].workoutId);
    const log = await H.exerciseLog(alice.id, bench(), "epley");
    expect(Math.max(...log.map((l) => l.topWeightKg ?? 0))).toBe(b.maxWeight!.value);
    // Nothing is left pointing at the deleted workout, and the live counts agree.
    const stale = await env.db.select().from(s.personalRecords).where(and(eq(s.personalRecords.userId, alice.id), eq(s.personalRecords.workoutId, sessions[1].workoutId)));
    expect(stale).toHaveLength(0);
    const { trainingStats } = await import("@/server/services/profile");
    const { getSettings } = await import("@/server/services/settings");
    const stats = await trainingStats(alice.id, await getSettings(alice.id));
    const workoutsLeft = await env.db.select().from(s.workouts).where(and(eq(s.workouts.userId, alice.id), eq(s.workouts.status, "completed"), isNull(s.workouts.deletedAt)));
    expect(stats.totalWorkouts).toBe(workoutsLeft.length);
    expect(stats.prCount).toBe((await A.recordsOverview(alice.id)).totalPrs);
    expect(workoutsLeft.reduce((a, w) => a + (w.prCount ?? 0), 0)).toBe(stats.prCount);
  });
});

describe("ownership: user B against user A's data", () => {
  it("every workout, history, analytics and exercise-history service hides or refuses A's rows", async () => {
    const W = await import("@/server/services/workouts");
    const H = await import("@/server/services/history");
    const A = await import("@/server/services/analytics");
    const E = await import("@/server/services/exercise-history");
    const T = await import("@/server/services/today");
    const s = await S();
    const mine = sessions[2].workoutId;
    expect(await W.getWorkoutState(bob.id, mine)).toBeNull();
    await expect(W.finishWorkout(bob.id, mine)).rejects.toMatchObject({ code: "not_found" });
    await expect(W.deleteWorkout(bob.id, mine)).rejects.toMatchObject({ code: "not_found" });
    await expect(W.discardWorkout(bob.id, mine)).rejects.toMatchObject({ code: "not_found" });
    await expect(W.getCompletionSummary(bob.id, mine)).rejects.toMatchObject({ code: "not_found" });
    await expect(W.addExercise(bob.id, mine, { workoutExerciseId: uid(), exerciseId: bench() })).rejects.toMatchObject({ code: "not_found" });
    const we = (await env.db.select().from(s.workoutExercises).where(eq(s.workoutExercises.workoutId, mine)))[0];
    await expect(W.substituteExercise(bob.id, mine, we.id, exId.get("dumbbell-bench-press")!)).rejects.toMatchObject({ code: "not_found" });
    // Reusing A's workout id or enrollment id.
    await expect(W.startWorkout(bob.id, { workoutId: mine, kind: "empty" })).rejects.toMatchObject({ code: "not_found" });
    await expect(W.startWorkout(bob.id, { workoutId: uid(), kind: "program", enrollmentId, weekNumber: 1, dayNumber: 1 })).rejects.toMatchObject({ code: "not_found" });
    // Ops naming A's workout, exercise and set.
    const aSet = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.workoutExerciseId, we.id)))[0];
    const res = await W.applyOps(bob.id, [
      { opId: "o1", ts: Date.now(), type: "set.upsert", workoutId: mine, workoutExerciseId: we.id, set: { ...(aSet as unknown as SetState), reps: 1, isCompleted: true, completedAt: Date.now(), clientUpdatedAt: Date.now() } },
      { opId: "o2", ts: Date.now(), type: "set.delete", workoutId: mine, setId: aSet.id },
      { opId: "o3", ts: Date.now(), type: "exercise.delete", workoutId: mine, workoutExerciseId: we.id },
      { opId: "o4", ts: Date.now(), type: "workout.update", workoutId: mine, patch: { name: "pwned" } },
    ]);
    expect(res.applied).toEqual([]);
    expect(res.rejected.map((r) => r.reason)).toEqual(["not_found", "not_found", "not_found", "not_found"]);
    const after = (await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, aSet.id)))[0];
    expect(after).toMatchObject({ reps: aSet.reps, deletedAt: null });
    expect((await env.db.select().from(s.workouts).where(eq(s.workouts.id, mine)))[0].name).toBe("Push");
    // Inside B's own workout, A's set id is still rejected.
    const bw = uid();
    await W.startWorkout(bob.id, { workoutId: bw, kind: "empty" });
    const bwe = uid();
    await W.addExercise(bob.id, bw, { workoutExerciseId: bwe, exerciseId: bench() });
    const r2 = await W.applyOps(bob.id, [{ opId: "o5", ts: Date.now() + 1, type: "set.upsert", workoutId: bw, workoutExerciseId: bwe, set: { ...(aSet as unknown as SetState), reps: 1, isCompleted: true, completedAt: Date.now(), clientUpdatedAt: Date.now() } }]);
    expect(r2.rejected.map((r) => r.reason)).toEqual(["not_found"]);
    expect((await env.db.select().from(s.workoutSets).where(eq(s.workoutSets.id, aSet.id)))[0].userId).toBe(alice.id);
    await W.discardWorkout(bob.id, bw);
    // Reads.
    expect(await H.workoutDetail(bob.id, mine)).toBeNull();
    expect((await H.listWorkouts(bob.id, { timezone: "UTC", limit: 10 })).items).toEqual([]);
    expect(await H.exerciseLog(bob.id, bench(), "epley")).toEqual([]);
    expect(await H.enrollmentHistory(bob.id)).toEqual([]);
    expect(await E.exerciseSessions(bob.id, bench())).toEqual([]);
    expect(await E.recordsForExercise(bob.id, bench())).toEqual([]);
    expect((await E.currentBests(bob.id, [bench()])).size).toBe(0);
    expect((await E.recentExposures(bob.id, [bench()])).size).toBe(0);
    expect((await A.recordsOverview(bob.id)).perExercise).toEqual([]);
    expect(await A.trainedLifts(bob.id)).toEqual([]);
    expect((await A.progressOverview(bob.id)).totalWorkouts).toBe(0);
    expect((await W.completedSlots(bob.id, enrollmentId)).size).toBe(0);
    const t = await T.getToday(bob.id);
    expect(t.kind).toBe("no_program");
    expect(t.snapshot.workoutsCompleted).toBe(0);
    expect(t.activity).toEqual([]);
    expect(await H.programFilterOptions(bob.id)).toEqual([]);
    expect((await H.workoutsInMonth(bob.id, "2026-08", { timezone: "UTC" })).size).toBe(0);
    expect((await H.workoutsInMonth(alice.id, "2026-08", { timezone: "UTC" })).size).toBeGreaterThan(0);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
