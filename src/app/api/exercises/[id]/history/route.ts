import { HttpError, route } from "@/server/http";
import { exerciseSessions } from "@/server/services/exercise-history";
import { getExercise } from "@/server/services/exercises";

export const GET = route<{ id: string }>(async ({ user, params }) => {
  const ex = await getExercise(user.id, params.id);
  if (!ex) throw new HttpError(404, "Exercise not found.", "not_found");
  return { sessions: await exerciseSessions(user.id, ex.id, 12) };
});
