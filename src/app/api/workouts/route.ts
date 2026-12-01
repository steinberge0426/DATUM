import { z } from "zod";
import { readJson, route } from "@/server/http";
import { startWorkout } from "@/server/services/workouts";
import { now } from "@/server/clock";

const body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("program"), workoutId: z.string().uuid(), enrollmentId: z.string().uuid(), weekNumber: z.number().int().min(1).max(104), dayNumber: z.number().int().min(1).max(7) }),
  z.object({ kind: z.literal("empty"), workoutId: z.string().uuid(), name: z.string().max(120).optional() }),
]);

/** Start (or idempotently resume) a workout. */
export const POST = route(async ({ req, user }) => {
  const input = await readJson(req, body);
  const id = await startWorkout(user.id, input, { now: await now() });
  return { id };
});
