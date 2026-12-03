/**
 * The database rate limiter (security hand-off from round 2): one attempt is counted in a single
 * statement, so a burst can never let more than the limit through, an expired window starts over,
 * and `rateLimitPeek` never consumes an attempt.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@libsql/client";
import { setupDb } from "./helpers";

let env: Awaited<ReturnType<typeof setupDb>>;
beforeAll(async () => {
  env = await setupDb();
});
afterAll(() => {
  vi.useRealTimers();
  env.cleanup();
});

describe("rateLimit", () => {
  it("lets exactly the limit through in a window, then says how long to wait", async () => {
    const { rateLimit } = await import("@/server/rate-limit");
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await rateLimit("t:seq", 3, 60_000));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false, false]);
    expect(results[3].retryAfterSec).toBeGreaterThan(0);
    expect(results[3].retryAfterSec).toBeLessThanOrEqual(60);
  });

  it("starts a fresh window once the old one has expired", async () => {
    const { rateLimit } = await import("@/server/rate-limit");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T10:00:00Z"));
    for (let i = 0; i < 3; i++) expect((await rateLimit("t:win", 3, 60_000)).ok).toBe(true);
    expect((await rateLimit("t:win", 3, 60_000)).ok).toBe(false);
    vi.setSystemTime(new Date("2026-06-01T10:01:00Z"));
    expect((await rateLimit("t:win", 3, 60_000)).ok).toBe(true);
    expect((await rateLimit("t:win", 3, 60_000)).ok).toBe(true);
    vi.useRealTimers();
  });

  it("a burst of 20 at once passes exactly 12, also from a second connection to the same file", async () => {
    const { rateLimit } = await import("@/server/rate-limit");
    const burst = await Promise.all(Array.from({ length: 20 }, () => rateLimit("t:burst", 12, 60_000)));
    expect(burst.filter((r) => r.ok)).toHaveLength(12);
    // A second process sharing the file sees the same count and is refused too.
    const other = createClient({ url: process.env.DATABASE_URL! });
    const row = (await other.execute({ sql: "select count from rate_limits where key = ?", args: ["t:burst"] })).rows[0];
    expect(Number(row.count)).toBe(20);
    other.close();
    expect((await rateLimit("t:burst", 12, 60_000)).ok).toBe(false);
  });

  it("peek never consumes an attempt", async () => {
    const { rateLimit, rateLimitPeek } = await import("@/server/rate-limit");
    for (let i = 0; i < 4; i++) expect((await rateLimitPeek("t:peek", 2, 60_000)).ok).toBe(true);
    await rateLimit("t:peek", 2, 60_000);
    await rateLimit("t:peek", 2, 60_000);
    expect((await rateLimitPeek("t:peek", 2, 60_000)).ok).toBe(false);
  });
});
