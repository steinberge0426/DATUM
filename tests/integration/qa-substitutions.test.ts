/**
 * QA round 2: swapping a lift for the session on the strongman events day, through the curated
 * substitutions (`SUBSTITUTIONS` in scripts/seed-data/exercises.ts), including the ones that cross
 * tracking types: a loaded stone for a sandbag carry (weight + reps -> metres), a sled push for
 * bike intervals (metres -> calories), a yoke for farmer's handles (metres -> metres), the log for
 * the barbell press (strongman -> barbell). The program must stay untouched, the pending sets must
 * carry targets the substitute can be logged in, and sets, history and records must attach to the
 * lift actually done.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { acceptAll, at, clearClock, integrityViolations, newUser, seedLibrary, seedProgram, setClock } from "./qa-seed";
import { CATALOGUE_START_KG } from "./qa-catalogue";

let env: Awaited<ReturnType<typeof setupDb>>;
let exId: Map<string, string>;
let user: { id: string };
let enrollmentId: string;
const START = "2026-06-01"; // Monday; Strongman Base trains Mon/Tue/Thu/Sat, the events day is Saturday.
const SAT = "2026-06-06";

beforeAll(async () => {
  env = await setupDb();
  exId = await seedLibrary();
  const programId = await seedProgram("strongman-base", exId);
  user = await newUser("events@example.com");
  setClock(START);
  enrollmentId = await (await import("@/server/services/programs")).enroll(user.id, programId);
});
afterAll(() => {
  clearClock();
  env.cleanup();
});
beforeEach(async () => {
  const W = await import("@/server/services/workouts");
  const live = await W.getActiveWorkoutId(user.id);
  if (live) await W.discardWorkout(user.id, live);
});

describe("substitutions on the events day", () => {
  it("curated substitutes exist for every strongman implement and resolve to published exercises", async () => {
    const S = await import("@/server/db/schema");
    const rows = await env.db.select().from(S.exerciseSubstitutions);
    const bySlug = new Map<string, string[]>();
    const slugOf = new Map([...exId].map(([slug, id]) => [id, slug]));
    for (const r of rows) (bySlug.get(slugOf.get(r.exerciseId)!) ?? bySlug.set(slugOf.get(r.exerciseId)!, []).get(slugOf.get(r.exerciseId)!)!).push(slugOf.get(r.substituteId)!);
    expect(bySlug.get("log-press")).toEqual(["overhead-press"]);
    expect(bySlug.get("yoke-walk")).toEqual(["farmers-carry"]);
    expect(bySlug.get("atlas-stone")).toEqual(["sandbag-carry"]);
    expect(bySlug.get("sandbag-carry")).toEqual(["farmers-carry"]);
    expect(bySlug.get("sled-push")).toEqual(["assault-bike"]);
  });

  it("swaps within and across tracking types: targets follow the substitute, the program is untouched, history attaches to the lift done (S-41)", async () => {
    const W = await import("@/server/services/workouts");
    const S = await import("@/server/db/schema");
    setClock(SAT);
    const workoutId = uid();
    expect(await W.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: 1, dayNumber: 4 }, { now: at(SAT, "10:00") })).toBe(workoutId);
    const state = (await W.getWorkoutState(user.id, workoutId))!;
    const [log, yoke, , stone] = state.exercises;
    expect([log.exercise.slug, yoke.exercise.slug, stone.exercise.slug]).toEqual(["log-press", "yoke-walk", "atlas-stone"]);

    // Strongman -> barbell, same tracking: the pending sets keep their triples and get the press's own load guess.
    const press = await W.substituteExercise(user.id, workoutId, log.id, exId.get("overhead-press")!, "no log today");
    expect(press.exercise.slug).toBe("overhead-press");
    expect(press.originalExercise?.name).toBe("Log Clean and Press");
    expect(press.substitutionReason).toBe("no log today");
    expect(press.sets.map((s) => [s.setType, s.targetRepsMin, s.targetRepsMax])).toEqual(log.sets.map((s) => [s.setType, s.targetRepsMin, s.targetRepsMax]));
    expect(press.sets.every((s) => s.weightKg == null)).toBe(true); // no press history yet: the lifter picks
    expect(press.recommendation?.action).toBe("start");

    // Metres -> metres: the yoke's 15 m stays as the carry's target.
    const handles = await W.substituteExercise(user.id, workoutId, yoke.id, exId.get("farmers-carry")!);
    expect(handles.exercise.trackingType).toBe("distance");
    expect(handles.sets.map((s) => [s.distanceM, s.reps, s.weightKg])).toEqual([[15, null, null], [15, null, null], [15, null, null]]);
    expect(handles.prescription).toMatchObject({ sets: 3, distanceM: 15 });

    // Weight + reps -> metres: a stone set of 8 cannot be logged as a sandbag carry; the sets need a metres target.
    const bag = await W.substituteExercise(user.id, workoutId, stone.id, exId.get("sandbag-carry")!);
    expect(bag.exercise.trackingType).toBe("distance");
    expect(bag.sets).toHaveLength(stone.sets.length);
    expect(bag.sets.map((s) => [s.distanceM, s.targetRepsMin, s.targetRepsMax, s.reps, s.weightKg])).toEqual(stone.sets.map(() => [20, null, null, null, null]));
    expect(bag.prescription).toMatchObject({ distanceM: 20 });
    expect(bag.recommendation).toBeNull();

    // The program rows behind the swapped exercises still name the originals.
    const rows = await env.db.select().from(S.workoutExercises).where(eq(S.workoutExercises.workoutId, workoutId));
    const pdeOf = async (weId: string) => (await env.db.select().from(S.programDayExercises).where(eq(S.programDayExercises.id, rows.find((r) => r.id === weId)!.programDayExerciseId!)))[0];
    expect((await pdeOf(log.id)).exerciseId).toBe(exId.get("log-press"));
    expect((await pdeOf(yoke.id)).exerciseId).toBe(exId.get("yoke-walk"));
    expect((await pdeOf(stone.id)).exerciseId).toBe(exId.get("atlas-stone"));

    // Log the day: the press with a load, the carries in metres, finish.
    const fresh = (await W.getWorkoutState(user.id, workoutId))!;
    const ops = acceptAll(workoutId, fresh.exercises, at(SAT, "10:00"), (slug) => ({ startKg: CATALOGUE_START_KG[slug], distanceM: slug === "sandbag-carry" ? 25 : undefined }));
    const res = await W.applyOps(user.id, ops);
    expect(res.rejected).toEqual([]);
    const summary = await W.finishWorkout(user.id, workoutId, { now: at(SAT, "11:00") });
    expect(summary.lifts.map((l) => l.slug)).toEqual(["overhead-press", "farmers-carry", "farmers-carry", "sandbag-carry", "sandbag-carry"].filter((s, i, a) => a.indexOf(s) === i));
    const H = await import("@/server/services/history");
    const detail = (await H.workoutDetail(user.id, workoutId))!;
    expect(detail.exercises.map((e) => [e.exercise.slug, e.originalExercise?.slug ?? null])).toEqual([
      ["overhead-press", "log-press"],
      ["farmers-carry", "yoke-walk"],
      ["farmers-carry", null],
      ["sandbag-carry", "atlas-stone"],
      ["sandbag-carry", null],
    ]);
    const E = await import("@/server/services/exercise-history");
    expect(await E.exerciseSessions(user.id, exId.get("log-press")!)).toHaveLength(0);
    expect(await E.exerciseSessions(user.id, exId.get("atlas-stone")!)).toHaveLength(0);
    expect((await E.exerciseSessions(user.id, exId.get("overhead-press")!))[0].sets.filter((s) => s.setType !== "warmup")).toHaveLength(4);
    const carries = await H.exerciseLog(user.id, exId.get("sandbag-carry")!, "epley");
    // acceptAll logs every sandbag-carry row at 25 m: the swapped stone sets and the day's own carry sets.
    expect(carries[0].totalDistanceM).toBe(25 * (stone.sets.length + fresh.exercises[4].sets.length));
    // E-15: the per-session history carries the metres, so the history sheet can print them.
    expect((await E.exerciseSessions(user.id, exId.get("sandbag-carry")!))[0].sets.every((s) => s.distanceM === 25)).toBe(true);
    const prs = await env.db.select().from(S.personalRecords).where(and(eq(S.personalRecords.userId, user.id), eq(S.personalRecords.workoutId, workoutId)));
    expect(new Set(prs.map((p) => p.exerciseId))).toEqual(new Set([exId.get("overhead-press")!]));

    // Next week's events day shows the originals again, with no "previous" for the never-done log or stone,
    // and the press's previous from this session.
    setClock("2026-06-13");
    const next = uid();
    await W.startWorkout(user.id, { workoutId: next, kind: "program", enrollmentId, weekNumber: 2, dayNumber: 4 }, { now: at("2026-06-13", "10:00") });
    const nextState = (await W.getWorkoutState(user.id, next))!;
    expect(nextState.exercises.map((e) => e.exercise.slug)).toEqual(["log-press", "yoke-walk", "farmers-carry", "atlas-stone", "sandbag-carry"]);
    expect(nextState.exercises[0].previous).toBeNull();
    expect(nextState.exercises[3].previous).toBeNull();
    expect(nextState.exercises[2].previous?.sets.map((s) => s.distanceM)).toEqual([15, 15, 15, 20, 20, 20]);
    await W.discardWorkout(user.id, next);
  });

  it("refuses a substitution once a set is logged, and a swap to the same exercise is a no-op", async () => {
    const W = await import("@/server/services/workouts");
    const workoutId = uid();
    await W.startWorkout(user.id, { workoutId, kind: "program", enrollmentId, weekNumber: 1, dayNumber: 1 }, { now: at("2026-06-01", "17:00") });
    const state = (await W.getWorkoutState(user.id, workoutId))!;
    const fs = state.exercises[0];
    expect((await W.substituteExercise(user.id, workoutId, fs.id, fs.exercise.id)).exercise.id).toBe(fs.exercise.id);
    await W.applyOps(user.id, acceptAll(workoutId, [fs], at("2026-06-01", "17:00"), () => ({ startKg: 100 })).slice(0, 1));
    await expect(W.substituteExercise(user.id, workoutId, fs.id, exId.get("back-squat")!)).rejects.toMatchObject({ code: "invalid" });
    await W.discardWorkout(user.id, workoutId);
  });
});

describe("data integrity after all of the above", () => {
  it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
    expect(await integrityViolations()).toEqual([]);
  });
});
