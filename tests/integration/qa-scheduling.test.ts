/**
 * QA round 2: scheduling on the five- and six-day programs (Olympia Split Mon/Tue/Wed/Fri/Sat,
 * Push Pull Legs Mon–Sat): a missed day and its make-up, two sessions in one day, a day done
 * twice, out of order and ahead of schedule, the week rollover; switching between two catalogue
 * programs, leaving and restarting without losing history; an admin edit of a shipped program
 * while someone follows it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, newUser, runSession, seedLibrary, seedProgram, setClock } from "./qa-seed";
import { CATALOGUE_START_KG } from "./qa-catalogue";
import { addDays } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
const programs: Record<string, string> = {};
const START = "2026-04-06"; // Monday
const d = (n: number) => addDays(START, n);
const plan = (slug: string) => ({ startKg: CATALOGUE_START_KG[slug] });

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  for (const slug of ["olympia-split", "push-pull-legs", "five-three-one", "strongman-base"]) programs[slug] = await seedProgram(slug, exId);
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

const T = () => import("@/server/services/today");
const P = () => import("@/server/services/programs");
const H = () => import("@/server/services/history");

describe("Olympia Split (Mon/Tue/Wed/Fri/Sat): make-ups, a double day, a day done twice, ahead of schedule", () => {
  let user: { id: string };
  let e: string;

  beforeAll(async () => {
    user = await newUser("olympia@example.com");
    setClock(d(0));
    e = await (await P()).enroll(user.id, programs["olympia-split"]);
  });

  it("Monday done, Tuesday missed: Wednesday trains its own day first, then offers Tuesday as a make-up", async () => {
    const { getToday } = await T();
    await runSession(user.id, e, 1, 1, d(0), plan);
    setClock(d(2)); // Wednesday
    let t = await getToday(user.id);
    expect(t.kind).toBe("scheduled"); // today's own slot comes before the make-up
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 3, name: "Back" });
    expect(t.week.map((x) => x.status)).toEqual(["completed", "missed", "today", "rest", "upcoming", "upcoming", "rest"]);
    expect(t.progress?.weeks[0]).toMatchObject({ completed: 1, missed: 1, total: 5 });
    await runSession(user.id, e, 1, 3, d(2), plan);
    t = await getToday(user.id);
    expect(t.kind).toBe("makeup");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 2, name: "Arms", date: d(1) });
    expect(t.doneToday).toBeNull();
    // Two sessions in one day: the make-up lands on Tuesday's slot, and the day then reads done.
    const made = await runSession(user.id, e, 1, 2, d(2), plan);
    expect(made.summary.program).toMatchObject({ weekNumber: 1, dayNumber: 2, weekCompleted: false });
    expect(made.summary.next).toMatchObject({ weekNumber: 1, dayNumber: 4, date: d(4) });
    const S = await import("@/server/db/schema");
    expect((await env.db.select().from(S.workouts).where(eq(S.workouts.id, made.workoutId)))[0].scheduledDate).toBe(d(1));
    t = await getToday(user.id);
    expect(t.kind).toBe("done_today");
    expect(t.snapshot.weeklyDone).toBe(3);
    expect(t.progress?.completed).toBe(3);
    expect(t.week.map((x) => x.status)).toEqual(["completed", "completed", "completed", "rest", "upcoming", "upcoming", "rest"]);
    setClock(d(3)); // Thursday
    t = await getToday(user.id);
    expect(t.kind).toBe("rest");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 4, date: d(4) });
  });

  it("a day done twice counts once in the program, once in the week-completed events, and twice in the journal", async () => {
    const { getToday } = await T();
    setClock(d(4)); // Friday
    const first = await runSession(user.id, e, 1, 4, d(4), plan);
    const again = await runSession(user.id, e, 1, 4, d(4), plan);
    expect(again.workoutId).not.toBe(first.workoutId);
    const t = await getToday(user.id);
    expect(t.kind).toBe("done_today");
    expect(t.progress).toMatchObject({ completed: 4, total: 40 });
    expect(t.cells.filter((c) => c === "done")).toHaveLength(4);
    expect(t.snapshot.workoutsCompleted).toBe(5);
    // The journal keeps both; the enrollment counts distinct slots.
    const list = await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 10 });
    expect(list.items.filter((w) => w.weekNumber === 1 && w.dayNumber === 4)).toHaveLength(2);
    expect((await (await H()).enrollmentHistory(user.id))[0]).toMatchObject({ sessionsDone: 4, sessionsTotal: 40 });
    // Progression sees the repeat as the latest exposure.
    const W = await import("@/server/services/workouts");
    const peek = uid();
    await W.startWorkout(user.id, { workoutId: peek, kind: "program", enrollmentId: e, weekNumber: 2, dayNumber: 4 }, { now: at(d(4), "20:00") });
    const press = (await W.getWorkoutState(user.id, peek))!.exercises[0];
    expect(press.previous?.date).toBe(again.state.startedAt);
    await W.discardWorkout(user.id, peek);
    // Saturday closes the week once.
    const sat = await runSession(user.id, e, 1, 5, d(5), plan);
    expect(sat.summary.program?.weekCompleted).toBe(true);
    expect(sat.summary.restTomorrow).toBe(true);
    const S = await import("@/server/db/schema");
    const events = await env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, user.id), eq(S.activityEvents.kind, "week_completed")));
    expect(events).toHaveLength(1);
    expect((await getToday(user.id)).snapshot.weeklyDone).toBe(6); // six workouts this week: the journal's count, not the plan's
  });

  it("a session done ahead of schedule shows as done on its own day, not as 'done today' (S-34)", async () => {
    const { getToday } = await T();
    // Still Saturday of week 1: do Monday's session of week 2 early.
    const early = await runSession(user.id, e, 2, 1, d(5), plan);
    expect(early.summary.next).toMatchObject({ weekNumber: 2, dayNumber: 2, date: d(8) });
    setClock(d(6)); // Sunday
    let t = await getToday(user.id);
    expect(t.kind).toBe("rest");
    expect(t.day).toMatchObject({ weekNumber: 2, dayNumber: 2, date: d(8) });
    setClock(d(7)); // Monday of week 2: its slot is already done, nothing was done today.
    t = await getToday(user.id);
    expect(t.week.map((x) => x.status)).toEqual(["completed", "upcoming", "upcoming", "rest", "upcoming", "upcoming", "rest"]);
    expect(t.kind).toBe("rest");
    expect(t.doneToday).toBeNull();
    expect(t.day).toMatchObject({ weekNumber: 2, dayNumber: 2, date: d(8) });
    expect(t.nextUp).toMatchObject({ weekNumber: 2, dayNumber: 2, date: d(8) });
    expect(t.snapshot.weeklyDone).toBe(0);
    expect(t.progress).toMatchObject({ completed: 6, currentWeek: 2 });
  });
});

describe("Push Pull Legs (Mon–Sat): six days, one rest day, out of order", () => {
  it("rolls the week over Sunday and lets Legs go before Push without losing Monday's slot", async () => {
    const user = await newUser("sixday@example.com");
    const { getToday } = await T();
    setClock(d(0));
    const e = await (await P()).enroll(user.id, programs["push-pull-legs"]);
    let t = await getToday(user.id);
    expect(t.snapshot.weeklyPlanned).toBe(6);
    expect(t.week.map((x) => x.status)).toEqual(["today", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming", "rest"]);
    // Monday: Legs A (slot 3) first.
    const legs = await runSession(user.id, e, 1, 3, d(0), plan);
    expect(legs.summary.restTomorrow).toBe(false);
    t = await getToday(user.id);
    expect(t.kind).toBe("scheduled");
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 1, name: "Push A — Chest first" });
    await runSession(user.id, e, 1, 1, d(0), plan);
    expect((await getToday(user.id)).kind).toBe("done_today");
    setClock(d(1));
    await runSession(user.id, e, 1, 2, d(1), plan);
    // Wednesday (slot 3) was done on Monday: the day reads done, nothing was done today, and the next session is previewed (S-34).
    setClock(d(2));
    t = await getToday(user.id);
    expect(t.week.map((x) => x.status)).toEqual(["completed", "completed", "completed", "upcoming", "upcoming", "upcoming", "rest"]);
    expect(t.kind).toBe("rest");
    expect(t.doneToday).toBeNull();
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 4, date: d(3) });
    expect(t.snapshot.weeklyDone).toBe(3);
    for (const [n, slot] of [[3, 4], [4, 5], [5, 6]] as const) {
      setClock(d(n));
      t = await getToday(user.id);
      expect(t.kind).toBe("scheduled");
      expect(t.day?.dayNumber).toBe(slot);
      await runSession(user.id, e, 1, slot, d(n), plan);
    }
    setClock(d(5));
    t = await getToday(user.id);
    expect(t.progress?.weeks[0]).toMatchObject({ completed: 6, missed: 0 });
    expect(t.kind).toBe("done_today");
    expect(t.nextUp).toMatchObject({ weekNumber: 2, dayNumber: 1, date: d(7) });
    setClock(d(6)); // Sunday
    t = await getToday(user.id);
    expect(t.kind).toBe("rest");
    expect(t.snapshot.weeklyDone).toBe(6);
    setClock(d(7));
    t = await getToday(user.id);
    expect(t.kind).toBe("scheduled");
    expect(t.day).toMatchObject({ weekNumber: 2, dayNumber: 1 });
    expect(t.snapshot.weeklyDone).toBe(0);
    expect(t.snapshot.streakWeeks).toBe(1);
    expect(t.progress).toMatchObject({ completed: 6, total: 48, currentWeek: 2 });
  });
});

describe("switching between catalogue programs, leaving and restarting", () => {
  it("keeps every session in history, carries previous performance across programs and restarts clean", async () => {
    const user = await newUser("switch@example.com");
    const { enroll, leaveProgram, userEnrollments } = await P();
    const { getToday } = await T();
    const W = await import("@/server/services/workouts");
    setClock(d(0));
    const e1 = await enroll(user.id, programs["five-three-one"]);
    await runSession(user.id, e1, 1, 1, d(0), plan); // press day
    await runSession(user.id, e1, 1, 2, d(1), plan); // deadlift day (150 x 5, 5, 8 ... from the plan's start load)
    setClock(d(3)); // Thursday: switch to Strongman Base (Mon/Tue/Thu/Sat).
    const e2 = await enroll(user.id, programs["strongman-base"]);
    const enrollments = await userEnrollments(user.id);
    expect(enrollments.map((x) => [x.program.slug, x.enrollment.status])).toEqual([["five-three-one", "abandoned"], ["strongman-base", "active"]]);
    let t = await getToday(user.id);
    expect(t.enrollment?.id).toBe(e2);
    // Enrolled on a Thursday: the week's first training day (Monday) has passed, so week 1 starts next Monday.
    expect(t.kind).toBe("not_started");
    expect(t.nextUp).toMatchObject({ weekNumber: 1, dayNumber: 1, date: d(7) });
    expect(t.snapshot.workoutsCompleted).toBe(2);
    const list = await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 10 });
    expect(list.items.map((w) => [w.programName, w.weekNumber, w.dayNumber])).toEqual([["5/3/1 Boring But Big", 1, 2], ["5/3/1 Boring But Big", 1, 1]]);
    // The deadlift's history follows the lift into the new program: "previous" and the recommendation know it.
    setClock(d(10)); // Thursday of Strongman week 1: Pull day.
    t = await getToday(user.id);
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 3, name: "Pull — Deadlift & Back" });
    const pull = t.day!.exercises[0];
    expect(pull.exercise.slug).toBe("deadlift");
    expect(pull.previousTop).toMatchObject({ weightKg: 150 });
    expect(pull.recommendation?.weightKg).not.toBeNull();
    const peek = uid();
    await W.startWorkout(user.id, { workoutId: peek, kind: "program", enrollmentId: e2, weekNumber: 1, dayNumber: 3 }, { now: at(d(10), "17:00") });
    const dl = (await W.getWorkoutState(user.id, peek))!.exercises[0];
    expect(dl.previous?.date).toBe(at(d(1), "17:00"));
    expect(dl.bests.max_weight).toBe(150);
    await W.discardWorkout(user.id, peek);

    // Leave: no program, history intact, both enrollments in the record.
    await leaveProgram(user.id, e2);
    t = await getToday(user.id);
    expect(t.kind).toBe("no_program");
    expect(t.snapshot.workoutsCompleted).toBe(2);
    expect((await (await H()).enrollmentHistory(user.id)).map((h) => [h.programSlug, h.status, h.sessionsDone])).toEqual([["strongman-base", "abandoned", 0], ["five-three-one", "abandoned", 2]]);

    // Restart 5/3/1 the next Monday: fresh progress, and the percentages now have an e1RM to work from.
    setClock(d(14));
    const e3 = await enroll(user.id, programs["five-three-one"]);
    t = await getToday(user.id);
    expect(t.enrollment?.id).toBe(e3);
    expect(t.progress).toMatchObject({ completed: 0, total: 48, currentWeek: 1 });
    expect(t.day).toMatchObject({ weekNumber: 1, dayNumber: 1 });
    const press = t.day!.exercises[0];
    expect(press.recommendation).toMatchObject({ action: "hold" });
    expect(press.recommendation?.weightKg).not.toBeNull();
    expect(press.previousTop).toMatchObject({ weightKg: 55 });
    const S = await import("@/server/db/schema");
    expect(await env.db.select().from(S.workouts).where(eq(S.workouts.enrollmentId, e1))).toHaveLength(2);
    expect((await (await H()).listWorkouts(user.id, { timezone: "UTC", limit: 10, programId: programs["five-three-one"] })).items).toHaveLength(2);
  });
});

describe("an admin edits a shipped program while it is followed", () => {
  it("set and exercise edits reach the next start, the live workout is untouched, and structural changes are refused", async () => {
    const user = await newUser("follower@example.com");
    const Admin = await import("@/server/services/admin-programs");
    const W = await import("@/server/services/workouts");
    const S = await import("@/server/db/schema");
    setClock(d(0));
    const e = await (await P()).enroll(user.id, programs["olympia-split"]);
    const live = uid();
    await W.startWorkout(user.id, { workoutId: live, kind: "program", enrollmentId: e, weekNumber: 1, dayNumber: 1 }, { now: at(d(0), "17:00") });
    const before = (await W.getWorkoutState(user.id, live))!;
    const pecDeck = before.exercises[3];
    expect(pecDeck.sets).toHaveLength(7);
    // Change the finisher's first set to 10-12 and add a face pull to Chest day.
    const pde = (await env.db.select().from(S.workoutExercises).where(eq(S.workoutExercises.id, pecDeck.id)))[0].programDayExerciseId!;
    const setRows = await env.db.select().from(S.programDaySets).where(eq(S.programDaySets.dayExerciseId, pde)).orderBy(S.programDaySets.setNumber);
    await Admin.updateSet(setRows[0].id, { targetRepsMin: 10, targetRepsMax: 12 });
    const dayId = (await env.db.select().from(S.programDayExercises).where(eq(S.programDayExercises.id, pde)))[0].dayId;
    await Admin.addDayExercise(dayId, exId.get("face-pull")!);
    const stillLive = (await W.getWorkoutState(user.id, live))!;
    expect(stillLive.exercises.map((x) => x.exercise.slug)).toEqual(before.exercises.map((x) => x.exercise.slug));
    expect(stillLive.exercises[3].sets[0]).toMatchObject({ targetRepsMin: 8, targetRepsMax: 12 });
    await W.discardWorkout(user.id, live);
    const fresh = uid();
    await W.startWorkout(user.id, { workoutId: fresh, kind: "program", enrollmentId: e, weekNumber: 1, dayNumber: 1 }, { now: at(d(0), "18:00") });
    const after = (await W.getWorkoutState(user.id, fresh))!;
    expect(after.exercises.map((x) => x.exercise.slug)).toEqual([...before.exercises.map((x) => x.exercise.slug), "face-pull"]);
    expect(after.exercises[3].sets[0]).toMatchObject({ targetRepsMin: 10, targetRepsMax: 12 });
    // The home preview shows the same edited day.
    const { getToday } = await T();
    const t = await getToday(user.id);
    expect(t.day!.exercises.map((x) => x.exercise.slug)).toContain("face-pull");
    await W.applyOps(user.id, acceptAll(fresh, after.exercises, at(d(0), "18:00"), plan));
    await W.finishWorkout(user.id, fresh, { now: at(d(0), "18:45") });
    // Removing a week or day of a followed program is refused; archiving keeps the follower going.
    const weeks = await env.db.select().from(S.programWeeks).where(eq(S.programWeeks.programId, programs["olympia-split"]));
    await expect(Admin.deleteWeek(weeks[weeks.length - 1].id)).rejects.toMatchObject({ code: "locked" });
    await expect(Admin.setProgramStatus(programs["olympia-split"], "draft")).rejects.toMatchObject({ code: "locked" });
    expect(await Admin.setProgramStatus(programs["olympia-split"], "archived")).toEqual({ ok: true, status: "archived" });
    setClock(d(1));
    expect((await getToday(user.id)).kind).toBe("scheduled");
    await expect((await P()).enroll((await newUser("late@example.com")).id, programs["olympia-split"])).rejects.toThrow(/not found/i);
    await Admin.setProgramStatus(programs["olympia-split"], "published");
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
