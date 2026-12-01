/**
 * QA: a lifter's first 14 days on a real 3-day/week program (Dumbbell Foundations,
 * Mon/Wed/Fri), day by day under a controlled clock. Asserts the home screen, the
 * workout engine, history, analytics, streaks and program progress against each other
 * and against the database rows.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, seedLibrary, seedProgram, setClock, type LogPlan } from "./qa-seed";
import { addDays } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let programId: string;
let user: { id: string };
let enrollmentId: string;

const START = "2026-10-05"; // a Monday
const day = (n: number) => addDays(START, n);
const TRAINING: Record<string, { week: number; day: number; name: string }> = {
  [day(0)]: { week: 1, day: 1, name: "Full Body A" },
  [day(2)]: { week: 1, day: 2, name: "Full Body B" },
  [day(4)]: { week: 1, day: 3, name: "Full Body C" },
  [day(7)]: { week: 2, day: 1, name: "Full Body A" },
  [day(9)]: { week: 2, day: 2, name: "Full Body B" },
  [day(11)]: { week: 2, day: 3, name: "Full Body C" },
};
const START_KG: Record<string, number> = {
  "goblet-squat": 24,
  "dumbbell-bench-press": 26,
  "dumbbell-row": 22,
  "dumbbell-romanian-deadlift": 24,
  "seated-dumbbell-press": 16,
  "walking-lunge": 12,
  "bulgarian-split-squat": 14,
  "dumbbell-floor-press": 22,
  "hammer-curl": 12,
  "lateral-raise": 8,
  "farmers-carry": 24,
};
const plan = (slug: string): LogPlan => ({ startKg: START_KG[slug] });

/** What each day logged, for the cross-checks. */
const log: { date: string; workoutId: string; volumeKg: number; sets: number; reps: number; week: number; day: number }[] = [];
const recs: Record<string, { date: string; action: string; weightKg: number | null; reps: number; prevTop: { weightKg: number | null; reps: number | null } | null }[]> = {};

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  programId = await seedProgram("dumbbell-foundations", exId);
  setClock(day(-1));
  const { registerUser } = await import("@/server/services/auth-service");
  user = await registerUser({ email: "lifter@example.com", password: "correct horse battery", name: "Lifter", timezone: "UTC" });
  const { saveOnboarding } = await import("@/server/services/profile");
  await saveOnboarding(user.id, { goal: "general_fitness", experience: "beginner", daysPerWeek: 3, equipment: ["dumbbell", "bench", "bodyweight"], location: "home_gym", units: "metric", bodyweight: 80, heightCm: 180 });
  setClock(day(0));
  const { enroll } = await import("@/server/services/programs");
  enrollmentId = await enroll(user.id, programId, { trainingWeekdays: [1, 3, 5] });
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

async function trainToday(date: string) {
  const W = await import("@/server/services/workouts");
  const workoutId = uid();
  const slot = TRAINING[date];
  const started = await W.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: slot.week, dayNumber: slot.day }, { now: at(date, "17:00") });
  expect(started).toBe(workoutId);
  expect(await W.getActiveWorkoutId(user.id)).toBe(workoutId);
  const state = (await W.getWorkoutState(user.id, workoutId))!;
  expect(state.program).toMatchObject({ weekNumber: slot.week, dayNumber: slot.day });
  expect(state.name).toBe(slot.name);
  for (const ex of state.exercises) {
    if (ex.recommendation) {
      (recs[ex.exercise.slug] ??= []).push({ date, action: ex.recommendation.action, weightKg: ex.recommendation.weightKg, reps: ex.recommendation.reps, prevTop: ex.recommendation.previous ? { weightKg: ex.recommendation.previous.weightKg, reps: ex.recommendation.previous.reps } : null });
    }
  }
  const ops = acceptAll(workoutId, state.exercises, at(date, "17:00"), plan);
  const res = await W.applyOps(user.id, ops);
  expect(res.rejected).toEqual([]);
  expect(res.applied).toHaveLength(ops.length);
  const summary = await W.finishWorkout(user.id, workoutId, { now: at(date, "17:50") });
  expect(summary.durationSec).toBe(50 * 60);
  expect(await W.getActiveWorkoutId(user.id)).toBeNull();
  // Expected totals from the ops we sent (working sets only for volume/sets).
  const working = ops.filter((o) => o.set.setType !== "warmup");
  const volume = working.reduce((a, o) => a + (o.set.weightKg ?? 0) * (o.set.reps ?? 0), 0);
  expect(summary.sets).toBe(working.length);
  expect(summary.volumeKg).toBeCloseTo(volume, 6);
  expect(summary.program).toMatchObject({ weekNumber: slot.week, dayNumber: slot.day, weekCompleted: slot.day === 3 });
  log.push({ date, workoutId, volumeKg: volume, sets: working.length, reps: summary.reps, week: slot.week, day: slot.day });
  return summary;
}

describe("14-day routine", () => {
  for (let n = 0; n < 14; n++) {
    const date = day(n);
    const slot = TRAINING[date];
    it(`${date} (${slot ? `train W${slot.week}D${slot.day}` : "rest"})`, async () => {
      setClock(date);
      const { getToday } = await import("@/server/services/today");
      const before = await getToday(user.id);
      expect(before.today).toBe(date);
      expect(before.enrollment?.id).toBe(enrollmentId);
      expect(before.week).toHaveLength(7);
      expect(before.week[0].date).toBe(n < 7 ? day(0) : day(7));
      expect(before.progress?.currentWeek).toBe(n < 7 ? 1 : 2);
      expect(before.snapshot.weeklyPlanned).toBe(3);
      if (slot) {
        expect(before.kind).toBe("scheduled");
        expect(before.day).toMatchObject({ weekNumber: slot.week, dayNumber: slot.day, name: slot.name, date });
        expect(before.activeWorkoutId).toBeNull();
        await trainToday(date);
        const after = await getToday(user.id);
        expect(after.kind).toBe("done_today");
        expect(after.doneToday?.id).toBe(log[log.length - 1].workoutId);
        expect(after.snapshot.weeklyDone).toBe(slot.day);
        expect(after.progress?.completed).toBe(log.length);
        const strip = after.week.find((d) => d.date === date)!;
        expect(strip.status).toBe("completed");
        // The next session is previewed with its own recommendation context.
        if (!(slot.week === 2 && slot.day === 3)) {
          expect(after.nextUp).toMatchObject(slot.day === 3 ? { weekNumber: slot.week + 1, dayNumber: 1 } : { weekNumber: slot.week, dayNumber: slot.day + 1 });
          expect(after.day?.date).toBe(after.nextUp!.date);
        }
      } else {
        expect(before.kind).toBe("rest");
        expect(before.day).not.toBeNull(); // preview of the next session
        expect(before.day?.date).toBe(before.nextUp?.date);
        expect(before.week.find((d) => d.date === date)?.status).toBe("rest");
      }
      // Streak: week 1 counts once it has a session; week 2 extends it.
      const t = await getToday(user.id);
      expect(t.snapshot.streakWeeks).toBe(log.length === 0 ? 0 : n < 7 ? 1 : log.some((l) => l.week === 2) ? 2 : 1);
      expect(t.snapshot.workoutsCompleted).toBe(log.length);
      // 7-day volume must follow the simulated clock, not the wall clock.
      const since = Date.parse(`${date}T08:00:00Z`) - 7 * 86_400_000;
      const expected7d = log.filter((l) => at(l.date, "17:50") >= since).reduce((a, l) => a + l.volumeKg, 0);
      expect(t.snapshot.volume7dKg).toBeCloseTo(expected7d, 6);
    });
  }

  it("carries the previous performance forward and follows double progression", () => {
    // One-arm dumbbell row is on every day (secondary, 10-15 reps, 2 kg accessory jumps).
    const row = recs["dumbbell-row"];
    expect(row.map((r) => [r.action, r.weightKg, r.reps])).toEqual([
      ["start", null, 15],
      ["increase", 24, 10], // 22 x 15 x 2 at target effort -> +2 kg, back to the bottom of the range
      ["reps", 24, 11],
      ["reps", 24, 12],
      ["reps", 24, 13],
      ["reps", 24, 14],
    ]);
    expect(row[1].prevTop).toEqual({ weightKg: 22, reps: 15 });
    expect(row[2].prevTop).toEqual({ weightKg: 24, reps: 10 });
    // Goblet squat (main, 8-12): week 1 at 24 x 12 -> week 2 recommends 26 x 8.
    expect(recs["goblet-squat"].map((r) => [r.action, r.weightKg, r.reps])).toEqual([
      ["start", null, 12],
      ["increase", 26, 8],
    ]);
  });

  it("judges last time's sets against the range they were prescribed, not today's", () => {
    // The dumbbell RDL is an accessory on day A (10-15) and the main lift on day B (8-12).
    // Doing exactly what was asked (26 x 8 on day B) must not read as a failure on day A.
    const rdl = recs["dumbbell-romanian-deadlift"];
    expect(rdl.map((r) => [r.date, r.action, r.weightKg, r.reps])).toEqual([
      [day(0), "start", null, 15],
      [day(2), "increase", 26, 8], // 24 x 15 x 2 (top of 10-15) -> +2 kg
      [day(7), "reps", 26, 10], // 26 x 8 x 2 was the bottom of 8-12: same load, one more rep (clamped into 10-15)
      [day(9), "reps", 26, 11],
    ]);
  });

  it("history, analytics and the database agree", async () => {
    setClock(day(13));
    const S = await import("@/server/db/schema");
    const H = await import("@/server/services/history");
    const A = await import("@/server/services/analytics");
    const { getToday } = await import("@/server/services/today");

    const list = await H.listWorkouts(user.id, { timezone: "UTC", limit: 20 });
    expect(list.items.map((w) => w.date)).toEqual([...log].reverse().map((l) => l.date));
    for (const item of list.items) {
      const l = log.find((x) => x.workoutId === item.id)!;
      expect(item).toMatchObject({ sets: l.sets, weekNumber: l.week, dayNumber: l.day, programName: "Dumbbell Foundations", durationSec: 3000 });
      expect(item.volumeKg).toBeCloseTo(l.volumeKg, 6);
      const detail = (await H.workoutDetail(user.id, item.id))!;
      expect(detail.workout.volumeKg).toBeCloseTo(l.volumeKg, 6);
      expect(detail.exercises.reduce((a, e) => a + e.volumeKg, 0)).toBeCloseTo(l.volumeKg, 6);
      expect(detail.exercises.reduce((a, e) => a + e.sets.filter((s) => s.setType !== "warmup").length, 0)).toBe(l.sets);
      expect(detail.exercises.every((e) => e.status === "done" && e.skippedSets === 0)).toBe(true);
      // Reps on the summary are the reps of the working sets it counts.
      const workingReps = detail.exercises.reduce((a, e) => a + e.sets.filter((s) => s.setType !== "warmup").reduce((b, s) => b + (s.reps ?? 0), 0), 0);
      expect(detail.workout.reps).toBe(workingReps);
      // Stored row matches.
      const row = (await env.db.select().from(S.workouts).where(eq(S.workouts.id, item.id)))[0];
      expect(row).toMatchObject({ status: "completed", totalSets: l.sets, enrollmentId, weekNumber: l.week, dayNumber: l.day, userId: user.id });
      expect(row.scheduledDate).toBe(l.date);
      expect(row.completedAt!.getTime() - row.startedAt.getTime()).toBe(3000_000);
    }

    const overview = await A.progressOverview(user.id);
    expect(overview.totalWorkouts).toBe(6);
    const wk = overview.weeklyCount;
    expect(wk[wk.length - 1].value).toBe(3);
    expect(wk[wk.length - 2].value).toBe(3);
    expect(overview.weeklyVolume[wk.length - 1].value).toBeCloseTo(log.filter((l) => l.week === 2).reduce((a, l) => a + l.volumeKg, 0), 6);
    expect(overview.consistency.streakWeeks).toBe(2);
    expect(overview.program).toMatchObject({ completed: 6, total: 18, percent: 33, currentWeek: 2, missed: 0 });
    expect(overview.muscleSets.totalThis).toBe(log.filter((l) => l.week === 2).reduce((a, l) => a + l.sets, 0));

    const t = await getToday(user.id);
    expect(t.progress).toMatchObject({ completed: 6, total: 18, percent: 33 });
    expect(t.snapshot.bodyweightKg).toBe(80);

    // Enrollment history matches.
    const enr = await H.enrollmentHistory(user.id);
    expect(enr).toHaveLength(1);
    expect(enr[0]).toMatchObject({ status: "active", sessionsDone: 6, sessionsTotal: 18, percent: 33, startDate: day(0) });

    // Week completion events, once per week.
    const events = await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, user.id), eq(S.activityEvents.kind, "week_completed")));
    expect(events.map((e) => e.title).sort()).toEqual(["Completed week 1", "Completed week 2"]);
  });

  it("records: baselines on day 1, improvements afterwards, and every view agrees", async () => {
    const S = await import("@/server/db/schema");
    const A = await import("@/server/services/analytics");
    const H = await import("@/server/services/history");
    const E = await import("@/server/services/exercise-history");
    const { estimateOneRm } = await import("@/domain/one-rm");
    const rowId = exId.get("dumbbell-row")!;
    const prs = await env.db.select().from(S.personalRecords).where(and(eq(S.personalRecords.userId, user.id), eq(S.personalRecords.exerciseId, rowId)));
    // Day 1 baselines (previousValue null) for the four weighted kinds.
    const baselines = prs.filter((p) => p.previousValue == null);
    expect(baselines.map((p) => p.kind).sort()).toEqual(["best_set_volume", "est_1rm", "max_weight", "session_volume"]);
    expect(baselines.every((p) => p.workoutId === log[0].workoutId)).toBe(true);
    // Day 2: 24 x 10 beats 22 x 15 on weight but not on e1RM (Epley caps reps at 15: 22*(1.5) = 33 > 24*(1.333) = 32).
    const d2 = prs.filter((p) => p.workoutId === log[1].workoutId);
    expect(d2.map((p) => p.kind).sort()).toEqual(["max_weight"]);
    expect(d2[0]).toMatchObject({ value: 24, previousValue: 22, weightKg: 24, reps: 10 });
    expect(d2[0].achievedAt.getTime()).toBeGreaterThanOrEqual(at(day(2), "17:00"));
    expect(d2[0].achievedAt.getTime()).toBeLessThanOrEqual(at(day(2), "17:50"));
    // Day 6 (24 x 14 x 2): e1RM 24 * (1 + 14/30) = 35.2 beats 33; 336 beats the 330 best set; 672 beats the 660 session.
    const d6 = prs.filter((p) => p.workoutId === log[5].workoutId);
    expect(d6.map((p) => p.kind).sort()).toEqual(["best_set_volume", "est_1rm", "session_volume"]);
    expect(d6.find((p) => p.kind === "est_1rm")!.value).toBeCloseTo(estimateOneRm(24, 14)!, 6);

    // No duplicates: one row per (workout, kind) per exercise.
    const dupes = await env.db
      .select({ n: sql<number>`count(*)` })
      .from(S.personalRecords)
      .where(eq(S.personalRecords.userId, user.id))
      .groupBy(S.personalRecords.workoutId, S.personalRecords.exerciseId, S.personalRecords.kind)
      .having(sql`count(*) > 1`);
    expect(dupes).toHaveLength(0);

    // recordsOverview, exerciseLog and the workout summaries agree.
    const ov = await A.recordsOverview(user.id, { exerciseId: rowId });
    const rowRec = ov.perExercise.find((p) => p.exercise.id === rowId)!;
    expect(rowRec.maxWeight).toMatchObject({ value: 24, workoutId: log[1].workoutId });
    expect(rowRec.est1rm!.value).toBeCloseTo(estimateOneRm(24, 14)!, 6);
    const logSessions = await H.exerciseLog(user.id, rowId, "epley");
    expect(logSessions).toHaveLength(6);
    expect(Math.max(...logSessions.map((s) => s.bestE1rmKg ?? 0))).toBeCloseTo(rowRec.est1rm!.value, 6);
    expect(Math.max(...logSessions.map((s) => s.topWeightKg ?? 0))).toBe(rowRec.maxWeight!.value);
    const sessions = await E.exerciseSessions(user.id, rowId);
    expect(sessions.map((s) => s.workoutId)).toEqual(logSessions.map((s) => s.workoutId));
    // prCount on workouts equals the headline PR count everywhere.
    const workoutsRows = await env.db.select().from(S.workouts).where(eq(S.workouts.userId, user.id));
    const prTotal = workoutsRows.reduce((a, w) => a + (w.prCount ?? 0), 0);
    const all = await A.recordsOverview(user.id);
    expect(all.totalPrs).toBe(prTotal);
    const { trainingStats } = await import("@/server/services/profile");
    const { getSettings } = await import("@/server/services/settings");
    const stats = await trainingStats(user.id, await getSettings(user.id));
    expect(stats.prCount).toBe(prTotal);
    expect(stats.totalWorkouts).toBe(6);
  });

  it("leaves no orphan or mis-owned rows", async () => {
    const S = await import("@/server/db/schema");
    const orphanWe = await env.db
      .select({ id: S.workoutExercises.id })
      .from(S.workoutExercises)
      .leftJoin(S.workouts, eq(S.workouts.id, S.workoutExercises.workoutId))
      .where(isNull(S.workouts.id));
    expect(orphanWe).toHaveLength(0);
    const orphanSets = await env.db
      .select({ id: S.workoutSets.id })
      .from(S.workoutSets)
      .leftJoin(S.workoutExercises, eq(S.workoutExercises.id, S.workoutSets.workoutExerciseId))
      .where(isNull(S.workoutExercises.id));
    expect(orphanSets).toHaveLength(0);
    const badOwner = await env.db
      .select({ id: S.workoutSets.id })
      .from(S.workoutSets)
      .innerJoin(S.workoutExercises, eq(S.workoutExercises.id, S.workoutSets.workoutExerciseId))
      .innerJoin(S.workouts, eq(S.workouts.id, S.workoutSets.workoutId))
      .where(sql`${S.workoutSets.userId} <> ${S.workoutExercises.userId} or ${S.workoutSets.userId} <> ${S.workouts.userId} or ${S.workoutSets.exerciseId} <> ${S.workoutExercises.exerciseId}`);
    expect(badOwner).toHaveLength(0);
    const sets = await env.db.select().from(S.workoutSets).where(eq(S.workoutSets.userId, user.id));
    expect(sets.every((s) => s.isCompleted && s.completedAt && s.completedAt.getTime() >= at(day(0), "17:00") && s.completedAt.getTime() <= at(day(11), "17:50"))).toBe(true);
    expect(sets.every((s) => s.clientUpdatedAt!.getTime() === s.completedAt!.getTime())).toBe(true);
    const workouts = await env.db.select().from(S.workouts).where(eq(S.workouts.userId, user.id));
    expect(workouts).toHaveLength(6);
    expect(new Set(workouts.map((w) => `${w.weekNumber}:${w.dayNumber}`)).size).toBe(6);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
