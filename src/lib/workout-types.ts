/**
 * Shapes shared by the workout service (server) and the workout-mode store (client).
 * Keep this file free of server imports.
 */
import type { Recommendation } from "@/domain/progression";
import type { Bests } from "@/domain/records";
import type { GroupType, MuscleGroup, SetType, Technique, TechniqueConfig, TrackingType } from "@/server/db/schema";
import type { UnitSystem } from "@/domain/units";
import type { OneRmFormula } from "@/domain/one-rm";

export type SetState = {
  id: string;
  position: number;
  setType: SetType;
  parentSetId: string | null;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  rpe: number | null;
  durationSec: number | null;
  distanceM: number | null;
  calories: number | null;
  note: string | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetWeightKg: number | null;
  targetRir: number | null;
  isCompleted: boolean;
  completedAt: number | null;
  clientUpdatedAt: number;
};

export type ExerciseSummary = {
  id: string;
  slug: string;
  name: string;
  equipment: string;
  trackingType: TrackingType;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  bodyRegion: string;
  thumbnailUrl: string | null;
};

export type PreviousExposure = {
  date: number;
  sets: {
    weightKg: number | null;
    reps: number | null;
    rir: number | null;
    setType: string;
    /** Measured work: the seconds held, metres carried or calories burned last time (null for rep-counted sets). */
    durationSec?: number | null;
    distanceM?: number | null;
    calories?: number | null;
  }[];
};

export type WorkoutExerciseState = {
  id: string;
  exercise: ExerciseSummary;
  originalExercise: { id: string; name: string } | null;
  substitutionReason: string | null;
  position: number;
  groupKey: string | null;
  groupType: GroupType;
  restSec: number | null;
  tempo: string | null;
  technique: Technique;
  techniqueConfig: TechniqueConfig | null;
  notes: string | null;
  programNotes: string | null;
  status: "pending" | "active" | "done" | "skipped";
  prescription: { sets: number; repsMin: number; repsMax: number; targetRir: number | null; durationSec?: number | null } | null;
  recommendation: Recommendation | null;
  previous: PreviousExposure | null;
  bests: Bests;
  sets: SetState[];
  clientUpdatedAt: number;
  /** The exercise's first three how-to steps, so the workout screen can show them without a fetch. */
  instructions: string[];
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
};

export type WorkoutState = {
  id: string;
  name: string;
  status: "in_progress" | "completed" | "discarded";
  startedAt: number;
  completedAt: number | null;
  notes: string | null;
  program: { name: string; slug: string; weekNumber: number | null; dayNumber: number | null } | null;
  settings: {
    units: UnitSystem;
    effortScale: "rir" | "rpe";
    restTimerDefaultSec: number;
    restTimerAutoStart: boolean;
    restTimerSound: boolean;
    oneRmFormula: OneRmFormula;
  };
  exercises: WorkoutExerciseState[];
  serverVersion: number;
};

/* ---------- Sync protocol ---------- */

export type SyncOp =
  | { opId: string; ts: number; type: "set.upsert"; workoutId: string; workoutExerciseId: string; set: SetState }
  | { opId: string; ts: number; type: "set.delete"; workoutId: string; setId: string }
  | {
      opId: string;
      ts: number;
      type: "exercise.update";
      workoutId: string;
      workoutExerciseId: string;
      patch: Partial<Pick<WorkoutExerciseState, "notes" | "status" | "position" | "restSec">>;
    }
  | { opId: string; ts: number; type: "exercise.delete"; workoutId: string; workoutExerciseId: string }
  | { opId: string; ts: number; type: "workout.update"; workoutId: string; patch: { notes?: string | null; name?: string } };

export type SyncResult = { applied: string[]; rejected: { opId: string; reason: string; message?: string }[] };

export type CompletionSummary = {
  workoutId: string;
  name: string;
  muscleGroups: string[];
  durationSec: number;
  sets: number;
  reps: number;
  volumeKg: number;
  units: UnitSystem;
  records: {
    exerciseId: string;
    exerciseName: string;
    exerciseSlug: string;
    kind: string;
    label: string;
    value: number;
    previousValue: number | null;
    weightKg: number | null;
    reps: number | null;
  }[];
  program: { name: string; weekNumber: number | null; dayNumber: number | null; weekCompleted: boolean; programCompleted: boolean } | null;
  next: {
    name: string;
    date: string;
    weekNumber: number;
    dayNumber: number;
    /** The next session's first loaded lift and the load the engine will suggest for it; null when no load is known yet. */
    headline: { exerciseName: string; weightKg: number; reps: number } | null;
  } | null;
  /**
   * Top set per lift in this workout against the lift's previous exposure (the latest completed
   * workout started before this one). `first` = no earlier exposure; `held` = same load and reps.
   * Values are kg for `weight`, reps for `reps`, 0 otherwise.
   */
  lifts: {
    name: string;
    slug: string;
    topWeightKg: number | null;
    topReps: number | null;
    delta: { kind: "weight" | "reps" | "held" | "first" | "new_target"; value: number };
  }[];
  /** The enrollment schedule has no training day on the day after this workout's completion date. False without an enrollment. */
  restTomorrow: boolean;
  completedAt: number;
};
