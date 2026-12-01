/** Custom exercise lifecycle: create with uploaded media, soft-delete. Scoped by userId. */
import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { exerciseMedia, exercises } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { createCustomExercise, type CustomExerciseInput } from "./exercises";
import { ownedUpload, uploadUrl } from "./owned-uploads";

export class CustomExerciseError extends Error {
  constructor(public field: string | null, message: string) {
    super(message);
    this.name = "CustomExerciseError";
  }
}

/**
 * Creates the exercise, then attaches the media itself: the media kind comes from the
 * upload's sniffed mime type (the URL has no extension), and the upload must belong to
 * this user with the custom-exercise purpose.
 */
export async function createCustomExerciseWithMedia(userId: string, input: Omit<CustomExerciseInput, "mediaUrl">, uploadId?: string | null) {
  const upload = uploadId ? await ownedUpload(userId, uploadId, "exercise_custom") : null;
  if (uploadId && !upload) throw new CustomExerciseError("media", "That file upload was not found. Upload it again.");
  const created = await createCustomExercise(userId, { ...input, mediaUrl: null });
  if (upload) {
    const kind = upload.mime.startsWith("video/") ? "video" : upload.mime === "image/gif" ? "gif" : "image";
    await db.insert(exerciseMedia).values({ id: newId(), exerciseId: created.id, kind, url: uploadUrl(upload.id), alt: `${input.name.trim()} demonstration`, position: 0 });
  }
  return created;
}

/** Soft-deletes one of the user's own custom exercises. History keeps its name. */
export async function softDeleteCustomExercise(userId: string, exerciseId: string): Promise<boolean> {
  const res = await db
    .update(exercises)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(exercises.id, exerciseId), eq(exercises.ownerUserId, userId), isNull(exercises.deletedAt)));
  return res.rowsAffected > 0;
}
