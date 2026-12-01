import { z } from "zod";
import { readJson, route } from "@/server/http";
import { addExercise } from "@/server/services/workouts";

const body = z.object({
  workoutExerciseId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  sets: z.number().int().min(1).max(10).optional(),
  groupKey: z.string().max(4).nullable().optional(),
});

export const POST = route<{ id: string }>(async ({ req, user, params }) => addExercise(user.id, params.id, await readJson(req, body)));
