import { route } from "@/server/http";
import { searchExercises } from "@/server/services/exercises";

export const GET = route(async ({ req, user }) => {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.slice(0, 80) ?? "";
  const muscle = url.searchParams.get("muscle")?.slice(0, 30) || undefined;
  return { items: await searchExercises(user.id, { q, muscle }, 40) };
});
