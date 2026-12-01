import { HttpError, route } from "@/server/http";
import { readUpload } from "@/server/services/uploads";

/** Serves an uploaded file after a visibility check. Never sniffable as HTML. */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw new HttpError(404, "Not found.", "not_found");
  const file = await readUpload(user.id, params.id);
  if (!file) throw new HttpError(404, "Not found.", "not_found");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Content-Length": String(file.size),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=86400",
    },
  });
});
