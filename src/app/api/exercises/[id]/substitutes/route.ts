import { route } from "@/server/http";
import { substitutesFor } from "@/server/services/exercises";

export const GET = route<{ id: string }>(async ({ user, params }) => ({ items: await substitutesFor(user.id, params.id) }));
