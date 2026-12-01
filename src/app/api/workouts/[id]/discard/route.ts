import { route } from "@/server/http";
import { discardWorkout } from "@/server/services/workouts";

export const POST = route<{ id: string }>(async ({ user, params }) => {
  await discardWorkout(user.id, params.id);
  return { ok: true };
});
