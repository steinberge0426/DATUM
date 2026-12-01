import { HttpError, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { saveUpload, UploadError, type UploadPurpose } from "@/server/services/uploads";

const PURPOSES: UploadPurpose[] = ["exercise_media", "program_image", "progress_photo", "avatar", "exercise_custom"];
const ADMIN_ONLY: UploadPurpose[] = ["exercise_media", "program_image"];

/** multipart/form-data: file, purpose. Returns { id, url, mime }. */
export const POST = route(async ({ req, user }) => {
  const limit = await rateLimit(`upload:${user.id}`, 30, 60 * 60_000);
  if (!limit.ok) throw new HttpError(429, "Upload limit reached. Try again later.", "rate_limited");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 42 * 1024 * 1024) throw new HttpError(413, "File is too large.", "too_large");
  const form = await req.formData().catch(() => null);
  if (!form) throw new HttpError(400, "Expected a file upload.", "bad_request");
  const file = form.get("file");
  const purpose = String(form.get("purpose") ?? "") as UploadPurpose;
  if (!(file instanceof File)) throw new HttpError(400, "No file attached.", "bad_request");
  if (!PURPOSES.includes(purpose)) throw new HttpError(422, "Unknown upload purpose.", "invalid");
  if (ADMIN_ONLY.includes(purpose) && user.role !== "admin" && user.role !== "coach") throw new HttpError(404, "Not found.", "not_found");
  try {
    return await saveUpload(user.id, file, purpose, { allowVideo: purpose === "exercise_media" || purpose === "exercise_custom" });
  } catch (e) {
    if (e instanceof UploadError) throw new HttpError(e.status, e.message, "invalid_file");
    throw e;
  }
});
