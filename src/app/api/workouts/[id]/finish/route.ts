import { route } from "@/server/http";
import { finishWorkout } from "@/server/services/workouts";

export const POST = route<{ id: string }>(async ({ user, params }) => finishWorkout(user.id, params.id));
