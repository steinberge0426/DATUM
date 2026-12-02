/** Reads a user's past performance per exercise (always scoped by userId). */
import "server-only";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { personalRecords, workoutExercises, workoutSets, workouts } from "@/server/db/schema";
import type { Exposure } from "@/domain/progression";
import type { Bests, RecordKind } from "@/domain/records";

export type ExposureWithMeta = Exposure & { workoutId: string };

/** Most recent completed exposures per exercise, newest first. */
export async function recentExposures(
  userId: string,
  exerciseIds: string[],
  perExercise = 4,
  excludeWorkoutId?: string,
): Promise<Map<string, ExposureWithMeta[]>> {
  const out = new Map<string, ExposureWithMeta[]>();
  if (!exerciseIds.length) return out;
  // One bounded query per exercise so a frequently trained lift never crowds out a rare one.
  const perEx = await Promise.all(
    exerciseIds.map((exerciseId) =>
      db
        .select({
          exerciseId: workoutSets.exerciseId,
          workoutId: workoutSets.workoutId,
          startedAt: workouts.startedAt,
          position: workoutSets.position,
          weightKg: workoutSets.weightKg,
          reps: workoutSets.reps,
          rir: workoutSets.rir,
          rpe: workoutSets.rpe,
          isCompleted: workoutSets.isCompleted,
          setType: workoutSets.setType,
          targetRir: workoutSets.targetRir,
          targetRepsMin: workoutSets.targetRepsMin,
          targetRepsMax: workoutSets.targetRepsMax,
          durationSec: workoutSets.durationSec,
          distanceM: workoutSets.distanceM,
          calories: workoutSets.calories,
        })
        .from(workoutSets)
        .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
        .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
        .where(
          and(
            eq(workoutSets.userId, userId),
            eq(workoutSets.exerciseId, exerciseId),
            eq(workouts.userId, userId),
            eq(workouts.status, "completed"),
            isNull(workouts.deletedAt),
            isNull(workoutSets.deletedAt),
            excludeWorkoutId ? ne(workouts.id, excludeWorkoutId) : undefined,
          ),
        )
        // Block order before set order: a lift done twice in one session (a substitute plus its own
        // block) lists the first block's sets, then the second's, not interleaved by position.
        .orderBy(desc(workouts.startedAt), workoutExercises.position, workoutSets.position)
        .limit(perExercise * 16),
    ),
  );
  const rows = perEx.flat();

  for (const r of rows) {
    const list = out.get(r.exerciseId) ?? [];
    let exp = list.find((e) => e.workoutId === r.workoutId);
    if (!exp) {
      if (list.length >= perExercise) continue;
      exp = { workoutId: r.workoutId, date: r.startedAt.getTime(), sets: [] };
      list.push(exp);
      out.set(r.exerciseId, list);
    }
    exp.sets.push({
      weightKg: r.weightKg,
      reps: r.reps,
      rir: r.rir,
      rpe: r.rpe,
      completed: r.isCompleted,
      setType: r.setType,
      targetRir: r.targetRir,
      targetRepsMin: r.targetRepsMin,
      targetRepsMax: r.targetRepsMax,
      durationSec: r.durationSec,
      distanceM: r.distanceM,
      calories: r.calories,
    });
  }
  return out;
}

/** Current best value of each record kind, per exercise. */
export async function currentBests(userId: string, exerciseIds: string[]): Promise<Map<string, Bests>> {
  const out = new Map<string, Bests>();
  if (!exerciseIds.length) return out;
  const rows = await db
    .select({
      exerciseId: personalRecords.exerciseId,
      kind: personalRecords.kind,
      value: sql<number>`max(${personalRecords.value})`,
    })
    .from(personalRecords)
    .where(and(eq(personalRecords.userId, userId), inArray(personalRecords.exerciseId, exerciseIds)))
    .groupBy(personalRecords.exerciseId, personalRecords.kind);
  for (const r of rows) {
    const b = out.get(r.exerciseId) ?? {};
    b[r.kind as RecordKind] = Number(r.value);
    out.set(r.exerciseId, b);
  }
  return out;
}

export type ExerciseSession = {
  workoutId: string;
  workoutName: string;
  date: number;
  sets: { weightKg: number | null; reps: number | null; rir: number | null; setType: string; durationSec: number | null; distanceM: number | null; calories: number | null; estOneRmKg: number | null }[];
  bestE1rmKg: number | null;
  topWeightKg: number | null;
  topReps: number | null;
  volumeKg: number;
  totalReps: number;
};

/** Full per-session history for one exercise (newest first), for charts and history lists. */
export async function exerciseSessions(userId: string, exerciseId: string, limit = 60): Promise<ExerciseSession[]> {
  const rows = await db
    .select({
      workoutId: workouts.id,
      workoutName: workouts.name,
      startedAt: workouts.startedAt,
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      rir: workoutSets.rir,
      setType: workoutSets.setType,
      durationSec: workoutSets.durationSec,
      distanceM: workoutSets.distanceM,
      calories: workoutSets.calories,
      est: workoutSets.estOneRmKg,
      vol: workoutSets.volumeKg,
      position: workoutSets.position,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .where(
      and(
        eq(workoutSets.userId, userId),
        eq(workouts.userId, userId),
        eq(workoutSets.exerciseId, exerciseId),
        eq(workoutSets.isCompleted, true),
        eq(workouts.status, "completed"),
        isNull(workoutSets.deletedAt),
        isNull(workouts.deletedAt),
      ),
    )
    .orderBy(desc(workouts.startedAt), workoutExercises.position, workoutSets.position);
  const map = new Map<string, ExerciseSession>();
  for (const r of rows) {
    let s = map.get(r.workoutId);
    if (!s) {
      if (map.size >= limit) continue;
      s = { workoutId: r.workoutId, workoutName: r.workoutName, date: r.startedAt.getTime(), sets: [], bestE1rmKg: null, topWeightKg: null, topReps: null, volumeKg: 0, totalReps: 0 };
      map.set(r.workoutId, s);
    }
    s.sets.push({ weightKg: r.weightKg, reps: r.reps, rir: r.rir, setType: r.setType, durationSec: r.durationSec, distanceM: r.distanceM, calories: r.calories, estOneRmKg: r.est });
    if (r.setType !== "warmup") {
      s.volumeKg += r.vol ?? 0;
      s.totalReps += r.reps ?? 0;
      if (r.est != null && (s.bestE1rmKg == null || r.est > s.bestE1rmKg)) s.bestE1rmKg = r.est;
      if (r.weightKg != null && (s.topWeightKg == null || r.weightKg > s.topWeightKg || (r.weightKg === s.topWeightKg && (r.reps ?? 0) > (s.topReps ?? 0)))) {
        s.topWeightKg = r.weightKg;
        s.topReps = r.reps;
      }
    }
  }
  return [...map.values()];
}

export async function recordsForExercise(userId: string, exerciseId: string) {
  return db
    .select()
    .from(personalRecords)
    .where(and(eq(personalRecords.userId, userId), eq(personalRecords.exerciseId, exerciseId)))
    .orderBy(desc(personalRecords.achievedAt));
}
