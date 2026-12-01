import { HttpError, route } from "@/server/http";
import { getWorkoutState } from "@/server/services/workouts";

export const GET = route<{ id: string }>(async ({ user, params }) => {
  const state = await getWorkoutState(user.id, params.id);
  if (!state) throw new HttpError(404, "Workout not found.", "not_found");
  return state;
});
