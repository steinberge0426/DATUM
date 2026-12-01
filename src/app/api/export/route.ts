import { HttpError, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { exportUserData } from "@/server/services/account";

/** GET /api/export — a JSON download of everything the signed-in user owns. */
export const GET = route(async ({ user }) => {
  const limit = await rateLimit(`export:${user.id}`, 10, 60 * 60_000);
  if (!limit.ok) throw new HttpError(429, "You have exported several times recently. Try again later.", "rate_limited");
  const data = await exportUserData(user.id);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="datum-export-${date}.json"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
