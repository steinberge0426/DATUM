/**
 * Fixed-window rate limiter stored in the database, so it holds across server
 * instances that share the DB. Used for login, signup, password reset and uploads.
 */
import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { rateLimits } from "@/server/db/schema";

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const row = (await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1))[0];
  if (!row || now - row.windowStart.getTime() >= windowMs) {
    await db
      .insert(rateLimits)
      .values({ key, count: 1, windowStart: new Date(now) })
      .onConflictDoUpdate({ target: rateLimits.key, set: { count: 1, windowStart: new Date(now) } });
    return { ok: true, retryAfterSec: 0 };
  }
  if (row.count >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((row.windowStart.getTime() + windowMs - now) / 1000) };
  }
  await db.update(rateLimits).set({ count: sql`${rateLimits.count} + 1` }).where(eq(rateLimits.key, key));
  return { ok: true, retryAfterSec: 0 };
}
