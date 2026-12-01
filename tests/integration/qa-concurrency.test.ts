/**
 * QA: simultaneous calls (double taps, retries racing the original request). Kept in its
 * own file because a lost SQLite lock race leaves the client pool in a state that can make
 * later, unrelated transactions fail (see findings S-13), which must not bleed into other suites.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, makeProgram, seedLibrary, sets } from "./qa-seed";

let env: Awaited<ReturnType<typeof setupDb>>;
let user: { id: string };
let enrollmentId: string;
const DAY = "2026-09-07";

beforeAll(async () => {
  env = await setupDb();
  const exId = await seedLibrary();
  const { registerUser } = await import("@/server/services/auth-service");
  user = await registerUser({ email: "race@example.com", password: "correct horse battery", name: "Race", timezone: "UTC" });
  const { programId } = await makeProgram({
    slug: "race",
    durationWeeks: 2,
    defaultWeekdays: [1],
    week: () => [{ name: "Upper", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }] }],
  });
  const { enroll } = await import("@/server/services/programs");
  enrollmentId = await enroll(user.id, programId, { startDate: DAY, trainingWeekdays: [1] });
});
afterAll(() => env.cleanup());

describe("simultaneous calls", () => {
  it("two finishes of the same workout write one set of records and one activity event", async () => {
    const w = await import("@/server/services/workouts");
    const s = await import("@/server/db/schema");
    const workoutId = uid();
    await w.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: 1, dayNumber: 1 }, { now: at(DAY, "17:00") });
    const state = (await w.getWorkoutState(user.id, workoutId))!;
    await w.applyOps(user.id, acceptAll(workoutId, state.exercises, at(DAY, "17:00"), () => ({ startKg: 100 })));
    const settled = await Promise.allSettled([w.finishWorkout(user.id, workoutId, { now: at(DAY, "17:45") }), w.finishWorkout(user.id, workoutId, { now: at(DAY, "17:46") })]);
    const done = settled.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof w.finishWorkout>>> => r.status === "fulfilled").map((r) => r.value);
    expect(done.length).toBeGreaterThanOrEqual(1); // the loser of the lock race may surface SQLITE_BUSY (S-13)
    const row = (await env.db.select().from(s.workouts).where(eq(s.workouts.id, workoutId)))[0];
    expect(row.status).toBe("completed");
    expect(row.completedAt!.getTime()).toBe(done[0].completedAt);
    const events = await env.db.select().from(s.activityEvents).where(and(eq(s.activityEvents.userId, user.id), eq(s.activityEvents.refId, workoutId), eq(s.activityEvents.kind, "workout_completed")));
    expect(events).toHaveLength(1);
    const prs = await env.db.select().from(s.personalRecords).where(eq(s.personalRecords.workoutId, workoutId));
    const keys = prs.map((p) => `${p.exerciseId}:${p.kind}`);
    expect(keys.length).toBe(4);
    expect(new Set(keys).size).toBe(keys.length);
    const milestones = await env.db.select().from(s.milestones).where(eq(s.milestones.userId, user.id));
    expect(milestones.map((m) => m.key)).toEqual(["workouts_1"]);
  });

  it("two starts (double tap) leave exactly one live workout", async () => {
    const w = await import("@/server/services/workouts");
    const s = await import("@/server/db/schema");
    const results = await Promise.allSettled([
      w.startWorkout(user.id, { workoutId: uid(), kind: "empty", name: "A" }, { now: at(DAY, "18:00") }),
      w.startWorkout(user.id, { workoutId: uid(), kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at(DAY, "18:00") }),
    ]);
    const live = await env.db.select().from(s.workouts).where(and(eq(s.workouts.userId, user.id), eq(s.workouts.status, "in_progress"), isNull(s.workouts.deletedAt)));
    expect(live).toHaveLength(1);
    const ok = results.filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled").map((r) => r.value);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    expect(new Set(ok).size).toBe(1);
    expect(ok[0]).toBe(live[0].id);
    expect(await w.getActiveWorkoutId(user.id)).toBe(live[0].id);
  });

  // Blocked on src/server/db/index.ts: `PRAGMA busy_timeout` runs on one pooled connection, but every
  // transaction borrows its own connection (libsql default busy timeout 0), so the second of two
  // concurrent write transactions fails with SQLITE_BUSY instead of waiting for the lock. See S-13.
  it("concurrent write transactions wait for the lock instead of failing with SQLITE_BUSY", async () => {
    const w = await import("@/server/services/workouts");
    const live = await w.getActiveWorkoutId(user.id);
    if (live) await w.discardWorkout(user.id, live);
    const results = await Promise.allSettled([
      w.startWorkout(user.id, { workoutId: uid(), kind: "empty", name: "A" }, { now: at(DAY, "19:00") }),
      w.startWorkout(user.id, { workoutId: uid(), kind: "empty", name: "B" }, { now: at(DAY, "19:00") }),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
  });
});
