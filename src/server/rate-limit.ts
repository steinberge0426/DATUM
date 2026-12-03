/**
 * Fixed-window rate limiter stored in the database, so it holds across server
 * instances that share the DB. Used for login, signup, password reset and uploads.
 */
import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { rateLimits } from "@/server/db/schema";

export type RateLimitResult = { ok: boolean; retryAfterSec: number };

/**
 * Checks a bucket without consuming an attempt. Use it together with `rateLimit()` when only
 * failures should count (e.g. per-account login throttling must not lock out a user who
 * simply signs in from many devices).
 */
export async function rateLimitPeek(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const now = Date.now();
  const row = (await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1))[0];
  if (!row || now - row.windowStart.getTime() >= windowMs || row.count < limit) return { ok: true, retryAfterSec: 0 };
  return { ok: false, retryAfterSec: Math.ceil((row.windowStart.getTime() + windowMs - now) / 1000) };
}

/**
 * Counts one attempt in a single statement (insert, or reset an expired window, or add one), so
 * two processes sharing the database can never both read "under the limit" and both pass.
 * Attempts past the limit still count; that only matters inside the current window.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const now = Date.now();
  const expired = sql`${rateLimits.windowStart} <= ${now - windowMs}`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, windowStart: new Date(now) })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${expired} then ${now} else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart });
  if (row.count <= limit) return { ok: true, retryAfterSec: 0 };
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((row.windowStart.getTime() + windowMs - now) / 1000)) };
}
