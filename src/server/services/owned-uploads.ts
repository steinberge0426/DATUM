/** Ownership lookups for files a user uploaded through POST /api/uploads. */
import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { uploads } from "@/server/db/schema";
import type { UploadPurpose } from "./uploads";

/** The upload row only if it belongs to the user, has the expected purpose and is live. */
export async function ownedUpload(userId: string, uploadId: string, purpose: UploadPurpose) {
  return (
    (
      await db
        .select()
        .from(uploads)
        .where(and(eq(uploads.id, uploadId), eq(uploads.userId, userId), eq(uploads.purpose, purpose), isNull(uploads.deletedAt)))
        .limit(1)
    )[0] ?? null
  );
}

export function uploadUrl(id: string) {
  return `/api/uploads/${id}`;
}
