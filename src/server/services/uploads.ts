import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { uploads } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, newStorageKey, sniffMime, storage } from "@/server/storage";

export type UploadPurpose = (typeof uploads.$inferInsert)["purpose"];

export class UploadError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
    this.name = "UploadError";
  }
}

/** Media for exercises and programs is visible to every signed-in user; personal files are private. */
const PUBLIC_PURPOSES = new Set<UploadPurpose>(["exercise_media", "program_image"]);

export async function saveUpload(userId: string, file: File, purpose: UploadPurpose, opts: { allowVideo?: boolean } = {}) {
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime) throw new UploadError("Unsupported file. Use JPEG, PNG, WebP or GIF images" + (opts.allowVideo ? ", or MP4/WebM video." : "."));
  const isVideo = mime.startsWith("video/");
  if (isVideo && !opts.allowVideo) throw new UploadError("Video is not allowed here.");
  if (buf.length > (isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) {
    throw new UploadError(`File is too large. Maximum ${isVideo ? "40" : "8"} MB.`, 413);
  }
  const key = newStorageKey(mime);
  await storage.put(key, buf);
  const id = newId();
  await db.insert(uploads).values({
    id,
    userId,
    storageKey: key,
    mime,
    sizeBytes: buf.length,
    purpose,
    visibility: PUBLIC_PURPOSES.has(purpose) ? "public" : "private",
  });
  return { id, url: `/api/uploads/${id}`, mime };
}

/** Returns the file only if the viewer may see it. */
export async function readUpload(viewerId: string, id: string) {
  const row = (await db.select().from(uploads).where(and(eq(uploads.id, id), isNull(uploads.deletedAt))).limit(1))[0];
  if (!row) return null;
  if (row.visibility === "private" && row.userId !== viewerId) return null;
  const data = await storage.get(row.storageKey);
  if (!data) return null;
  return { data, mime: row.mime, size: row.sizeBytes };
}

export async function deleteUpload(userId: string, id: string) {
  const row = (await db.select().from(uploads).where(and(eq(uploads.id, id), eq(uploads.userId, userId))).limit(1))[0];
  if (!row) return false;
  await db.update(uploads).set({ deletedAt: new Date() }).where(eq(uploads.id, id));
  await storage.remove(row.storageKey);
  return true;
}
