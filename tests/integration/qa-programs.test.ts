/**
 * QA: the program system under real-life irregularity: missed days and make-ups, a skipped
 * week, out-of-order and ahead-of-schedule sessions, switching / leaving / restarting,
 * a future start date, admin edits while enrolled, and program completion.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb } from "./helpers";
import { at, clearClock, integrityViolations, makeProgram, newUser, runSession, seedLibrary, setClock, sets } from "./qa-seed";
import { addDays } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let threeDay: { programId: string; pde: Map<string, string> };
let oneWeek: { programId: string; pde: Map<string, string> };

const START = "2026-08-03"; // Monday
const d = (n: number) => addDays(START, n);

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  threeDay = await makeProgram({
    slug: "three-day",
    name: "Three Day",
    durationWeeks: 3,
    defaultWeekdays: [1, 3, 5],
    week: () => [
      { name: "Bench day", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2) }] },
      { name: "Squat day", exercises: [{ exerciseId: exId.get("back-squat")!, sets: sets(3, [8, 8], 2) }] },
      { name: "Row day", exercises: [{ exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) }] },
    ],
  });
  oneWeek = await makeProgram({
    slug: "one-week",
    name: "One Week",
    durationWeeks: 1,
    defaultWeekdays: [1, 3],
    week: () => [
      { name: "A", exercises: [{ exerciseId: exId.get("barbell-bench-press")!, sets: sets(2, [5, 5], 2) }] },
      { name: "B", exercises: [{ exerciseId: exId.get("back-squat")!, sets: sets(2, [5, 5], 2) }] },
    ],
  });
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

const T = () => import("@/server/services/today");
const P = () => import("@/server/services/programs");
const H = () => import("@/server/services/history");

describe("missed days, make-ups, skipped week, out of order, ahead of schedule", () => {
  let user: { id: string };
  let enrollmentId: string;

  beforeAll(async () => {
    user = await newUser("irregular@example.com");
    setClock(d(0));
    enrollmentId = await (await P()).enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 3, 5] });
  });

  it("offers Wednesday's missed session as a make-up on Thursday, and it lands on its own slot", async () => {
    const { getToday } = await T();
    await runSession(user.id, enrollmentId, 1, 1, d(0));
    const s = (await import("@/server/services/workouts")).getCompletionSummary;
    const { workoutId } = { workoutId: (await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 1 })).items[0].id };
    const summary = await s(user.id, workoutId);
    expect(summary.next).toMatchObject({ weekNumber: 1, dayNumber: 2, date: d(2), name: "Squat day" });
    // Wednesday passes without training.
    setClock(d(3)); // Thursday
    let t = await getToday(user.id);
    expect(t.kind).toBe("makeup");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 2, date: d(2), name: "Squat day" });
    expect(t.nextUp).toMatchObject({ weekNumber: 1, dayNumber: 3, date: d(4) });
    expect(t.week.map((x) => x.status)).toEqual(["completed", "rest", "missed", "rest", "upcoming", "rest", "rest"]);
    expect(t.progress?.weeks[0]).toMatchObject({ completed: 1, missed: 1, total: 3 });
    const made = await runSession(user.id, enrollmentId, 1, 2, d(3));
    expect(made.summary.program).toMatchObject({ weekNumber: 1, dayNumber: 2, weekCompleted: false });
    const S = await import("@/server/db/schema");
    const row = (await env.db.select().from(S.workouts).where(eq(S.workouts.id, made.workoutId)))[0];
    expect(row.scheduledDate).toBe(d(2)); // the slot's date, not the day it was done
    expect(row.completedAt!.getTime()).toBe(at(d(3), "17:45"));
    t = await getToday(user.id);
    expect(t.kind).toBe("rest"); // nothing left to make up this week
    expect(t.week.map((x) => x.status)).toEqual(["completed", "rest", "completed", "rest", "upcoming", "rest", "rest"]);
    setClock(d(4));
    t = await getToday(user.id);
    expect(t.kind).toBe("scheduled");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 3 });
    const fri = await runSession(user.id, enrollmentId, 1, 3, d(4));
    expect(fri.summary.program?.weekCompleted).toBe(true);
    expect(fri.summary.next).toMatchObject({ weekNumber: 2, dayNumber: 1, date: d(7) });
  });

  it("a whole week missed counts as missed, is not offered later, and does not break week 3", async () => {
    const { getToday } = await T();
    setClock(d(14)); // Monday of week 3
    const t = await getToday(user.id);
    expect(t.kind).toBe("scheduled");
    expect(t.day).toMatchObject({ weekNumber: 3, dayNumber: 1 });
    expect(t.progress).toMatchObject({ completed: 3, total: 9, percent: 33, currentWeek: 3 });
    expect(t.progress?.weeks[1]).toMatchObject({ weekNumber: 2, completed: 0, missed: 3 });
    expect(t.snapshot.streakWeeks).toBe(0); // week 2 broke it; week 3 has nothing yet
    const A = await import("@/server/services/analytics");
    expect((await A.progressOverview(user.id)).program).toMatchObject({ missed: 3, completed: 3 });
  });

  it("sessions can be done out of order and ahead of schedule; the home screen follows", async () => {
    const { getToday } = await T();
    // Monday: do Squat day (slot 2) instead of Bench day.
    const sq = await runSession(user.id, enrollmentId, 3, 2, d(14));
    expect(sq.summary.program).toMatchObject({ weekNumber: 3, dayNumber: 2 });
    expect(sq.summary.next).toMatchObject({ weekNumber: 3, dayNumber: 3, date: d(18) }); // next *upcoming* open slot
    let t = await getToday(user.id);
    expect(t.kind).toBe("scheduled"); // Monday's own slot is still open
    expect(t.day).toMatchObject({ weekNumber: 3, dayNumber: 1 });
    // Wednesday: its slot is done, Monday's is missed -> make-up.
    setClock(d(16));
    t = await getToday(user.id);
    expect(t.kind).toBe("makeup");
    expect(t.day).toMatchObject({ weekNumber: 3, dayNumber: 1 });
    await runSession(user.id, enrollmentId, 3, 1, d(16));
    // Still Wednesday: do Friday's early.
    const ahead = await runSession(user.id, enrollmentId, 3, 3, d(16));
    expect(ahead.summary.program).toMatchObject({ weekCompleted: true, programCompleted: false });
    expect(ahead.summary.next).toBeNull();
    t = await getToday(user.id);
    expect(t.kind).toBe("done_today");
    expect(t.progress).toMatchObject({ completed: 6, total: 9 });
    // Friday: nothing left; the slot shows as completed, and since it was done on Wednesday today is a rest day (QA S-34).
    setClock(d(18));
    t = await getToday(user.id);
    expect(t.kind).toBe("rest");
    expect(t.doneToday).toBeNull();
    expect(t.week.find((x) => x.date === d(18))?.status).toBe("completed");
    expect(t.nextUp).toBeNull();
    // After the last week the program is over for an enrollment that never completed every slot.
    setClock(d(21));
    t = await getToday(user.id);
    expect(t.kind).toBe("program_complete");
    const hist = await (await H()).enrollmentHistory(user.id);
    expect(hist[0]).toMatchObject({ sessionsDone: 6, sessionsTotal: 9, percent: 67, status: "active" });
    // Workouts are never duplicated per slot and every one is attributed to this enrollment.
    const S = await import("@/server/db/schema");
    const rows = await env.db.select().from(S.workouts).where(and(eq(S.workouts.userId, user.id), eq(S.workouts.status, "completed")));
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((r) => `${r.weekNumber}:${r.dayNumber}`)).size).toBe(6);
    expect(rows.every((r) => r.enrollmentId === enrollmentId)).toBe(true);
  });
});

describe("switching, leaving and restarting programs", () => {
  it("keeps history across enrollments and starts the new program clean", async () => {
    const user = await newUser("switcher@example.com");
    const { enroll, leaveProgram, userEnrollments } = await P();
    const { getToday } = await T();
    setClock(d(0));
    const e1 = await enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 3, 5] });
    await runSession(user.id, e1, 1, 1, d(0));
    await runSession(user.id, e1, 1, 2, d(2));
    setClock(d(3));
    const e2 = await enroll(user.id, oneWeek.programId, { trainingWeekdays: [4, 6] });
    expect(e2).not.toBe(e1);
    const enrollments = await userEnrollments(user.id);
    expect(enrollments.map((e) => [e.program.name, e.enrollment.status])).toEqual([["Three Day", "abandoned"], ["One Week", "active"]]);
    let t = await getToday(user.id);
    expect(t.enrollment?.id).toBe(e2);
    expect(t.kind).toBe("scheduled");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 1, name: "A" });
    expect(t.progress).toMatchObject({ completed: 0, total: 2 });
    // The old sessions are still in history, labelled with their program.
    const list = await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 10 });
    expect(list.items.map((w) => [w.programName, w.weekNumber, w.dayNumber])).toEqual([["Three Day", 1, 2], ["Three Day", 1, 1]]);
    expect((await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 10, programId: oneWeek.programId })).items).toHaveLength(0);
    // Previous performance follows the exercise, not the program.
    const W = await import("@/server/services/workouts");
    const w = crypto.randomUUID();
    await W.startWorkout(user.id, { workoutId: w, kind: "program", enrollmentId: e2, weekNumber: 1, dayNumber: 1 }, { now: at(d(3), "17:00") });
    const bench = (await W.getWorkoutState(user.id, w))!.exercises[0];
    expect(bench.previous?.sets[0]).toMatchObject({ weightKg: 60, reps: 8 });
    // 8s -> 5s is a new rep target: estimated from the eights' capacity (60 x 8 at RIR 2 -> e1RM 80 -> a five at RIR 2 = 65), QA S-31.
    expect(bench.recommendation).toMatchObject({ action: "start", weightKg: 65, reps: 5 });
    await W.discardWorkout(user.id, w);

    // Leave: no program on the home screen, history intact, enrollment history records it.
    await leaveProgram(user.id, e2);
    t = await getToday(user.id);
    expect(t.kind).toBe("no_program");
    expect(t.enrollment).toBeNull();
    expect(t.snapshot.workoutsCompleted).toBe(2);
    const hist = await (await H()).enrollmentHistory(user.id);
    expect(hist.map((h) => [h.programName, h.status, h.sessionsDone])).toEqual([["One Week", "abandoned", 0], ["Three Day", "abandoned", 2]]);

    // Restart the first program: a fresh enrollment with zero progress, old workouts untouched.
    setClock(d(7));
    const e3 = await enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 3, 5] });
    t = await getToday(user.id);
    expect(t.enrollment?.id).toBe(e3);
    expect(t.progress).toMatchObject({ completed: 0, total: 9, currentWeek: 1 });
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 1 });
    const S = await import("@/server/db/schema");
    const old = await env.db.select().from(S.workouts).where(eq(S.workouts.enrollmentId, e1));
    expect(old).toHaveLength(2);
    // A re-enrolment in the same program with invalid weekdays falls back to the program defaults.
    const e4 = await enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 1, 9] });
    const row = (await env.db.select().from(S.programEnrollments).where(eq(S.programEnrollments.id, e4)))[0];
    expect(row.trainingWeekdays).toEqual([1, 3, 5]);
    expect((await env.db.select().from(S.programEnrollments).where(and(eq(S.programEnrollments.userId, user.id), eq(S.programEnrollments.status, "active")))).map((r) => r.id)).toEqual([e4]);
  });

  it("a future start date shows 'not started' with the first session previewed", async () => {
    const user = await newUser("future@example.com");
    const { enroll } = await P();
    const { getToday } = await T();
    setClock(d(2)); // Wednesday
    const e = await enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 3, 5], startDate: d(7) });
    const t = await getToday(user.id);
    expect(t.kind).toBe("not_started");
    expect(t.nextUp).toMatchObject({ weekNumber: 1, dayNumber: 1, date: d(7) });
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 1, date: d(7) });
    expect(t.progress).toMatchObject({ completed: 0, currentWeek: 1 });
    expect(t.progress?.weeks.every((w) => w.missed === 0)).toBe(true);
    expect(t.week.find((x) => x.date === d(2))?.status).toBe("not_scheduled");
    setClock(d(7));
    expect((await getToday(user.id)).kind).toBe("scheduled");
    const S = await import("@/server/db/schema");
    const row = (await env.db.select().from(S.programEnrollments).where(eq(S.programEnrollments.id, e)))[0];
    expect(row.weekOneStart).toBe(d(7));
  });
});

describe("program completion", () => {
  it("finishing the last slot completes the enrollment once, with the right events", async () => {
    const user = await newUser("finisher@example.com");
    const { enroll } = await P();
    const { getToday } = await T();
    setClock(d(0));
    const e = await enroll(user.id, oneWeek.programId, { trainingWeekdays: [1, 3] });
    const a = await runSession(user.id, e, 1, 1, d(0));
    expect(a.summary.program).toMatchObject({ weekCompleted: false, programCompleted: false });
    expect(a.summary.next).toMatchObject({ weekNumber: 1, dayNumber: 2, date: d(2) });
    setClock(d(2));
    const b = await runSession(user.id, e, 1, 2, d(2));
    expect(b.summary.program).toMatchObject({ weekCompleted: true, programCompleted: true });
    expect(b.summary.next).toBeNull();
    const S = await import("@/server/db/schema");
    const row = (await env.db.select().from(S.programEnrollments).where(eq(S.programEnrollments.id, e)))[0];
    expect(row.status).toBe("completed");
    expect(row.completedAt!.getTime()).toBe(at(d(2), "17:45"));
    const events = await env.db.select().from(S.activityEvents).where(eq(S.activityEvents.userId, user.id));
    const kinds = events.map((ev) => ev.kind).sort();
    expect(kinds.filter((k) => k === "program_completed")).toHaveLength(1);
    expect(kinds.filter((k) => k === "week_completed")).toHaveLength(1);
    expect(kinds.filter((k) => k === "milestone")).toHaveLength(1); // first workout
    // Re-finishing the same workout changes nothing.
    await (await import("@/server/services/workouts")).finishWorkout(user.id, b.workoutId, { now: at(d(2), "18:00") });
    expect((await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, user.id), eq(S.activityEvents.kind, "program_completed"))))).toHaveLength(1);
    const hist = await (await H()).enrollmentHistory(user.id);
    expect(hist[0]).toMatchObject({ status: "completed", sessionsDone: 2, sessionsTotal: 2, percent: 100 });
    // Home: the finished program is still named, with a "program complete" state (S-19).
    const t = await getToday(user.id);
    expect(t.kind).toBe("program_complete");
    expect(t.enrollment?.id).toBe(e);
    expect(t.snapshot.workoutsCompleted).toBe(2);
    // Leaving a finished program must not rewrite its "completed" record.
    const { leaveProgram } = await P();
    await leaveProgram(user.id, e);
    expect((await env.db.select().from(S.programEnrollments).where(eq(S.programEnrollments.id, e)))[0].status).toBe("completed");
  });
});

describe("admin edits while a lifter is enrolled", () => {
  it("content edits reach the next session; structural edits are refused", async () => {
    const user = await newUser("enrolled@example.com");
    const { enroll } = await P();
    const Admin = await import("@/server/services/admin-programs");
    setClock(d(0));
    const e = await enroll(user.id, threeDay.programId, { trainingWeekdays: [1, 3, 5] });
    const W = await import("@/server/services/workouts");
    const S = await import("@/server/db/schema");
    // A live workout holds the day as it was when it started.
    const live = crypto.randomUUID();
    await W.startWorkout(user.id, { workoutId: live, kind: "program", enrollmentId: e, weekNumber: 1, dayNumber: 1 }, { now: at(d(0), "17:00") });
    const benchPde = threeDay.pde.get(`1:1:${exId.get("barbell-bench-press")}`)!;
    const setRows = await env.db.select().from(S.programDaySets).where(eq(S.programDaySets.dayExerciseId, benchPde));
    await Admin.updateSet(setRows[0].id, { targetRepsMin: 10, targetRepsMax: 10 });
    await Admin.addDayExercise((await env.db.select().from(S.programDayExercises).where(eq(S.programDayExercises.id, benchPde)))[0].dayId, exId.get("triceps-pushdown")!);
    const state = (await W.getWorkoutState(user.id, live))!;
    expect(state.exercises.map((x) => x.exercise.slug)).toEqual(["barbell-bench-press"]);
    expect(state.exercises[0].sets.map((s) => s.targetRepsMax)).toEqual([8, 8, 8]); // materialised before the edit
    await W.discardWorkout(user.id, live);
    // The next start of that day reflects the edit.
    const fresh = crypto.randomUUID();
    await W.startWorkout(user.id, { workoutId: fresh, kind: "program", enrollmentId: e, weekNumber: 1, dayNumber: 1 }, { now: at(d(0), "18:00") });
    const after = (await W.getWorkoutState(user.id, fresh))!;
    expect(after.exercises.map((x) => x.exercise.slug)).toEqual(["barbell-bench-press", "triceps-pushdown"]);
    expect(after.exercises[0].sets.map((s) => s.targetRepsMax)).toEqual([10, 8, 8]);
    await W.discardWorkout(user.id, fresh);
    // Removing a week or a day would break the follower's schedule.
    const weeks = await env.db.select().from(S.programWeeks).where(eq(S.programWeeks.programId, threeDay.programId));
    await expect(Admin.deleteWeek(weeks[weeks.length - 1].id)).rejects.toMatchObject({ code: "locked" });
    const days = await env.db.select().from(S.programDays).where(eq(S.programDays.programId, threeDay.programId));
    await expect(Admin.deleteDay(days[0].id)).rejects.toMatchObject({ code: "locked" });
    // Emptying a day of a followed program is refused as well.
    const rowPde = threeDay.pde.get(`1:3:${exId.get("barbell-row")}`)!;
    await expect(Admin.removeDayExercise(rowPde)).rejects.toMatchObject({ code: "conflict" });
    // Back to draft is refused while followed; archiving is allowed and the enrollment keeps working.
    await expect(Admin.setProgramStatus(threeDay.programId, "draft")).rejects.toMatchObject({ code: "locked" });
    expect(await Admin.setProgramStatus(threeDay.programId, "archived")).toEqual({ ok: true, status: "archived" });
    const { getToday } = await T();
    const t = await getToday(user.id);
    expect(t.enrollment?.id).toBe(e);
    expect(t.kind).toBe("scheduled");
    const again = crypto.randomUUID();
    expect(await W.startWorkout(user.id, { workoutId: again, kind: "program", enrollmentId: e, weekNumber: 1, dayNumber: 1 }, { now: at(d(0), "19:00") })).toBe(again);
    await W.discardWorkout(user.id, again);
    // Nobody new can join an archived program.
    const other = await newUser("latecomer@example.com");
    await expect(enroll(other.id, threeDay.programId)).rejects.toThrow(/not found/i);
    await Admin.setProgramStatus(threeDay.programId, "published");
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
