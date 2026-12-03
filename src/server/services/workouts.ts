/**
 * Workout engine (server side).
 *
 * - startWorkout: idempotent on a client-generated workout ID; materialises the program
 *   day into workout_exercises + pre-filled workout_sets using the progression engine.
 * - applyOps: idempotent, ownership-checked, last-write-wins replay of the client's
 *   offline outbox (set upserts, deletes, exercise edits).
 * - finishWorkout: computes totals, detects PRs, writes activity/notifications,
 *   and reports program progress. Re-finishing returns the stored summary.
 */
import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  activityEvents,
  exercises,
  milestones,
  notifications,
  personalRecords,
  programEnrollments,
  programs,
  workoutExercises,
  workoutSets,
  workouts,
  workoutShares,
} from "@/server/db/schema";
import { HISTORY_DEPTH, recommend, incrementFor, percentRecommendation, roundToIncrement, type Exposure, type Recommendation } from "@/domain/progression";
import { estimateOneRm } from "@/domain/one-rm";
import { celebratable, detectRecords, RECORD_LABELS, type Bests } from "@/domain/records";
import { muscleFamilies, sessionTotals, setVolume } from "@/domain/summary";
import { addDays, dateInTz, todayInTz } from "@/domain/dates";
import { buildSchedule, dateForSlot, nextOpenSlot, slotForDate, slotKey } from "@/domain/schedule";
import { formatVolume, formatWeight } from "@/domain/units";
import { newId } from "@/server/auth/tokens";
import { getSettings, type ResolvedSettings } from "./settings";
import { currentBests, recentExposures } from "./exercise-history";
import { findDay, loadDays, prescriptionFor, thumbnails, toExerciseSummary, type DayExercise } from "./program-content";
import { headlineRecords } from "./history";
import type {
  CompletionSummary,
  PreviousExposure,
  SetState,
  SyncOp,
  SyncResult,
  WorkoutExerciseState,
  WorkoutState,
} from "@/lib/workout-types";

export class WorkoutError extends Error {
  constructor(
    public code: "not_found" | "invalid" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "WorkoutError";
  }
}

/* ------------------------------------------------------------------ */
/* Recommendations                                                     */
/* ------------------------------------------------------------------ */

type Ctx = {
  settings: ResolvedSettings;
  history: Map<string, Exposure[]>;
  bests: Map<string, Bests>;
};

async function loadContext(userId: string, exerciseIds: string[], excludeWorkoutId?: string): Promise<Ctx> {
  const [settings, history, bests] = await Promise.all([
    getSettings(userId),
    recentExposures(userId, exerciseIds, HISTORY_DEPTH, excludeWorkoutId),
    currentBests(userId, exerciseIds),
  ]);
  return { settings, history, bests };
}

function recommendationFor(
  ctx: Ctx,
  ex: { id: string; equipment: string; bodyRegion: string; trackingType: string },
  prescription: { sets: number; repsMin: number; repsMax: number; targetRir: number | null } | null,
  programSets?: { setType: string; targetPercent1rm: number | null; targetRepsMin: number | null; targetRepsMax: number | null }[],
): Recommendation | null {
  if (ex.trackingType !== "weight_reps" || !prescription) return null;
  const prefs = ctx.settings.progressionPrefs;
  const pct = programSets
    ? percentRecommendation(programSets, ctx.bests.get(ex.id)?.est_1rm ?? null, { units: ctx.settings.units, increment: incrementFor(ex, prefs) }, ctx.history.get(ex.id) ?? [])
    : null;
  if (pct) return pct;
  return recommend(prescription, ctx.history.get(ex.id) ?? [], {
    units: ctx.settings.units,
    increment: incrementFor(ex, prefs),
    style: prefs.style,
    formula: ctx.settings.oneRmFormula,
    stallExposures: 3,
    deloadPercent: 10,
  }, ctx.bests.get(ex.id)?.est_1rm ?? null);
}

function previousFor(ctx: Ctx, exerciseId: string, rec?: Recommendation | null): PreviousExposure | null {
  // "Previous" is the session the recommendation built on (after a deload that is the last heavy
  // week, on a light day the last heavy day), so the card and the suggestion never disagree (S-25).
  // Without a recommendation: the last session in which the lift was actually done.
  const done = (ctx.history.get(exerciseId) ?? []).filter((e) => e.sets.some((s) => s.completed));
  const last = (rec?.previous ? done.find((e) => e.date === rec.previous!.date) : undefined) ?? done[0];
  if (!last) return null;
  return {
    date: last.date,
    sets: last.sets
      .filter((s) => s.completed)
      .map((s) => ({
        weightKg: s.weightKg,
        reps: s.reps,
        rir: s.rir ?? null,
        setType: s.setType ?? "working",
        // Timed holds, carries and intervals: what was done is the seconds, metres or calories.
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        calories: s.calories ?? null,
      })),
  };
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

export type StartInput =
  | { workoutId: string; kind: "program"; enrollmentId: string; weekNumber: number; dayNumber: number }
  | { workoutId: string; kind: "empty"; name?: string };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The user's live workout, if any. Read inside the caller's transaction so two starts cannot both miss it. */
async function liveWorkoutId(q: Tx | typeof db, userId: string): Promise<string | null> {
  const live = (
    await q
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "in_progress"), isNull(workouts.deletedAt)))
      .limit(1)
  )[0];
  return live?.id ?? null;
}

export async function startWorkout(userId: string, input: StartInput, opts: { now?: number } = {}): Promise<string> {
  // Idempotency: the same client ID never creates two workouts.
  const existing = (await db.select().from(workouts).where(eq(workouts.id, input.workoutId)).limit(1))[0];
  if (existing) {
    // Another user's id: answer as if it did not exist, so ids cannot be probed (X-6).
    if (existing.userId !== userId) throw new WorkoutError("not_found", "Workout not found.");
    return existing.id;
  }

  // One live workout at a time keeps "resume" unambiguous.
  const live = await liveWorkoutId(db, userId);
  if (live) return live;

  const now = opts.now ?? Date.now();
  const settings = await getSettings(userId);

  if (input.kind === "empty") {
    // Write transactions take the database lock up front (BEGIN IMMEDIATE), so the re-check
    // and the insert are atomic: a double tap or a retry cannot open a second live workout.
    return db.transaction(async (tx) => {
      const raced = await liveWorkoutId(tx, userId);
      if (raced) return raced;
      await tx.insert(workouts).values({
        id: input.workoutId,
        userId,
        name: input.name?.trim() || "Open session",
        status: "in_progress",
        startedAt: new Date(now),
      });
      return input.workoutId;
    });
  }

  const enrollment = (
    await db
      .select()
      .from(programEnrollments)
      .where(and(eq(programEnrollments.id, input.enrollmentId), eq(programEnrollments.userId, userId)))
      .limit(1)
  )[0];
  if (!enrollment) throw new WorkoutError("not_found", "Program enrollment not found.");
  const dayId = await findDay(enrollment.programId, input.weekNumber, input.dayNumber);
  if (!dayId) throw new WorkoutError("not_found", "That training day does not exist in this program.");
  const day = (await loadDays([dayId])).get(dayId)!;
  const ctx = await loadContext(userId, day.exercises.map((e) => e.exercise.id));
  const schedule = buildSchedule({
    startDate: enrollment.startDate,
    trainingWeekdays: enrollment.trainingWeekdays,
    durationWeeks: (await db.select({ d: programs.durationWeeks }).from(programs).where(eq(programs.id, enrollment.programId)))[0]?.d ?? 12,
    weekStartsOn: settings.weekStartsOn,
  });

  return db.transaction(async (tx) => {
    const raced = await liveWorkoutId(tx, userId);
    if (raced) return raced;
    await tx.insert(workouts).values({
      id: input.workoutId,
      userId,
      enrollmentId: enrollment.id,
      programDayId: day.id,
      weekNumber: day.weekNumber,
      dayNumber: day.dayNumber,
      scheduledDate: dateForSlot(schedule, day.weekNumber, day.dayNumber),
      name: day.name,
      status: "in_progress",
      startedAt: new Date(now),
      muscleGroups: null,
    });
    for (const dex of day.exercises) {
      const weId = newId();
      await tx.insert(workoutExercises).values({
        id: weId,
        workoutId: input.workoutId,
        userId,
        exerciseId: dex.exercise.id,
        programDayExerciseId: dex.id,
        position: dex.position,
        groupKey: dex.groupKey,
        groupType: dex.groupType,
        restSec: dex.restSec,
        tempo: dex.tempo,
        technique: dex.technique,
        techniqueConfig: dex.techniqueConfig,
        status: "pending",
        clientUpdatedAt: null, // server-created: any client edit wins
      });
      const rows = materialiseSets(ctx, dex);
      if (rows.length) {
        await tx.insert(workoutSets).values(
          rows.map((r) => ({
            ...r,
            workoutId: input.workoutId,
            workoutExerciseId: weId,
            userId,
            exerciseId: dex.exercise.id,
            clientUpdatedAt: null, // server-created: any client edit wins
          })),
        );
      }
    }
    return input.workoutId;
  });
}

/** Turn prescribed sets into pre-filled, not-yet-completed workout sets. */
function materialiseSets(ctx: Ctx, dex: Pick<DayExercise, "sets" | "exercise">) {
  const rec = recommendationFor(ctx, dex.exercise, prescriptionFor(dex.sets), dex.sets);
  const workingWeight = rec?.weightKg ?? null;
  const units = ctx.settings.units;
  const step = incrementFor(dex.exercise, ctx.settings.progressionPrefs);
  const plate = (kg: number) => roundToIncrement(kg, units, step);
  return dex.sets.map((s, i) => {
    let weight = workingWeight;
    if (s.setType === "warmup" && workingWeight) weight = plate(workingWeight * (i === 0 ? 0.5 : 0.7));
    if (s.setType === "backoff" && workingWeight) weight = plate(workingWeight * 0.85);
    if (s.targetPercent1rm && ctx.bests.get(dex.exercise.id)?.est_1rm) {
      weight = plate((ctx.bests.get(dex.exercise.id)!.est_1rm! * s.targetPercent1rm) / 100);
    }
    const repsTarget =
      s.setType === "warmup"
        ? s.targetRepsMax ?? s.targetRepsMin
        : rec && s.setType !== "amrap"
          ? Math.min(Math.max(rec.reps, s.targetRepsMin ?? rec.reps), s.targetRepsMax ?? rec.reps)
          : s.targetRepsMax ?? s.targetRepsMin;
    return {
      id: newId(),
      position: s.setNumber,
      setType: s.setType,
      weightKg: weight,
      reps: repsTarget ?? null,
      durationSec: s.targetDurationSec,
      distanceM: s.targetDistanceM,
      targetRepsMin: s.targetRepsMin,
      targetRepsMax: s.targetRepsMax,
      targetWeightKg: weight,
      targetRir: s.targetRir,
      isCompleted: false,
    };
  });
}


/* ------------------------------------------------------------------ */
/* Read state                                                          */
/* ------------------------------------------------------------------ */

export async function getWorkoutState(userId: string, workoutId: string): Promise<WorkoutState | null> {
  const w = (
    await db
      .select()
      .from(workouts)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId), isNull(workouts.deletedAt)))
      .limit(1)
  )[0];
  if (!w) return null;

  const wes = await db
    .select({ we: workoutExercises, ex: exercises })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(eq(workoutExercises.workoutId, w.id), eq(workoutExercises.userId, userId), isNull(workoutExercises.deletedAt)))
    .orderBy(asc(workoutExercises.position));
  const sets = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutId, w.id), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)))
    .orderBy(asc(workoutSets.position));

  const exerciseIds = [...new Set(wes.map((r) => r.ex.id))];
  const originalIds = wes.map((r) => r.we.originalExerciseId).filter((x): x is string => !!x);
  const [ctx, thumbs, originals] = await Promise.all([
    loadContext(userId, exerciseIds, w.id),
    thumbnails(exerciseIds),
    originalIds.length
      ? db.select({ id: exercises.id, name: exercises.name }).from(exercises).where(inArray(exercises.id, originalIds))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);

  // Prescription notes from the program (read-only context)
  const pdeIds = wes.map((r) => r.we.programDayExerciseId).filter((x): x is string => !!x);
  const pdeRows = pdeIds.length
    ? await db.query.programDayExercises.findMany({
        where: (t, { inArray: inA }) => inA(t.id, pdeIds),
      })
    : [];
  const pdeSets = pdeIds.length
    ? await db.query.programDaySets.findMany({ where: (t, { inArray: inA }) => inA(t.dayExerciseId, pdeIds) })
    : [];

  let program: WorkoutState["program"] = null;
  if (w.enrollmentId) {
    const p = (
      await db
        .select({ name: programs.name, slug: programs.slug })
        .from(programEnrollments)
        .innerJoin(programs, eq(programs.id, programEnrollments.programId))
        .where(and(eq(programEnrollments.id, w.enrollmentId), eq(programEnrollments.userId, userId)))
        .limit(1)
    )[0];
    if (p) program = { ...p, weekNumber: w.weekNumber, dayNumber: w.dayNumber };
  }

  const exerciseStates: WorkoutExerciseState[] = wes.map(({ we, ex }) => {
    const pde = pdeRows.find((p) => p.id === we.programDayExerciseId);
    // A substituted row reads its prescription from its own sets: the program's rows describe the original lift.
    const own = sets.filter((s) => s.workoutExerciseId === we.id);
    const prescription = pde && !we.originalExerciseId ? prescriptionFor(pdeSets.filter((s) => s.dayExerciseId === pde.id)) : inferPrescription(own);
    const recommendation = recommendationFor(ctx, ex, prescription, pde && !we.originalExerciseId ? pdeSets.filter((ps) => ps.dayExerciseId === pde.id) : undefined);
    return {
      id: we.id,
      exercise: toExerciseSummary(ex, thumbs.get(ex.id)),
      originalExercise: we.originalExerciseId ? originals.find((o) => o.id === we.originalExerciseId) ?? null : null,
      substitutionReason: we.substitutionReason,
      position: we.position,
      groupKey: we.groupKey,
      groupType: we.groupType,
      restSec: we.restSec,
      tempo: we.tempo,
      technique: we.technique,
      techniqueConfig: we.techniqueConfig,
      notes: we.notes,
      programNotes: pde?.notes ?? null,
      status: we.status,
      prescription,
      recommendation,
      previous: previousFor(ctx, ex.id, recommendation),
      bests: ctx.bests.get(ex.id) ?? {},
      sets: sets.filter((s) => s.workoutExerciseId === we.id).map(toSetState),
      clientUpdatedAt: we.clientUpdatedAt?.getTime() ?? we.updatedAt.getTime(),
      instructions: (ex.instructions ?? []).slice(0, 3),
      primaryMuscles: ex.primaryMuscles ?? [],
      secondaryMuscles: ex.secondaryMuscles ?? [],
    };
  });

  return {
    id: w.id,
    name: w.name,
    status: w.status,
    startedAt: w.startedAt.getTime(),
    completedAt: w.completedAt?.getTime() ?? null,
    notes: w.notes,
    program,
    settings: {
      units: ctx.settings.units,
      effortScale: ctx.settings.effortScale,
      restTimerDefaultSec: ctx.settings.restTimerDefaultSec,
      restTimerAutoStart: ctx.settings.restTimerAutoStart,
      restTimerSound: ctx.settings.restTimerSound,
      oneRmFormula: ctx.settings.oneRmFormula,
    },
    exercises: exerciseStates,
    serverVersion: w.updatedAt.getTime(),
  };
}

function inferPrescription(sets: (typeof workoutSets.$inferSelect)[]) {
  const working = sets.filter((s) => s.setType !== "warmup");
  if (!working.length) return { sets: 3, repsMin: 8, repsMax: 12, targetRir: 2, durationSec: null, distanceM: null };
  const min = Math.min(...working.map((s) => s.targetRepsMin ?? s.reps ?? 8));
  const max = Math.max(...working.map((s) => s.targetRepsMax ?? s.reps ?? 12));
  const measured = working.every((s) => s.targetRepsMin == null && s.reps == null);
  const durations = working.map((s) => s.durationSec).filter((x): x is number => x != null);
  const distances = working.map((s) => s.distanceM).filter((x): x is number => x != null);
  return {
    sets: working.length,
    repsMin: min,
    repsMax: max,
    targetRir: working[0].targetRir ?? 2,
    durationSec: measured && durations.length ? Math.max(...durations) : null,
    distanceM: measured && distances.length ? Math.max(...distances) : null,
  };
}

function toSetState(s: typeof workoutSets.$inferSelect): SetState {
  return {
    id: s.id,
    position: s.position,
    setType: s.setType,
    parentSetId: s.parentSetId,
    weightKg: s.weightKg,
    reps: s.reps,
    rir: s.rir,
    rpe: s.rpe,
    durationSec: s.durationSec,
    distanceM: s.distanceM,
    calories: s.calories,
    note: s.note,
    targetRepsMin: s.targetRepsMin,
    targetRepsMax: s.targetRepsMax,
    targetWeightKg: s.targetWeightKg,
    targetRir: s.targetRir,
    isCompleted: s.isCompleted,
    completedAt: s.completedAt?.getTime() ?? null,
    clientUpdatedAt: s.clientUpdatedAt?.getTime() ?? s.updatedAt.getTime(),
  };
}

export async function getActiveWorkoutId(userId: string): Promise<string | null> {
  const row = (
    await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "in_progress"), isNull(workouts.deletedAt)))
      .orderBy(desc(workouts.startedAt))
      .limit(1)
  )[0];
  return row?.id ?? null;
}

/** The open workout for the resume bar and the Workout tab: id, name and when it started. */
export async function getActiveWorkout(userId: string): Promise<{ id: string; name: string; startedAt: Date } | null> {
  const row = (
    await db
      .select({ id: workouts.id, name: workouts.name, startedAt: workouts.startedAt })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "in_progress"), isNull(workouts.deletedAt)))
      .orderBy(desc(workouts.startedAt))
      .limit(1)
  )[0];
  return row ?? null;
}

/* ------------------------------------------------------------------ */
/* Sync (autosave)                                                     */
/* ------------------------------------------------------------------ */

/** A set value is refused, not clamped, when it is not a finite number inside the schema's range (S-21). */
class InvalidValue extends Error {}
const num = (v: unknown, min: number, max: number, what: string): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new InvalidValue(`${what} must be a number between ${min} and ${max}.`);
  }
  return n;
};

/** The fields of a set.upsert, validated together so one bad value refuses the whole op before anything is written. */
function setValues(s: SetState) {
  const weightKg = num(s.weightKg, 0, 1000, "Weight (kg)");
  const rawReps = num(s.reps, 0, 1000, "Reps");
  return {
    weightKg,
    // Reps are whole numbers; derive volume and e1RM from the value that is stored.
    reps: rawReps == null ? null : Math.round(rawReps),
    position: num(s.position, 0, 500, "Set position") ?? 0,
    rir: num(s.rir, 0, 10, "Effort (reps in reserve)"),
    rpe: num(s.rpe, 1, 10, "Effort (RPE)"),
    durationSec: num(s.durationSec, 0, 86_400, "Seconds"),
    distanceM: num(s.distanceM, 0, 1_000_000, "Metres"),
    calories: num(s.calories, 0, 10_000, "Calories"),
    targetRepsMin: num(s.targetRepsMin, 0, 1000, "Target reps"),
    targetRepsMax: num(s.targetRepsMax, 0, 1000, "Target reps"),
    targetWeightKg: num(s.targetWeightKg, 0, 1000, "Target weight (kg)"),
    targetRir: num(s.targetRir, 0, 10, "Target effort"),
  };
}

export async function applyOps(userId: string, ops: SyncOp[]): Promise<SyncResult> {
  const result: SyncResult = { applied: [], rejected: [] };
  if (!ops.length) return result;

  const workoutIds = [...new Set(ops.map((o) => o.workoutId))];
  const owned = await db
    .select({ id: workouts.id, status: workouts.status })
    .from(workouts)
    .where(and(inArray(workouts.id, workoutIds), eq(workouts.userId, userId), isNull(workouts.deletedAt)));
  const ownedIds = new Map(owned.map((w) => [w.id, w.status]));
  const settings = await getSettings(userId);
  const touched = new Set<string>();
  // Lifts whose sets changed in an already-finished workout: their records are rebuilt afterwards (S-20).
  const touchedLifts = new Map<string, Set<string>>();
  const touchLift = (workoutId: string, exerciseId: string) => {
    if (ownedIds.get(workoutId) !== "completed") return;
    (touchedLifts.get(workoutId) ?? touchedLifts.set(workoutId, new Set()).get(workoutId)!).add(exerciseId);
  };

  await db.transaction(async (tx) => {
    for (const op of ops) {
      const status = ownedIds.get(op.workoutId);
      if (!status) {
        // Unknown, someone else's or a discarded workout (discarding also soft-deletes it, so the
        // ownership query leaves it out): identical response so IDs cannot be probed (S-23).
        result.rejected.push({ opId: op.opId, reason: "not_found" });
        continue;
      }
      const ts = new Date(Math.min(op.ts, Date.now() + 60_000));

      if (op.type === "set.upsert") {
        const we = (
          await tx
            .select({ id: workoutExercises.id, exerciseId: workoutExercises.exerciseId })
            .from(workoutExercises)
            .where(
              and(
                eq(workoutExercises.id, op.workoutExerciseId),
                eq(workoutExercises.workoutId, op.workoutId),
                eq(workoutExercises.userId, userId),
                // A removed exercise takes no more sets; otherwise a late upsert would revive one.
                isNull(workoutExercises.deletedAt),
              ),
            )
            .limit(1)
        )[0];
        if (!we) {
          result.rejected.push({ opId: op.opId, reason: "exercise_not_found" });
          continue;
        }
        const s = op.set;
        const existing = (await tx.select().from(workoutSets).where(eq(workoutSets.id, s.id)).limit(1))[0];
        // A set id is bound to the workout and exercise it was created in. Anyone else's set, or
        // one of the user's own sets from another workout, must not be rewritten through this op.
        if (existing && (existing.userId !== userId || existing.workoutId !== op.workoutId || existing.workoutExerciseId !== we.id)) {
          result.rejected.push({ opId: op.opId, reason: "not_found" });
          continue;
        }
        if (existing?.clientUpdatedAt && existing.clientUpdatedAt.getTime() > ts.getTime()) {
          // Stale replay: a newer write already landed. Acknowledge so the client drops it.
          result.applied.push(op.opId);
          continue;
        }
        let checked: ReturnType<typeof setValues>;
        try {
          checked = setValues(s);
        } catch (e) {
          if (!(e instanceof InvalidValue)) throw e;
          result.rejected.push({ opId: op.opId, reason: "invalid", message: e.message });
          continue;
        }
        const { weightKg, reps } = checked;
        const completed = !!s.isCompleted;
        const values = {
          ...checked,
          setType: SET_TYPES.has(s.setType) ? s.setType : "working",
          parentSetId: typeof s.parentSetId === "string" ? s.parentSetId : null,
          note: typeof s.note === "string" ? s.note.slice(0, 500) : null,
          isCompleted: completed,
          completedAt: completed ? new Date(s.completedAt ?? ts.getTime()) : null,
          estOneRmKg: completed && s.setType !== "warmup" ? estimateOneRm(weightKg, reps, settings.oneRmFormula) : null,
          volumeKg: setVolume({ weightKg, reps, completed, setType: s.setType }),
          clientUpdatedAt: ts,
          updatedAt: new Date(),
          deletedAt: null,
        };
        if (existing) {
          await tx.update(workoutSets).set(values).where(eq(workoutSets.id, s.id));
        } else {
          await tx.insert(workoutSets).values({
            id: s.id,
            workoutId: op.workoutId,
            workoutExerciseId: we.id,
            userId,
            exerciseId: we.exerciseId,
            ...values,
          });
        }
        if (completed) {
          await tx
            .update(workoutExercises)
            .set({ status: "active", updatedAt: new Date() })
            .where(and(eq(workoutExercises.id, we.id), eq(workoutExercises.status, "pending")));
        }
        touchLift(op.workoutId, we.exerciseId);
      } else if (op.type === "set.delete") {
        const target = (
          await tx
            .select({ id: workoutSets.id, clientUpdatedAt: workoutSets.clientUpdatedAt, exerciseId: workoutSets.exerciseId })
            .from(workoutSets)
            .where(and(eq(workoutSets.id, op.setId), eq(workoutSets.userId, userId), eq(workoutSets.workoutId, op.workoutId)))
            .limit(1)
        )[0];
        if (!target) {
          result.rejected.push({ opId: op.opId, reason: "not_found" });
          continue;
        }
        if (target.clientUpdatedAt && target.clientUpdatedAt.getTime() > ts.getTime()) {
          // Stale delete: a newer edit of the set already landed. Acknowledge and keep the set.
          result.applied.push(op.opId);
          continue;
        }
        // Drop / myo / rest-pause mini-sets belong to their parent and go with it.
        await tx
          .update(workoutSets)
          .set({ deletedAt: ts, updatedAt: new Date(), clientUpdatedAt: ts })
          .where(
            and(
              eq(workoutSets.userId, userId),
              eq(workoutSets.workoutId, op.workoutId),
              or(eq(workoutSets.id, op.setId), eq(workoutSets.parentSetId, op.setId)),
            ),
          );
        touchLift(op.workoutId, target.exerciseId);
      } else if (op.type === "exercise.update") {
        const current = (
          await tx
            .select({ clientUpdatedAt: workoutExercises.clientUpdatedAt })
            .from(workoutExercises)
            .where(and(eq(workoutExercises.id, op.workoutExerciseId), eq(workoutExercises.userId, userId), eq(workoutExercises.workoutId, op.workoutId)))
            .limit(1)
        )[0];
        if (!current) {
          result.rejected.push({ opId: op.opId, reason: "exercise_not_found" });
          continue;
        }
        if (current.clientUpdatedAt && current.clientUpdatedAt.getTime() > ts.getTime()) {
          // Stale replay (same last-write-wins rule as sets).
          result.applied.push(op.opId);
          continue;
        }
        const patch: Partial<typeof workoutExercises.$inferInsert> = { updatedAt: new Date(), clientUpdatedAt: ts };
        try {
          if ("notes" in op.patch) patch.notes = op.patch.notes ? String(op.patch.notes).slice(0, 1000) : null;
          if (op.patch.status && ["pending", "active", "done", "skipped"].includes(op.patch.status)) patch.status = op.patch.status;
          if (op.patch.position != null) patch.position = Math.round(num(op.patch.position, 0, 500, "Exercise position") ?? 0);
          if ("restSec" in op.patch) patch.restSec = num(op.patch.restSec, 0, 1800, "Rest (seconds)");
        } catch (e) {
          if (!(e instanceof InvalidValue)) throw e;
          result.rejected.push({ opId: op.opId, reason: "invalid", message: e.message });
          continue;
        }
        await tx
          .update(workoutExercises)
          .set(patch)
          .where(
            and(
              eq(workoutExercises.id, op.workoutExerciseId),
              eq(workoutExercises.userId, userId),
              eq(workoutExercises.workoutId, op.workoutId),
            ),
          );
      } else if (op.type === "exercise.delete") {
        const removed = await tx
          .update(workoutExercises)
          .set({ deletedAt: ts, updatedAt: new Date() })
          .where(
            and(
              eq(workoutExercises.id, op.workoutExerciseId),
              eq(workoutExercises.userId, userId),
              eq(workoutExercises.workoutId, op.workoutId),
            ),
          )
          .returning({ id: workoutExercises.id, exerciseId: workoutExercises.exerciseId });
        if (!removed.length) {
          result.rejected.push({ opId: op.opId, reason: "exercise_not_found" });
          continue;
        }
        touchLift(op.workoutId, removed[0].exerciseId);
        // Its sets leave with it; otherwise they would still count in totals, history and progression.
        await tx
          .update(workoutSets)
          .set({ deletedAt: ts, updatedAt: new Date() })
          .where(
            and(
              eq(workoutSets.workoutExerciseId, op.workoutExerciseId),
              eq(workoutSets.userId, userId),
              eq(workoutSets.workoutId, op.workoutId),
              isNull(workoutSets.deletedAt),
            ),
          );
      } else if (op.type === "workout.update") {
        const patch: Partial<typeof workouts.$inferInsert> = { updatedAt: new Date() };
        if ("notes" in op.patch) patch.notes = op.patch.notes ? String(op.patch.notes).slice(0, 2000) : null;
        if (op.patch.name) patch.name = String(op.patch.name).slice(0, 120);
        await tx.update(workouts).set(patch).where(and(eq(workouts.id, op.workoutId), eq(workouts.userId, userId)));
      } else {
        result.rejected.push({ opId: (op as SyncOp).opId, reason: "unknown_op" });
        continue;
      }
      touched.add(op.workoutId);
      result.applied.push(op.opId);
    }
  });

  // Edits to an already-finished workout keep its summary numbers honest, and its lifts' records
  // true: a lowered set gives its PR back, a raised one may earn it (S-20). Rebuilt the same way a
  // deleted workout is, with no new activity or notification.
  for (const id of touched) {
    if (ownedIds.get(id) !== "completed") continue;
    await recomputeTotals(userId, id);
    const lifts = touchedLifts.get(id);
    if (lifts?.size) await db.transaction((tx) => rebuildRecords(tx, userId, [...lifts], settings, [id]));
  }
  return result;
}

const SET_TYPES = new Set(["warmup", "working", "top", "backoff", "drop", "amrap", "failure", "myo", "rest_pause"]);

/* ------------------------------------------------------------------ */
/* Structural edits (online)                                           */
/* ------------------------------------------------------------------ */

async function assertOwnedWorkout(userId: string, workoutId: string) {
  const w = (
    await db
      .select()
      .from(workouts)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId), isNull(workouts.deletedAt)))
      .limit(1)
  )[0];
  if (!w) throw new WorkoutError("not_found", "Workout not found.");
  return w;
}

async function assertUsableExercise(userId: string, exerciseId: string) {
  const ex = (
    await db
      .select()
      .from(exercises)
      .where(and(eq(exercises.id, exerciseId), isNull(exercises.deletedAt)))
      .limit(1)
  )[0];
  if (!ex || (ex.ownerUserId && ex.ownerUserId !== userId)) throw new WorkoutError("not_found", "Exercise not found.");
  return ex;
}

/** Add an exercise to a workout (on-demand sessions or extra work). Idempotent on weId. */
export async function addExercise(
  userId: string,
  workoutId: string,
  input: { workoutExerciseId: string; exerciseId: string; sets?: number; groupKey?: string | null },
): Promise<WorkoutExerciseState> {
  await assertOwnedWorkout(userId, workoutId);
  const ex = await assertUsableExercise(userId, input.exerciseId);
  const existing = (await db.select().from(workoutExercises).where(eq(workoutExercises.id, input.workoutExerciseId)).limit(1))[0];
  if (!existing) {
    const ctx = await loadContext(userId, [ex.id], workoutId);
    const maxPos = (
      await db
        .select({ m: sql<number>`coalesce(max(${workoutExercises.position}), 0)` })
        .from(workoutExercises)
        .where(eq(workoutExercises.workoutId, workoutId))
    )[0].m;
    const nSets = Math.min(Math.max(input.sets ?? 3, 1), 10);
    // Measured work (timed holds, carries, machine intervals) has no rep target: the same defaults the seed uses.
    const measured = ex.trackingType === "duration" || ex.trackingType === "distance" || ex.trackingType === "calories";
    const defaultSets = Array.from({ length: nSets }, (_, i) => ({
      id: "",
      dayExerciseId: "",
      setNumber: i + 1,
      setType: "working" as const,
      targetRepsMin: measured ? null : 8,
      targetRepsMax: measured ? null : 12,
      targetRir: 2,
      targetRpe: null,
      targetPercent1rm: null,
      targetDurationSec: ex.trackingType === "duration" ? 45 : ex.trackingType === "calories" ? 30 : null,
      targetDistanceM: ex.trackingType === "distance" ? 20 : null,
      restSec: null,
    }));
    const rows = materialiseSets(ctx, { sets: defaultSets, exercise: toExerciseSummary(ex) });
    await db.transaction(async (tx) => {
      await tx.insert(workoutExercises).values({
        id: input.workoutExerciseId,
        workoutId,
        userId,
        exerciseId: ex.id,
        position: Number(maxPos) + 1,
        groupKey: input.groupKey ?? null,
        groupType: input.groupKey ? "superset" : "straight",
        restSec: null,
        status: "pending",
        clientUpdatedAt: null,
      });
      await tx.insert(workoutSets).values(
        rows.map((r) => ({ ...r, workoutId, workoutExerciseId: input.workoutExerciseId, userId, exerciseId: ex.id, clientUpdatedAt: null })),
      );
    });
  } else if (existing.userId !== userId) {
    throw new WorkoutError("not_found", "Exercise not found.");
  }
  const state = await getWorkoutState(userId, workoutId);
  return state!.exercises.find((e) => e.id === input.workoutExerciseId)!;
}

/** Set targets for a tracking type: how a measured exercise (or a rep-counted one) is logged. */
function measuredTargets(tracking: string) {
  const measured = tracking === "duration" || tracking === "distance" || tracking === "calories";
  return {
    targetRepsMin: measured ? null : 8,
    targetRepsMax: measured ? null : 12,
    durationSec: tracking === "duration" ? 45 : tracking === "calories" ? 30 : null,
    distanceM: tracking === "distance" ? 20 : null,
  };
}

/**
 * Swap the exercise for this session only. The program is untouched; the original is
 * kept on the row so history shows "Dumbbell Bench Press (for Barbell Bench Press)".
 * Completed sets stay attributed to the exercise they were performed on.
 */
export async function substituteExercise(
  userId: string,
  workoutId: string,
  workoutExerciseId: string,
  substituteId: string,
  reason?: string | null,
): Promise<WorkoutExerciseState> {
  await assertOwnedWorkout(userId, workoutId);
  const we = (
    await db
      .select()
      .from(workoutExercises)
      .where(and(eq(workoutExercises.id, workoutExerciseId), eq(workoutExercises.userId, userId), eq(workoutExercises.workoutId, workoutId)))
      .limit(1)
  )[0];
  if (!we) throw new WorkoutError("not_found", "Exercise not found.");
  const sub = await assertUsableExercise(userId, substituteId);
  if (sub.id === we.exerciseId) return (await getWorkoutState(userId, workoutId))!.exercises.find((e) => e.id === we.id)!;

  const done = await db
    .select({ id: workoutSets.id })
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutExerciseId, we.id), eq(workoutSets.isCompleted, true), isNull(workoutSets.deletedAt)));
  if (done.length) {
    throw new WorkoutError("invalid", "Sets are already logged for this exercise. Add the substitute as a new exercise instead.");
  }

  const ctx = await loadContext(userId, [sub.id], workoutId);
  const pending = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutExerciseId, we.id), isNull(workoutSets.deletedAt)))
    .orderBy(asc(workoutSets.position));
  const current = (await db.select({ trackingType: exercises.trackingType }).from(exercises).where(eq(exercises.id, we.exerciseId)).limit(1))[0];
  // A substitute logged differently (a sandbag carry for a stone, bike calories for a sled) needs
  // targets it can be logged in: metres, seconds or calories instead of reps, or reps instead of
  // those. Same defaults as an exercise added by hand. Same tracking keeps the sets as prescribed.
  const retarget = current && current.trackingType !== sub.trackingType ? measuredTargets(sub.trackingType) : null;
  const prescription = retarget ? { sets: Math.max(1, pending.filter((s) => s.setType !== "warmup").length), repsMin: 8, repsMax: 12, targetRir: 2 } : inferPrescription(pending);
  const rec = recommendationFor(ctx, sub, prescription);

  await db.transaction(async (tx) => {
    await tx
      .update(workoutExercises)
      .set({
        exerciseId: sub.id,
        originalExerciseId: we.originalExerciseId ?? we.exerciseId,
        substitutionReason: reason?.slice(0, 200) ?? null,
        updatedAt: new Date(),
        clientUpdatedAt: null,
      })
      .where(eq(workoutExercises.id, we.id));
    for (const s of pending) {
      const w = s.setType === "warmup" ? null : rec?.weightKg ?? null;
      const reps = retarget ? (retarget.targetRepsMax == null ? null : s.setType === "warmup" ? 8 : Math.min(Math.max(rec?.reps ?? retarget.targetRepsMax, retarget.targetRepsMin ?? 0), retarget.targetRepsMax)) : s.reps;
      await tx
        .update(workoutSets)
        .set({
          exerciseId: sub.id,
          weightKg: w,
          targetWeightKg: w,
          ...(retarget ? { ...retarget, reps, calories: null } : {}),
          updatedAt: new Date(),
          clientUpdatedAt: null,
        })
        .where(eq(workoutSets.id, s.id));
    }
  });
  return (await getWorkoutState(userId, workoutId))!.exercises.find((e) => e.id === we.id)!;
}

/* ------------------------------------------------------------------ */
/* Finish / discard                                                    */
/* ------------------------------------------------------------------ */

async function recomputeTotals(userId: string, workoutId: string) {
  const sets = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutId, workoutId), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)));
  const t = sessionTotals(sets.map((s) => ({ weightKg: s.weightKg, reps: s.reps, completed: s.isCompleted, setType: s.setType })));
  await db
    .update(workouts)
    .set({ totalVolumeKg: t.volumeKg, totalSets: t.sets, totalReps: t.reps, updatedAt: new Date() })
    .where(eq(workouts.id, workoutId));
  return t;
}

export async function finishWorkout(userId: string, workoutId: string, opts: { now?: number } = {}): Promise<CompletionSummary> {
  // A discarded workout is soft-deleted, so assertOwnedWorkout already answers "not found" (S-23).
  const w = await assertOwnedWorkout(userId, workoutId);
  if (w.status === "completed") return getCompletionSummary(userId, workoutId);

  const now = opts.now ?? Date.now();
  const settings = await getSettings(userId);
  const wes = await db
    .select({ we: workoutExercises, ex: exercises })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(eq(workoutExercises.workoutId, workoutId), eq(workoutExercises.userId, userId), isNull(workoutExercises.deletedAt)));
  const sets = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutId, workoutId), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)));
  const completedSets = sets.filter((s) => s.isCompleted);
  if (!completedSets.length) throw new WorkoutError("invalid", "Log at least one set before finishing, or discard the workout.");

  const exerciseIds = [...new Set(completedSets.map((s) => s.exerciseId))];
  const bests = await currentBests(userId, exerciseIds);
  const exById = new Map(wes.map((r) => [r.ex.id, r.ex]));
  // Substituted rows may hold sets of a different exercise than the row; fetch any missing
  const missing = exerciseIds.filter((id) => !exById.has(id));
  if (missing.length) for (const e of await db.select().from(exercises).where(inArray(exercises.id, missing))) exById.set(e.id, e);

  const totals = sessionTotals(completedSets.map((s) => ({ weightKg: s.weightKg, reps: s.reps, completed: true, setType: s.setType })));
  const families = muscleFamilies(
    exerciseIds.map((id) => ({
      primaryMuscles: exById.get(id)?.primaryMuscles ?? [],
      sets: completedSets.filter((s) => s.exerciseId === id && s.setType !== "warmup").length,
    })),
    3,
  );

  const recordRows: (typeof personalRecords.$inferInsert)[] = [];
  const celebrated: CompletionSummary["records"] = [];
  for (const exId of exerciseIds) {
    const ex = exById.get(exId)!;
    const detected = detectRecords(
      completedSets
        .filter((s) => s.exerciseId === exId)
        .map((s) => ({ id: s.id, weightKg: s.weightKg, reps: s.reps, completed: true, setType: s.setType })),
      bests.get(exId) ?? {},
      { formula: settings.oneRmFormula, trackingType: ex.trackingType },
    );
    for (const r of detected) {
      const setRow = r.setId ? completedSets.find((s) => s.id === r.setId) : null;
      recordRows.push({
        id: newId(),
        userId,
        exerciseId: exId,
        kind: r.kind,
        value: r.value,
        weightKg: r.weightKg,
        reps: r.reps,
        previousValue: r.previousValue,
        workoutId,
        setId: r.setId,
        achievedAt: setRow?.completedAt ?? new Date(now),
      });
    }
    for (const r of celebratable(detected)) {
      celebrated.push({
        exerciseId: exId,
        exerciseName: ex.name,
        exerciseSlug: ex.slug,
        kind: r.kind,
        label: RECORD_LABELS[r.kind],
        value: r.value,
        previousValue: r.previousValue,
        weightKg: r.weightKg,
        reps: r.reps,
      });
    }
  }

  const durationSec = Math.max(60, Math.round((now - w.startedAt.getTime()) / 1000));

  const written = await db.transaction(async (tx) => {
    // Re-check under the write lock: a second finish racing this one (double tap, retry)
    // must not insert the records and activity a second time.
    const fresh = (await tx.select({ status: workouts.status }).from(workouts).where(eq(workouts.id, workoutId)).limit(1))[0];
    if (!fresh || fresh.status !== "in_progress") return false;
    await tx
      .update(workouts)
      .set({
        status: "completed",
        completedAt: new Date(now),
        durationSec,
        totalVolumeKg: totals.volumeKg,
        totalSets: totals.sets,
        totalReps: totals.reps,
        prCount: celebrated.length,
        muscleGroups: families as never,
        updatedAt: new Date(),
      })
      .where(eq(workouts.id, workoutId));
    // Untouched exercises become "skipped"; touched ones "done".
    for (const { we } of wes) {
      const any = completedSets.some((s) => s.workoutExerciseId === we.id);
      if (we.status !== "skipped") {
        await tx.update(workoutExercises).set({ status: any ? "done" : "skipped" }).where(eq(workoutExercises.id, we.id));
      }
    }
    if (recordRows.length) await tx.insert(personalRecords).values(recordRows);
    await tx.insert(activityEvents).values({
      id: newId(),
      userId,
      kind: "workout_completed",
      title: `Completed ${w.name}`,
      detail: `${totals.sets} sets, ${formatVolume(totals.volumeKg, settings.units)}`,
      href: `/history/${workoutId}`,
      refId: workoutId,
      occurredAt: new Date(now),
    });
    if (celebrated.length) {
      // One feed entry per session keeps the activity list readable.
      const r = celebrated[0];
      await tx.insert(activityEvents).values({
        id: newId(),
        userId,
        kind: "personal_record",
        title: celebrated.length === 1 ? `New ${r.exerciseName} record` : `${celebrated.length} new personal records`,
        detail:
          celebrated.length === 1
            ? `${r.weightKg ? `${formatWeight(r.weightKg, settings.units)} × ` : ""}${r.reps} — ${r.label}`
            : celebrated.map((c) => c.exerciseName).slice(0, 3).join(", ") + (celebrated.length > 3 ? ` and ${celebrated.length - 3} more` : ""),
        href: celebrated.length === 1 ? `/exercises/${r.exerciseSlug}` : `/workout/${workoutId}/summary`,
        refId: workoutId,
        occurredAt: new Date(now + 1),
      });
    }
    if (celebrated.length && settings.notificationPrefs.personalRecords) {
      await tx.insert(notifications).values({
        id: newId(),
        userId,
        kind: "personal_record",
        title: celebrated.length === 1 ? `New personal record: ${celebrated[0].exerciseName}` : `${celebrated.length} new personal records`,
        // One sentence per record: the feed shows the body on one line, so a newline ran them together.
        body: celebrated.map((c) => `${c.exerciseName}: ${c.label.toLowerCase()}.`).join(" "),
        href: `/workout/${workoutId}/summary`,
      });
    }
    return true;
  });
  if (!written) return getCompletionSummary(userId, workoutId);

  await afterCompletion(userId, w, settings, now);
  await ensureShareSnapshot(userId, workoutId);
  return getCompletionSummary(userId, workoutId);
}

/** Program week/program completion, milestones. */
async function afterCompletion(userId: string, w: typeof workouts.$inferSelect, settings: ResolvedSettings, now: number) {
  // Milestones on total workout count
  const count = (
    await db
      .select({ n: sql<number>`count(*)` })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt)))
  )[0].n;
  for (const m of [1, 10, 25, 50, 100, 250, 500]) {
    if (Number(count) === m) {
      const inserted = await db
        .insert(milestones)
        .values({ id: newId(), userId, key: `workouts_${m}`, title: m === 1 ? "First workout logged" : `${m} workouts logged`, achievedAt: new Date(now) })
        .onConflictDoNothing()
        .returning();
      if (inserted.length) {
        await db.insert(activityEvents).values({ id: newId(), userId, kind: "milestone", title: inserted[0].title, occurredAt: new Date(now) });
      }
    }
  }

  if (!w.enrollmentId || w.weekNumber == null) return;
  const enr = (await db.select().from(programEnrollments).where(and(eq(programEnrollments.id, w.enrollmentId), eq(programEnrollments.userId, userId))).limit(1))[0];
  if (!enr) return;
  const prog = (await db.select().from(programs).where(eq(programs.id, enr.programId)).limit(1))[0];
  if (!prog) return;
  const done = await completedSlots(userId, enr.id);
  const weekDone = Array.from({ length: prog.daysPerWeek }, (_, i) => done.has(slotKey(w.weekNumber!, i + 1))).every(Boolean);
  const programDone = done.size >= prog.durationWeeks * prog.daysPerWeek;
  if (weekDone) {
    const already = (
      await db
        .select({ id: activityEvents.id })
        .from(activityEvents)
        .where(and(eq(activityEvents.userId, userId), eq(activityEvents.kind, "week_completed"), eq(activityEvents.refId, `${enr.id}:${w.weekNumber}`)))
        .limit(1)
    )[0];
    if (!already) {
      await db.insert(activityEvents).values({
        id: newId(),
        userId,
        kind: "week_completed",
        title: `Completed week ${w.weekNumber}`,
        detail: prog.name,
        href: `/programs/${prog.slug}`,
        refId: `${enr.id}:${w.weekNumber}`,
        occurredAt: new Date(now),
      });
      if (settings.notificationPrefs.programMilestones) {
        await db.insert(notifications).values({
          id: newId(),
          userId,
          kind: "program_milestone",
          title: `Week ${w.weekNumber} of ${prog.durationWeeks} complete`,
          body: `${prog.name}: every session this week is done.`,
          href: `/programs/${prog.slug}`,
        });
      }
    }
  }
  if (programDone && enr.status === "active") {
    await db.update(programEnrollments).set({ status: "completed", completedAt: new Date(now), updatedAt: new Date() }).where(eq(programEnrollments.id, enr.id));
    await db.insert(activityEvents).values({ id: newId(), userId, kind: "program_completed", title: `Finished ${prog.name}`, href: `/programs/${prog.slug}`, occurredAt: new Date(now) });
  }
}

export async function completedSlots(userId: string, enrollmentId: string): Promise<Set<string>> {
  const rows = await db
    .select({ w: workouts.weekNumber, d: workouts.dayNumber })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), eq(workouts.enrollmentId, enrollmentId), eq(workouts.status, "completed"), isNull(workouts.deletedAt)));
  return new Set(rows.filter((r) => r.w != null && r.d != null).map((r) => slotKey(r.w!, r.d!)));
}

export async function discardWorkout(userId: string, workoutId: string) {
  const w = await assertOwnedWorkout(userId, workoutId);
  if (w.status === "completed") throw new WorkoutError("invalid", "Finished workouts can be deleted from history instead.");
  await db.update(workouts).set({ status: "discarded", updatedAt: new Date(), deletedAt: new Date() }).where(eq(workouts.id, workoutId));
}

export async function deleteWorkout(userId: string, workoutId: string) {
  await assertOwnedWorkout(userId, workoutId);
  const settings = await getSettings(userId);
  const touched = await db
    .selectDistinct({ exerciseId: workoutSets.exerciseId })
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutId, workoutId), eq(workoutSets.userId, userId)));
  await db.transaction(async (tx) => {
    await tx.update(workouts).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(workouts.id, workoutId), eq(workouts.userId, userId)));
    // Records set in a deleted workout no longer count, and the sessions that remain may now
    // hold the best: rebuild the record history of every lift this workout touched.
    await tx.delete(personalRecords).where(and(eq(personalRecords.workoutId, workoutId), eq(personalRecords.userId, userId)));
    await rebuildRecords(tx, userId, touched.map((t) => t.exerciseId), settings);
  });
}

/**
 * Re-derive an exercise's records from the completed sessions that remain, oldest first,
 * exactly as finishWorkout would have detected them, and refresh prCount on the workouts
 * involved so summaries, history and the records screen keep agreeing.
 */
async function rebuildRecords(tx: Tx, userId: string, exerciseIds: string[], settings: ResolvedSettings, alsoWorkouts: string[] = []) {
  if (!exerciseIds.length) return;
  const exRows = await tx.select({ id: exercises.id, trackingType: exercises.trackingType }).from(exercises).where(inArray(exercises.id, exerciseIds));
  const rows = await tx
    .select({ set: workoutSets, startedAt: workouts.startedAt })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .where(
      and(
        eq(workoutSets.userId, userId),
        inArray(workoutSets.exerciseId, exerciseIds),
        eq(workoutSets.isCompleted, true),
        isNull(workoutSets.deletedAt),
        eq(workouts.userId, userId),
        eq(workouts.status, "completed"),
        isNull(workouts.deletedAt),
      ),
    )
    .orderBy(asc(workouts.startedAt), asc(workoutSets.position));
  // Only rows earned in a workout are rebuilt. Records without a workout (an imported or
  // declared max) are kept and seed the bests the first remaining session is judged against.
  const standing = await tx
    .select({ exerciseId: personalRecords.exerciseId, kind: personalRecords.kind, value: personalRecords.value })
    .from(personalRecords)
    .where(and(eq(personalRecords.userId, userId), inArray(personalRecords.exerciseId, exerciseIds), isNull(personalRecords.workoutId)));
  await tx
    .delete(personalRecords)
    .where(and(eq(personalRecords.userId, userId), inArray(personalRecords.exerciseId, exerciseIds), isNotNull(personalRecords.workoutId)));
  // Workouts whose PR count must be refreshed: every one that still holds sets of these lifts, plus
  // the edited workout itself (it may have lost its last set of the lift, and with it its PR).
  const affectedWorkouts = new Set<string>(alsoWorkouts);
  for (const ex of exRows) {
    const byWorkout = new Map<string, typeof rows>();
    for (const r of rows) {
      if (r.set.exerciseId !== ex.id) continue;
      const list = byWorkout.get(r.set.workoutId) ?? [];
      list.push(r);
      byWorkout.set(r.set.workoutId, list);
    }
    const bests: Bests = {};
    for (const s of standing) {
      if (s.exerciseId !== ex.id) continue;
      const kind = s.kind as keyof Bests;
      bests[kind] = Math.max(bests[kind] ?? -Infinity, s.value);
    }
    for (const [wid, list] of byWorkout) {
      affectedWorkouts.add(wid);
      const detected = detectRecords(
        list.map((r) => ({ id: r.set.id, weightKg: r.set.weightKg, reps: r.set.reps, completed: true, setType: r.set.setType })),
        bests,
        { formula: settings.oneRmFormula, trackingType: ex.trackingType },
      );
      if (!detected.length) continue;
      await tx.insert(personalRecords).values(
        detected.map((d) => ({
          id: newId(),
          userId,
          exerciseId: ex.id,
          kind: d.kind,
          value: d.value,
          weightKg: d.weightKg,
          reps: d.reps,
          previousValue: d.previousValue,
          workoutId: wid,
          setId: d.setId,
          achievedAt: (d.setId ? list.find((r) => r.set.id === d.setId)?.set.completedAt : null) ?? list[0].startedAt,
        })),
      );
      for (const d of detected) bests[d.kind] = d.value;
    }
  }
  for (const wid of affectedWorkouts) {
    const prs = await tx
      .select({ workoutId: personalRecords.workoutId, exerciseId: personalRecords.exerciseId, kind: personalRecords.kind, previousValue: personalRecords.previousValue })
      .from(personalRecords)
      .where(and(eq(personalRecords.userId, userId), eq(personalRecords.workoutId, wid)));
    await tx.update(workouts).set({ prCount: headlineRecords(prs).length, updatedAt: new Date() }).where(eq(workouts.id, wid));
  }
}

export async function getCompletionSummary(userId: string, workoutId: string): Promise<CompletionSummary> {
  const w = await assertOwnedWorkout(userId, workoutId);
  if (w.status !== "completed") throw new WorkoutError("invalid", "Workout is not finished yet.");
  const settings = await getSettings(userId);
  const prs = await db
    .select({ pr: personalRecords, ex: exercises })
    .from(personalRecords)
    .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId))
    .where(and(eq(personalRecords.workoutId, workoutId), eq(personalRecords.userId, userId)));
  const headline = ["est_1rm", "max_weight", "max_reps"];
  const byExercise = new Map<string, (typeof prs)[number]>();
  for (const row of prs) {
    if (row.pr.previousValue == null || !headline.includes(row.pr.kind)) continue;
    const cur = byExercise.get(row.ex.id);
    if (!cur || headline.indexOf(row.pr.kind) < headline.indexOf(cur.pr.kind)) byExercise.set(row.ex.id, row);
  }
  const records = [...byExercise.values()]
    .map(({ pr, ex }) => ({
      exerciseId: ex.id,
      exerciseName: ex.name,
      exerciseSlug: ex.slug,
      kind: pr.kind,
      label: RECORD_LABELS[pr.kind],
      value: pr.value,
      previousValue: pr.previousValue,
      weightKg: pr.weightKg,
      reps: pr.reps,
    }));

  let program: CompletionSummary["program"] = null;
  let next: CompletionSummary["next"] = null;
  let restTomorrow = false;
  if (w.enrollmentId) {
    const enr = (await db.select().from(programEnrollments).where(and(eq(programEnrollments.id, w.enrollmentId), eq(programEnrollments.userId, userId))).limit(1))[0];
    const prog = enr ? (await db.select().from(programs).where(eq(programs.id, enr.programId)).limit(1))[0] : null;
    if (enr && prog) {
      const done = await completedSlots(userId, enr.id);
      const sched = buildSchedule({ startDate: enr.startDate, trainingWeekdays: enr.trainingWeekdays, durationWeeks: prog.durationWeeks, weekStartsOn: settings.weekStartsOn });
      const today = dateInTz(w.completedAt!.getTime(), settings.timezone);
      const weekCompleted = w.weekNumber != null && Array.from({ length: prog.daysPerWeek }, (_, i) => done.has(slotKey(w.weekNumber!, i + 1))).every(Boolean);
      program = {
        name: prog.name,
        weekNumber: w.weekNumber,
        dayNumber: w.dayNumber,
        weekCompleted,
        programCompleted: done.size >= prog.durationWeeks * prog.daysPerWeek,
      };
      // Tomorrow (after the completion date) is a rest day unless the schedule trains on it. Judged
      // from the schedule alone so an old summary reads the same after later sessions.
      const tomorrow = slotForDate(sched, addDays(today, 1));
      restTomorrow = !(tomorrow.inProgram && tomorrow.dayNumber != null);
      const slot = nextOpenSlot(sched, prog.daysPerWeek, today, done) ?? null;
      if (slot) {
        const dayId = await findDay(prog.id, slot.weekNumber, slot.dayNumber);
        const nextDay = dayId ? (await loadDays([dayId])).get(dayId) : null;
        next = {
          name: nextDay?.name ?? `Day ${slot.dayNumber}`,
          date: slot.date,
          weekNumber: slot.weekNumber,
          dayNumber: slot.dayNumber,
          headline: nextDay ? await nextHeadline(userId, nextDay.exercises) : null,
        };
      }
    }
  }

  return {
    workoutId,
    name: w.name,
    muscleGroups: (w.muscleGroups as string[] | null) ?? [],
    durationSec: w.durationSec ?? 0,
    sets: w.totalSets ?? 0,
    reps: w.totalReps ?? 0,
    volumeKg: w.totalVolumeKg ?? 0,
    units: settings.units,
    records,
    program,
    next,
    lifts: await liftDeltas(userId, w),
    restTomorrow,
    completedAt: w.completedAt!.getTime(),
  };
}

/**
 * The next session's lead lift and the load the engine will suggest for it: the first loaded
 * (weight + reps) exercise of the day, with this workout now part of its history. The program
 * stores no "main lift" role, so position decides. Null when no load is known yet.
 */
async function nextHeadline(userId: string, dayExercises: DayExercise[]): Promise<NonNullable<CompletionSummary["next"]>["headline"]> {
  const lead = dayExercises.find((e) => e.exercise.trackingType === "weight_reps" && prescriptionFor(e.sets));
  if (!lead) return null;
  const ctx = await loadContext(userId, [lead.exercise.id]);
  const rec = recommendationFor(ctx, lead.exercise, prescriptionFor(lead.sets), lead.sets);
  return rec?.weightKg != null ? { exerciseName: lead.exercise.name, weightKg: rec.weightKg, reps: rec.reps } : null;
}

type TopSet = { weightKg: number | null; reps: number | null };

/** Heaviest completed working set; at equal load the one with more reps (the exercise log's rule). */
function topSetOf(rows: TopSet[]): TopSet | null {
  let top: TopSet | null = null;
  for (const r of rows) {
    if (!top) top = r;
    else if ((r.weightKg ?? 0) > (top.weightKg ?? 0) || ((r.weightKg ?? 0) === (top.weightKg ?? 0) && (r.reps ?? 0) > (top.reps ?? 0))) top = r;
  }
  return top;
}

/**
 * Top set per lift in the workout against the previous exposure of that lift: the latest completed
 * workout started before this one (not merely "another" workout, so an old summary stays true after
 * later sessions). Sets are grouped by the exercise they were performed on, so a substitution
 * compares like with like. Lifts without a completed working set are left out.
 */
/** A top set is weight × reps: a carry's load with no reps (S-37) is not one, so it reads "—" like a hold. */
const asTopSet = (r: { weightKg: number | null; reps: number | null }): TopSet => ({ weightKg: r.reps == null ? null : r.weightKg, reps: r.reps });

type RepRange = { min: number; max: number } | null;
/** The rep range a lift's sets were given in one session (sets without a target leave it unchanged). */
function widenRange(r: RepRange, min: number | null, max: number | null): RepRange {
  const lo = min ?? max;
  const hi = max ?? min;
  if (lo == null || hi == null) return r;
  return r ? { min: Math.min(r.min, lo), max: Math.max(r.max, hi) } : { min: lo, max: hi };
}
/** Two sessions are comparable when their rep targets share a rep count; a session with no target compares with anything. */
function rangesOverlap(a: RepRange, b: RepRange): boolean {
  return !a || !b || (a.min <= b.max && b.min <= a.max);
}

async function liftDeltas(userId: string, w: typeof workouts.$inferSelect): Promise<CompletionSummary["lifts"]> {
  const mine = await db
    .select({ exerciseId: workoutSets.exerciseId, weightKg: workoutSets.weightKg, reps: workoutSets.reps, targetMin: workoutSets.targetRepsMin, targetMax: workoutSets.targetRepsMax, name: exercises.name, slug: exercises.slug })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(
      and(
        eq(workoutSets.workoutId, w.id),
        eq(workoutSets.userId, userId),
        eq(workoutSets.isCompleted, true),
        isNull(workoutSets.deletedAt),
        sql`${workoutSets.setType} <> 'warmup'`,
      ),
    )
    .orderBy(asc(workoutExercises.position), asc(workoutSets.position));
  if (!mine.length) return [];
  const order: string[] = [];
  const byExercise = new Map<string, { name: string; slug: string; sets: TopSet[]; target: RepRange }>();
  for (const r of mine) {
    let g = byExercise.get(r.exerciseId);
    if (!g) {
      g = { name: r.name, slug: r.slug, sets: [], target: null };
      byExercise.set(r.exerciseId, g);
      order.push(r.exerciseId);
    }
    g.sets.push(asTopSet(r));
    g.target = widenRange(g.target, r.targetMin, r.targetMax);
  }

  const earlier = await db
    .select({ exerciseId: workoutSets.exerciseId, workoutId: workoutSets.workoutId, weightKg: workoutSets.weightKg, reps: workoutSets.reps, targetMin: workoutSets.targetRepsMin, targetMax: workoutSets.targetRepsMax })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .where(
      and(
        eq(workoutSets.userId, userId),
        inArray(workoutSets.exerciseId, order),
        eq(workoutSets.isCompleted, true),
        isNull(workoutSets.deletedAt),
        sql`${workoutSets.setType} <> 'warmup'`,
        eq(workouts.userId, userId),
        eq(workouts.status, "completed"),
        isNull(workouts.deletedAt),
        lt(workouts.startedAt, w.startedAt),
      ),
    )
    .orderBy(desc(workouts.startedAt), asc(workoutSets.position));
  // Earlier sessions per lift, newest first, each with its rep target.
  const sessions = new Map<string, { workoutId: string; sets: TopSet[]; target: RepRange }[]>();
  for (const r of earlier) {
    const list = sessions.get(r.exerciseId) ?? [];
    if (!sessions.has(r.exerciseId)) sessions.set(r.exerciseId, list);
    let cur = list[list.length - 1];
    if (!cur || cur.workoutId !== r.workoutId) list.push((cur = { workoutId: r.workoutId, sets: [], target: null }));
    cur.sets.push(asTopSet(r));
    cur.target = widenRange(cur.target, r.targetMin, r.targetMax);
  }

  return order.map((exerciseId) => {
    const g = byExercise.get(exerciseId)!;
    const top = topSetOf(g.sets)!;
    const list = sessions.get(exerciseId) ?? [];
    // "Previous" is the latest session with a rep target like today's, so a speed day is not read
    // as a loss against last week's heavy single (S-40), the same rule the engine uses (S-31).
    const match = list.find((p) => rangesOverlap(p.target, g.target));
    const prev = match ? topSetOf(match.sets) : null;
    let delta: CompletionSummary["lifts"][number]["delta"];
    if (!list.length) delta = { kind: "first", value: 0 };
    else if (!prev) delta = { kind: "new_target", value: 0 };
    else if (top.weightKg != null && prev.weightKg != null && Math.abs(top.weightKg - prev.weightKg) > 0.001) delta = { kind: "weight", value: top.weightKg - prev.weightKg };
    else if (top.reps != null && prev.reps != null && top.reps !== prev.reps) delta = { kind: "reps", value: top.reps - prev.reps };
    else delta = { kind: "held", value: 0 };
    return { name: g.name, slug: g.slug, topWeightKg: top.weightKg, topReps: top.reps, delta };
  });
}

/** Snapshot for share cards (rendered later as an image). */
async function ensureShareSnapshot(userId: string, workoutId: string) {
  const s = await getCompletionSummary(userId, workoutId);
  const unit = s.units === "imperial" ? "lb" : "kg";
  const volume = s.units === "imperial" ? s.volumeKg / 0.45359237 : s.volumeKg;
  await db
    .insert(workoutShares)
    .values({
      id: newId(),
      workoutId,
      userId,
      visibility: "private",
      summary: {
        title: s.name,
        muscleGroups: s.muscleGroups,
        durationMin: Math.round(s.durationSec / 60),
        sets: s.sets,
        volume: Math.round(volume),
        volumeUnit: unit,
        prs: s.records.map((r) => ({ exercise: r.exerciseName, label: r.label })),
        date: todayInTz((await getSettings(userId)).timezone, new Date(s.completedAt)),
      },
    })
    .onConflictDoNothing();
}
