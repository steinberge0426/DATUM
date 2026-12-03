/**
 * Accounts list for the admin console: everyone who has signed up, with what an admin needs to
 * look after them (confirmed email, current program, how much they train, when they last signed in).
 * Admin-only by contract: the page and actions check for role admin before calling these. It never selects
 * password hashes, session ids or tokens.
 */
import "server-only";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { AdminError } from "@/server/services/admin-common";
import { profiles, programEnrollments, programs, sessions, users, workouts } from "@/server/db/schema";

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  role: "user" | "coach" | "admin";
  signedUpAt: Date;
  emailConfirmed: boolean;
  onboarded: boolean;
  program: string | null;
  workoutsDone: number;
  lastWorkoutAt: Date | null;
  lastSignInAt: Date | null;
};

/** Newest sign-ups first; `q` matches name or email (case-insensitive, SQLite LIKE). */
export async function listAccounts(opts: { q?: string } = {}): Promise<AdminAccount[]> {
  const q = (opts.q ?? "").trim().slice(0, 80);
  const pattern = `%${q.replace(/[!%_]/g, (c) => `!${c}`)}%`; // `!` escapes LIKE's wildcards
  const done = db
    .select({
      userId: workouts.userId,
      n: sql<number>`count(*)`.as("n"),
      last: sql<number | null>`max(coalesce(${workouts.completedAt}, ${workouts.startedAt}))`.as("last"),
    })
    .from(workouts)
    .where(and(eq(workouts.status, "completed"), isNull(workouts.deletedAt)))
    .groupBy(workouts.userId)
    .as("done");
  const signIn = db
    .select({ userId: sessions.userId, last: sql<number | null>`max(${sessions.createdAt})`.as("last_sign_in") })
    .from(sessions)
    .groupBy(sessions.userId)
    .as("sign_in");
  const active = db
    .select({ userId: programEnrollments.userId, name: sql<string>`max(${programs.name})`.as("program_name") })
    .from(programEnrollments)
    .innerJoin(programs, eq(programs.id, programEnrollments.programId))
    .where(eq(programEnrollments.status, "active"))
    .groupBy(programEnrollments.userId)
    .as("active");

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
      emailVerifiedAt: users.emailVerifiedAt,
      onboardedAt: profiles.onboardedAt,
      program: active.name,
      workoutsDone: done.n,
      lastWorkout: done.last,
      lastSignIn: signIn.last,
    })
    .from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(done, eq(done.userId, users.id))
    .leftJoin(signIn, eq(signIn.userId, users.id))
    .leftJoin(active, eq(active.userId, users.id))
    .where(and(isNull(users.deletedAt), q ? or(sql`${users.name} like ${pattern} escape '!'`, sql`${users.email} like ${pattern} escape '!'`) : undefined))
    .orderBy(desc(users.createdAt));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    signedUpAt: r.createdAt,
    emailConfirmed: r.emailVerifiedAt != null,
    onboarded: r.onboardedAt != null,
    program: r.program ?? null,
    workoutsDone: Number(r.workoutsDone ?? 0),
    lastWorkoutAt: r.lastWorkout == null ? null : new Date(Number(r.lastWorkout)),
    lastSignInAt: r.lastSignIn == null ? null : new Date(Number(r.lastSignIn)),
  }));
}

/** Roles an admin can hand out from the Accounts page. Admin itself is not one of them. */
export const ASSIGNABLE_ROLES = ["user", "coach"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/**
 * Makes an account a member or a coach. Admin-only by contract (the action checks the role).
 * Refuses the admin's own account and other admins, so nobody can lock an admin out from here.
 * The role is read from the database on every request, so the change applies at once.
 */
export async function setAccountRole(actorId: string, targetId: string, role: AssignableRole): Promise<{ role: AssignableRole }> {
  if (targetId === actorId) throw new AdminError("You can't change your own role.");
  const target = (
    await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(and(eq(users.id, targetId), isNull(users.deletedAt)))
      .limit(1)
  )[0];
  if (!target) throw new AdminError("That account no longer exists.", "not_found");
  if (target.role === "admin") throw new AdminError("Admin accounts can't be changed here.", "locked");
  if (target.role !== role) await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, targetId));
  return { role };
}
