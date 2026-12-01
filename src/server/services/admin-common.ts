/** Shared helpers for the admin services. */
import "server-only";
import { and, count, eq, isNull, or } from "drizzle-orm";
import { db } from "@/server/db";
import { exerciseMedia, programs, uploads } from "@/server/db/schema";
import { storage } from "@/server/storage";

export class AdminError extends Error {
  constructor(message: string, public code: "not_found" | "invalid" | "conflict" | "locked" = "invalid") {
    super(message);
    this.name = "AdminError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

/** Soft-deletes an admin upload and removes its file once no exercise media or program points at it. */
export async function releaseUploadUrl(url: string | null | undefined) {
  const match = url ? /^\/api\/uploads\/([0-9a-f-]{36})$/i.exec(url) : null;
  if (!url || !match) return;
  const [{ n: mediaRefs }] = await db
    .select({ n: count() })
    .from(exerciseMedia)
    .where(or(eq(exerciseMedia.url, url), eq(exerciseMedia.posterUrl, url)));
  const [{ n: programRefs }] = await db.select({ n: count() }).from(programs).where(eq(programs.imageUrl, url));
  if (mediaRefs + programRefs > 0) return;
  const up = (await db.select().from(uploads).where(and(eq(uploads.id, match[1]), isNull(uploads.deletedAt))).limit(1))[0];
  if (!up || (up.purpose !== "exercise_media" && up.purpose !== "program_image")) return;
  await db.update(uploads).set({ deletedAt: new Date() }).where(eq(uploads.id, up.id));
  // Cleanup only: a missing file must not turn a finished edit into an error.
  await storage.remove(up.storageKey).catch(() => undefined);
}
