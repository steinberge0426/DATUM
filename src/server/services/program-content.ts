/** Loads authored program content (public catalogue data, not user-owned). */
import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import {
  exerciseMedia,
  exercises,
  programDayExercises,
  programDays,
  programDaySets,
  programWeeks,
  programs,
} from "@/server/db/schema";
import { estimateMinutes, muscleFamilies } from "@/domain/summary";
import type { ExerciseSummary } from "@/lib/workout-types";

export type DayExercise = {
  id: string;
  position: number;
  groupKey: string | null;
  groupType: (typeof programDayExercises.$inferSelect)["groupType"];
  restSec: number | null;
  tempo: string | null;
  technique: (typeof programDayExercises.$inferSelect)["technique"];
  techniqueConfig: (typeof programDayExercises.$inferSelect)["techniqueConfig"];
  notes: string | null;
  exercise: ExerciseSummary;
  sets: (typeof programDaySets.$inferSelect)[];
};

export type LoadedDay = {
  id: string;
  programId: string;
  weekNumber: number;
  dayNumber: number;
  name: string;
  focus: string | null;
  notes: string | null;
  estimatedMinutes: number;
  muscleGroups: string[];
  exercises: DayExercise[];
};

export function toExerciseSummary(e: typeof exercises.$inferSelect, thumb?: string | null): ExerciseSummary {
  return {
    id: e.id,
    slug: e.slug,
    name: e.name,
    equipment: e.equipment,
    trackingType: e.trackingType,
    primaryMuscles: e.primaryMuscles ?? [],
    secondaryMuscles: e.secondaryMuscles ?? [],
    bodyRegion: e.bodyRegion,
    thumbnailUrl: thumb ?? null,
  };
}

export async function thumbnails(exerciseIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!exerciseIds.length) return map;
  const rows = await db
    .select()
    .from(exerciseMedia)
    .where(inArray(exerciseMedia.exerciseId, exerciseIds))
    .orderBy(asc(exerciseMedia.position));
  for (const r of rows) {
    if (map.has(r.exerciseId)) continue;
    if (r.kind === "image" || r.kind === "gif") map.set(r.exerciseId, r.url);
    else if (r.posterUrl) map.set(r.exerciseId, r.posterUrl);
  }
  return map;
}

/** Load several program days with their exercises and prescribed sets in 4 queries. */
export async function loadDays(dayIds: string[]): Promise<Map<string, LoadedDay>> {
  const out = new Map<string, LoadedDay>();
  if (!dayIds.length) return out;
  const days = await db
    .select({ day: programDays, weekNumber: programWeeks.weekNumber })
    .from(programDays)
    .innerJoin(programWeeks, eq(programWeeks.id, programDays.weekId))
    .where(inArray(programDays.id, dayIds));
  const pdes = await db
    .select({ pde: programDayExercises, ex: exercises })
    .from(programDayExercises)
    .innerJoin(exercises, eq(exercises.id, programDayExercises.exerciseId))
    .where(inArray(programDayExercises.dayId, dayIds))
    .orderBy(asc(programDayExercises.position));
  const sets = pdes.length
    ? await db
        .select()
        .from(programDaySets)
        .where(inArray(programDaySets.dayExerciseId, pdes.map((p) => p.pde.id)))
        .orderBy(asc(programDaySets.setNumber))
    : [];
  const thumbs = await thumbnails([...new Set(pdes.map((p) => p.ex.id))]);

  for (const { day, weekNumber } of days) {
    const exs: DayExercise[] = pdes
      .filter((p) => p.pde.dayId === day.id)
      .map(({ pde, ex }) => ({
        id: pde.id,
        position: pde.position,
        groupKey: pde.groupKey,
        groupType: pde.groupType,
        restSec: pde.restSec,
        tempo: pde.tempo,
        technique: pde.technique,
        techniqueConfig: pde.techniqueConfig,
        notes: pde.notes,
        exercise: toExerciseSummary(ex, thumbs.get(ex.id)),
        sets: sets.filter((s) => s.dayExerciseId === pde.id),
      }));
    out.set(day.id, {
      id: day.id,
      programId: day.programId,
      weekNumber,
      dayNumber: day.dayNumber,
      name: day.name,
      focus: day.focus,
      notes: day.notes,
      estimatedMinutes:
        day.estimatedMinutes ??
        estimateMinutes(exs.map((e) => ({ sets: e.sets.length, restSec: e.restSec }))),
      muscleGroups: muscleFamilies(exs.map((e) => ({ primaryMuscles: e.exercise.primaryMuscles, sets: e.sets.length }))),
      exercises: exs,
    });
  }
  return out;
}

export async function findDay(programId: string, weekNumber: number, dayNumber: number) {
  const row = (
    await db
      .select({ id: programDays.id })
      .from(programDays)
      .innerJoin(programWeeks, eq(programWeeks.id, programDays.weekId))
      .where(
        and(
          eq(programDays.programId, programId),
          eq(programWeeks.weekNumber, weekNumber),
          eq(programDays.dayNumber, dayNumber),
        ),
      )
      .limit(1)
  )[0];
  return row?.id ?? null;
}

export async function dayNamesForProgram(programId: string) {
  return db
    .select({ id: programDays.id, weekNumber: programWeeks.weekNumber, dayNumber: programDays.dayNumber, name: programDays.name })
    .from(programDays)
    .innerJoin(programWeeks, eq(programWeeks.id, programDays.weekId))
    .where(eq(programDays.programId, programId));
}

export async function getProgramById(programId: string) {
  return (await db.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0] ?? null;
}

/** Prescription summary used by the progression engine. */
export function prescriptionFor(sets: (typeof programDaySets.$inferSelect)[]) {
  const allWorking = sets.filter((s) => s.setType !== "warmup");
  if (!allWorking.length) return null;
  // With a top set, the prescription (and progression) is the top set's rep range.
  const tops = allWorking.filter((s) => s.setType === "top");
  const working = tops.length ? tops : allWorking;
  const mins = working.map((s) => s.targetRepsMin ?? s.targetRepsMax ?? 8);
  const maxs = working.map((s) => s.targetRepsMax ?? s.targetRepsMin ?? 8);
  const rirs = working.map((s) => s.targetRir).filter((x): x is number => x != null);
  const durations = working.map((s) => s.targetDurationSec).filter((x): x is number => x != null);
  const distances = working.map((s) => s.targetDistanceM).filter((x): x is number => x != null);
  return {
    sets: allWorking.length,
    repsMin: Math.min(...mins),
    repsMax: Math.max(...maxs),
    targetRir: rirs.length ? Math.min(...rirs) : null,
    durationSec: durations.length && working.every((s) => s.targetRepsMin == null) ? Math.max(...durations) : null,
    /** Carries and sled work: metres per set, when every working set is a distance. */
    distanceM: distances.length && working.every((s) => s.targetRepsMin == null) ? Math.max(...distances) : null,
  };
}
