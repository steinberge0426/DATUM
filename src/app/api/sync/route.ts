import { z } from "zod";
import { readJson, route } from "@/server/http";
import { applyOps } from "@/server/services/workouts";
import type { SyncOp } from "@/lib/workout-types";

/**
 * Client timestamps are epoch milliseconds. Anything outside the range JavaScript's Date can
 * represent (±8.64e15) became an Invalid Date and crashed the insert with a 500; the lower
 * bound simply rejects negative/pre-epoch values.
 */
const epochMs = z.number().min(0).max(8.64e15);

const setSchema = z.object({
  id: z.string().uuid(),
  position: z.number(),
  setType: z.string().max(20),
  parentSetId: z.string().uuid().nullable(),
  weightKg: z.number().nullable(),
  reps: z.number().nullable(),
  rir: z.number().nullable(),
  rpe: z.number().nullable(),
  durationSec: z.number().nullable(),
  distanceM: z.number().nullable(),
  calories: z.number().nullable().optional().default(null),
  note: z.string().max(500).nullable(),
  targetRepsMin: z.number().nullable(),
  targetRepsMax: z.number().nullable(),
  targetWeightKg: z.number().nullable(),
  targetRir: z.number().nullable(),
  isCompleted: z.boolean(),
  completedAt: epochMs.nullable(),
  clientUpdatedAt: epochMs,
});

const op = z.discriminatedUnion("type", [
  z.object({ opId: z.string().max(64), ts: epochMs, type: z.literal("set.upsert"), workoutId: z.string().uuid(), workoutExerciseId: z.string().uuid(), set: setSchema }),
  z.object({ opId: z.string().max(64), ts: epochMs, type: z.literal("set.delete"), workoutId: z.string().uuid(), setId: z.string().uuid() }),
  z.object({
    opId: z.string().max(64),
    ts: epochMs,
    type: z.literal("exercise.update"),
    workoutId: z.string().uuid(),
    workoutExerciseId: z.string().uuid(),
    patch: z.object({
      notes: z.string().max(1000).nullable().optional(),
      status: z.enum(["pending", "active", "done", "skipped"]).optional(),
      position: z.number().optional(),
      restSec: z.number().nullable().optional(),
    }),
  }),
  z.object({ opId: z.string().max(64), ts: epochMs, type: z.literal("exercise.delete"), workoutId: z.string().uuid(), workoutExerciseId: z.string().uuid() }),
  z.object({ opId: z.string().max(64), ts: epochMs, type: z.literal("workout.update"), workoutId: z.string().uuid(), patch: z.object({ notes: z.string().max(2000).nullable().optional(), name: z.string().max(120).optional() }) }),
]);

const body = z.object({ ops: z.array(op).max(500) });

/** Autosave endpoint: replays the client outbox. Idempotent and safe to retry. */
export const POST = route(async ({ req, user }) => {
  const { ops } = await readJson(req, body, 1_000_000);
  return applyOps(user.id, ops as SyncOp[]);
});
