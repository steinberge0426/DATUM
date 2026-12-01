/**
 * Server clock. Everything that decides "what day is it" goes through here so tests can walk
 * a user through simulated days. Outside production, a `datum_test_now` cookie (ISO date-time
 * or epoch ms) or a DATUM_TEST_NOW env var overrides the real clock; in production both are
 * ignored and this is simply Date.now().
 */
import "server-only";
import { cookies } from "next/headers";

export const TEST_CLOCK_COOKIE = "datum_test_now";

function parse(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const ms = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/** Current time in ms, honouring the test override outside production. */
export async function now(): Promise<number> {
  if (process.env.NODE_ENV === "production") return Date.now();
  try {
    const fromCookie = parse((await cookies()).get(TEST_CLOCK_COOKIE)?.value);
    if (fromCookie != null) return fromCookie;
  } catch {
    /* no request scope (scripts, tests): fall through */
  }
  const fromEnv = parse(process.env.DATUM_TEST_NOW);
  return fromEnv ?? Date.now();
}

export async function nowDate(): Promise<Date> {
  return new Date(await now());
}
