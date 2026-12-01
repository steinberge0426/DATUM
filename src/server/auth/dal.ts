/**
 * Data Access Layer entry point for identity. Every server read of user-owned data
 * starts with `requireUser()` and scopes queries by the returned `user.id`; IDs that
 * arrive from the client are never trusted on their own.
 */
import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { readSessionToken, validateSessionToken, type SessionUser } from "./session";

/** Per-request memoised session lookup. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Session reads are request-time work: opt out of prerendering explicitly so the
  // time-based expiry checks below never run during a static prerender.
  await connection();
  const token = await readSessionToken();
  if (!token) return null;
  return validateSessionToken(token);
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  // 404 rather than 403: non-admins should not learn the admin area exists.
  if (user.role !== "admin" && user.role !== "coach") notFound();
  return user;
}

export function isAdmin(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  return user?.role === "admin" || user?.role === "coach";
}

/** For route handlers: returns null instead of redirecting. */
export async function apiUser(): Promise<SessionUser | null> {
  return getCurrentUser();
}
