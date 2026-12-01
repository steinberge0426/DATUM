import { z } from "zod";
import { readJson, route } from "@/server/http";
import { substituteExercise } from "@/server/services/workouts";

const body = z.object({ exerciseId: z.string().uuid(), reason: z.string().max(200).nullable().optional() });

export const POST = route<{ id: string; weId: string }>(async ({ req, user, params }) => {
  const { exerciseId, reason } = await readJson(req, body);
  return substituteExercise(user.id, params.id, params.weId, exerciseId, reason ?? null);
});
