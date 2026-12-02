/**
 * The extra data the screen rebuilds read from the services: the home hero lift and program
 * grid, the catalogue's week/day lists, the program page's today slot and current week, the
 * strength rows and weekly workout counts, the completion summary's lift deltas / next headline /
 * rest flag, the workout state's how-to block, and an exercise's place in this week's plan.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupDb } from "./helpers";
import { at, clearClock, integrityViolations, makeProgram, newUser, runSession, seedLibrary, setClock, sets } from "./qa-seed";
import { addDays } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let prog: { programId: string; pde: Map<string, string> };
let user: { id: string };
let loner: { id: string };
let enrollmentId: string;
let w1: string; // week 1 day 1 (bench + row)
let w1Summary: Awaited<ReturnType<typeof runSession>>["summary"];

const START = "2026-08-03"; // Monday
const d = (n: number) => addDays(START, n);
const STEPS = ["Lie with eyes under the bar.", "Set the shoulder blades.", "Lower to the lower chest.", "Press up and back."];

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  const S = await import("@/server/db/schema");
  await env.db.update(S.exercises).set({ instructions: STEPS }).where(eq(S.exercises.id, exId.get("barbell-bench-press")!));
  // Mon / Tue / Thu: Monday's session is followed by a training day, Tuesday's by a rest day.
  prog = await makeProgram({
    slug: "hero-prog",
    name: "Hero Program",
    durationWeeks: 2,
    defaultWeekdays: [1, 2, 4],
    week: () => [
      {
        name: "Push — Bench focus",
        exercises: [
          { exerciseId: exId.get("barbell-bench-press")!, sets: sets(3, [8, 8], 2), restSec: 150 },
          { exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) },
        ],
      },
      { name: "Legs", exercises: [{ exerciseId: exId.get("back-squat")!, sets: sets(3, [5, 5], 2) }] },
      { name: "Pull", exercises: [{ exerciseId: exId.get("barbell-row")!, sets: sets(3, [8, 8], 2) }] },
    ],
  });
  // Week metadata and a paired exercise, which the hand-built helper does not set.
  const weeks = await env.db.select().from(S.programWeeks).where(eq(S.programWeeks.programId, prog.programId));
  await env.db.update(S.programWeeks).set({ name: "Base" }).where(eq(S.programWeeks.id, weeks.find((w) => w.weekNumber === 1)!.id));
  await env.db.update(S.programWeeks).set({ name: "Deload", isDeload: true }).where(eq(S.programWeeks.id, weeks.find((w) => w.weekNumber === 2)!.id));
  for (const w of [1, 2]) {
    await env.db.update(S.programDayExercises).set({ groupKey: "A1" }).where(eq(S.programDayExercises.id, prog.pde.get(`${w}:1:${exId.get("barbell-bench-press")}`)!));
    await env.db.update(S.programDayExercises).set({ groupKey: "A2" }).where(eq(S.programDayExercises.id, prog.pde.get(`${w}:1:${exId.get("barbell-row")}`)!));
  }
  user = await newUser("hero@example.com");
  loner = await newUser("loner@example.com");
  setClock(d(0));
  enrollmentId = await (await import("@/server/services/programs")).enroll(user.id, prog.programId, { trainingWeekdays: [1, 2, 4] });
});
afterAll(() => {
  clearClock();
  env.cleanup();
});

describe("home: hero lift and program grid", () => {
  it("leads with the first loaded lift, without a load before any history", async () => {
    const { getToday } = await import("@/server/services/today");
    const t = await getToday(user.id);
    expect(t.kind).toBe("scheduled");
    expect(t.heroLift).toEqual({ name: "Barbell Bench Press", slug: "barbell-bench-press", recommendation: null, previousTop: null });
    expect(t.day).toMatchObject({ setCount: 6 });
    expect(typeof t.day?.estimatedMinutes).toBe("number");
    expect((await getToday(loner.id)).heroLift).toBeNull();
  });

  it("the grid marks done / now / later and names the session to do", async () => {
    const { currentProgramHero } = await import("@/server/services/program-library");
    const { getToday } = await import("@/server/services/today");
    const first = await runSession(user.id, enrollmentId, 1, 1, d(0), () => ({ startKg: 60 }));
    w1 = first.workoutId;
    w1Summary = first.summary;
    await runSession(user.id, enrollmentId, 1, 2, d(1), () => ({ startKg: 100 }));
    await runSession(user.id, enrollmentId, 1, 3, d(3), () => ({ startKg: 60 }));
    setClock(d(7)); // Monday of week 2
    const hero = (await currentProgramHero(user.id))!;
    expect(hero).toMatchObject({ name: "Hero Program", slug: "hero-prog", currentWeek: 2, totalWeeks: 2, done: 3, total: 6 });
    expect(hero.cells).toEqual(["done", "done", "done", "now", "later", "later"]);
    expect(hero.nextUp).toEqual({ dayName: "Push — Bench focus", dayNumber: 1, weekNumber: 2, relativeDay: "today" });
    expect(await currentProgramHero(loner.id)).toBeNull();

    // With history the hero carries the engine's load and last time's top set, and it is the
    // same recommendation the workout screen pre-fills.
    const t = await getToday(user.id);
    expect(t.heroLift).toEqual({
      name: "Barbell Bench Press",
      slug: "barbell-bench-press",
      recommendation: { weightKg: 62.5, reps: 8 },
      previousTop: { weightKg: 60, reps: 8, date: d(0) },
    });
    const W = await import("@/server/services/workouts");
    const workoutId = crypto.randomUUID();
    await W.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 1 }, { now: at(d(7), "17:00") });
    const state = (await W.getWorkoutState(user.id, workoutId))!;
    expect(state.exercises[0].recommendation?.weightKg).toBe(t.heroLift?.recommendation?.weightKg);
    await W.discardWorkout(user.id, workoutId);
  });

  it("a missed day becomes the make-up 'now', like the home page", async () => {
    const { currentProgramHero } = await import("@/server/services/program-library");
    setClock(d(9)); // Wednesday of week 2: Monday and Tuesday were missed
    const hero = (await currentProgramHero(user.id))!;
    expect(hero.cells).toEqual(["done", "done", "done", "now", "later", "later"]);
    expect(hero.nextUp).toEqual({ dayName: "Push — Bench focus", weekNumber: 2, dayNumber: 1, relativeDay: "Mon, Aug 10" });
    setClock(d(7));
  });
});

describe("programs: catalogue rows and the program page", () => {
  it("catalogue items carry the week list and week-1 day names", async () => {
    const { libraryPrograms } = await import("@/server/services/program-library");
    const row = (await libraryPrograms({})).find((r) => r.program.slug === "hero-prog")!;
    expect(row.weeks).toEqual([
      { weekNumber: 1, name: "Base", isDeload: false },
      { weekNumber: 2, name: "Deload", isDeload: true },
    ]);
    expect(row.dayNames).toEqual(["Push", "Legs", "Pull"]);
    expect(row.program.weeks).toEqual(row.weeks);
    expect(row.program.dayNames).toEqual(row.dayNames);
  });

  it("the program page knows today's slot, each day's weekday and the current week", async () => {
    const { programPage } = await import("@/server/services/program-library");
    const page = (await programPage(user.id, "hero-prog"))!;
    expect(page.todaySlot).toEqual({ weekNumber: 2, dayNumber: 1, kind: "scheduled", weekdayByDay: { 1: "Monday", 2: "Tuesday", 3: "Thursday" } });
    expect(page.currentWeek?.week.weekNumber).toBe(2);
    const push = page.currentWeek!.days[0];
    expect(push.exercises.map((e) => [e.exercise.slug, e.groupKey, e.restSec])).toEqual([
      ["barbell-bench-press", "A1", 150],
      ["barbell-row", "A2", 120],
    ]);
    // Not enrolled here: nothing to point at.
    const other = (await programPage(loner.id, "hero-prog"))!;
    expect(other.todaySlot).toBeNull();
    expect(other.currentWeek).toBeNull();
  });
});

describe("workout: summary deltas, next headline, rest flag, how-to", () => {
  it("the first exposure is 'first' and stays so after later sessions; the next day's lead lift gets a load", async () => {
    const W = await import("@/server/services/workouts");
    const s1 = await W.getCompletionSummary(user.id, w1);
    expect(s1.lifts).toEqual([
      { name: "Barbell Bench Press", slug: "barbell-bench-press", topWeightKg: 60, topReps: 8, delta: { kind: "first", value: 0 } },
      { name: "Barbell Row", slug: "barbell-row", topWeightKg: 60, topReps: 8, delta: { kind: "first", value: 0 } },
    ]);
    expect(s1.restTomorrow).toBe(false); // Monday -> Tuesday is Legs
    // At finish time the next day was Legs, and squat had no history -> no load to lead with.
    expect(w1Summary.next).toMatchObject({ weekNumber: 1, dayNumber: 2, headline: null });
    // Read back later, `next` follows what is open now (week 1 is done) and bench has a load.
    expect(s1.next).toMatchObject({ weekNumber: 2, dayNumber: 1, headline: { exerciseName: "Barbell Bench Press", weightKg: 62.5, reps: 8 } });

    // Week 2 day 1 accepts the engine's +2.5 kg on both lifts. The row was also trained on
    // Thursday (at 62.5), so its delta is against that exposure, not Monday's.
    const run = await runSession(user.id, enrollmentId, 2, 1, d(7));
    expect(run.summary.lifts.map((l) => [l.slug, l.topWeightKg, l.delta])).toEqual([
      ["barbell-bench-press", 62.5, { kind: "weight", value: 2.5 }],
      ["barbell-row", 65, { kind: "weight", value: 2.5 }],
    ]);
    expect(run.summary.next).toMatchObject({ weekNumber: 2, dayNumber: 2, headline: { exerciseName: "Back Squat", weightKg: 105, reps: 5 } });
    expect(run.summary.restTomorrow).toBe(false);
    // The old summary still compares with what came before it, not with this newer session.
    expect((await W.getCompletionSummary(user.id, w1)).lifts[0].delta).toEqual({ kind: "first", value: 0 });

    // Same load, one more rep -> a reps delta; Tuesday -> Wednesday is rest.
    const legs = await runSession(user.id, enrollmentId, 2, 2, d(8), () => ({ weightKg: 100, reps: 6 }));
    expect(legs.summary.lifts).toEqual([{ name: "Back Squat", slug: "back-squat", topWeightKg: 100, topReps: 6, delta: { kind: "reps", value: 1 } }]);
    expect(legs.summary.restTomorrow).toBe(true);
    expect(legs.summary.next).toMatchObject({ dayNumber: 3, headline: { exerciseName: "Barbell Row" } });

    // Still Monday: the program page keeps pointing at today's own (finished) slot.
    const { currentProgramHero, programPage } = await import("@/server/services/program-library");
    expect((await programPage(user.id, "hero-prog"))!.todaySlot).toMatchObject({ weekNumber: 2, dayNumber: 1, kind: "done_today" });
    // A true rest day: the grid points at tomorrow's session; the program page has no slot for today.
    setClock(d(9));
    const hero = (await currentProgramHero(user.id))!;
    expect(hero.cells).toEqual(["done", "done", "done", "done", "done", "now"]);
    expect(hero.nextUp).toEqual({ dayName: "Pull", weekNumber: 2, dayNumber: 3, relativeDay: "tomorrow" });
    expect((await programPage(user.id, "hero-prog"))!.todaySlot).toMatchObject({ weekNumber: null, dayNumber: null, kind: "rest" });
    setClock(d(7));
  });

  it("a non-program workout has no rest flag and a workout state carries the how-to block", async () => {
    const W = await import("@/server/services/workouts");
    const workoutId = crypto.randomUUID();
    await W.startWorkout(loner.id, { workoutId, kind: "empty" }, { now: at(d(7), "09:00") });
    const weId = crypto.randomUUID();
    const added = await W.addExercise(loner.id, workoutId, { workoutExerciseId: weId, exerciseId: exId.get("barbell-bench-press")! });
    expect(added.instructions).toEqual(STEPS.slice(0, 3));
    expect(added.primaryMuscles).toEqual(["chest"]);
    expect(Array.isArray(added.secondaryMuscles)).toBe(true);
    const t = at(d(7), "09:10");
    await W.applyOps(loner.id, [
      { opId: crypto.randomUUID(), ts: t, type: "set.upsert", workoutId, workoutExerciseId: weId, set: { ...added.sets[0], weightKg: 40, reps: 10, rir: 2, isCompleted: true, completedAt: t, clientUpdatedAt: t } },
    ]);
    const summary = await W.finishWorkout(loner.id, workoutId, { now: at(d(7), "09:30") });
    expect(summary.restTomorrow).toBe(false);
    expect(summary.next).toBeNull();
    expect(summary.lifts).toEqual([{ name: "Barbell Bench Press", slug: "barbell-bench-press", topWeightKg: 40, topReps: 10, delta: { kind: "first", value: 0 } }]);
  });
});

describe("progress: strength rows and weekly counts", () => {
  it("one strength row per workout, newest first; weekly volume carries workout counts and the window", async () => {
    const { strengthSeries, progressOverview } = await import("@/server/services/analytics");
    const { getSettings } = await import("@/server/services/settings");
    const settings = await getSettings(user.id);
    const bench = await strengthSeries(user.id, exId.get("barbell-bench-press")!, settings);
    expect(bench.rows.map((r) => [r.at, r.topKg, r.topReps])).toEqual([
      [d(7), 62.5, 8],
      [d(0), 60, 8],
    ]);
    expect(bench.rows.every((r) => r.e1rmKg != null && r.e1rmKg > r.topKg!)).toBe(true);
    const overview = await progressOverview(user.id);
    expect(overview.window).toEqual({ from: addDays(d(7), -77), to: d(7) });
    expect(overview.weeklyVolume.at(-1)).toMatchObject({ key: d(7), workouts: 2 });
    expect(overview.weeklyVolume.at(-2)).toMatchObject({ key: d(0), workouts: 3 });
  });
});

describe("exercises: place in this week's plan", () => {
  it("lists the days, weekdays and prescriptions of the current week", async () => {
    const { exerciseInProgram } = await import("@/server/services/exercises");
    const row = await exerciseInProgram(user.id, exId.get("barbell-row")!);
    expect(row).toEqual({
      programName: "Hero Program",
      programSlug: "hero-prog",
      weekNumber: 2,
      rows: [
        { dayName: "Push — Bench focus", dayNumber: 1, weekday: "Monday", prescription: { sets: 3, repsMin: 8, repsMax: 8, durationSec: null }, restSec: 120 },
        { dayName: "Pull", dayNumber: 3, weekday: "Thursday", prescription: { sets: 3, repsMin: 8, repsMax: 8, durationSec: null }, restSec: 120 },
      ],
    });
    expect((await exerciseInProgram(user.id, exId.get("deadlift")!))?.rows).toEqual([]);
    expect(await exerciseInProgram(loner.id, exId.get("barbell-row")!)).toBeNull();
  });
});

describe("integrity", () => {
  it("leaves the database consistent", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
