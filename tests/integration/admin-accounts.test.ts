/**
 * The admin Accounts list: everyone who signed up, newest first, with confirmed email, onboarding,
 * current program, completed workouts, last workout and last sign-in; search by name or email;
 * deleted accounts left out; no password hash or session data in what it returns.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupDb, uid } from "./helpers";
import { newUser, seedLibrary, seedProgram } from "./qa-seed";

let env: Awaited<ReturnType<typeof setupDb>>;
let lifter: { id: string };
let fresh: { id: string };

beforeAll(async () => {
  env = await setupDb();
  const S = await import("@/server/db/schema");
  const exId = await seedLibrary();
  const programId = await seedProgram("first-barbell", exId);
  const { registerUser } = await import("@/server/services/auth-service");

  lifter = await newUser("dana@example.com");
  await env.db.update(S.users).set({ name: "Dana Reyes", emailVerifiedAt: new Date("2026-06-01T09:00:00Z"), createdAt: new Date("2026-06-01T08:00:00Z") }).where(eq(S.users.id, lifter.id));
  await (await import("@/server/services/programs")).enroll(lifter.id, programId);
  const base = { userId: lifter.id, name: "Day A", startedAt: new Date("2026-06-02T17:00:00Z") };
  await env.db.insert(S.workouts).values([
    { id: uid(), ...base, status: "completed", completedAt: new Date("2026-06-02T18:00:00Z") },
    { id: uid(), ...base, status: "completed", startedAt: new Date("2026-06-04T17:00:00Z"), completedAt: new Date("2026-06-04T18:10:00Z") },
    { id: uid(), ...base, status: "completed", completedAt: new Date("2026-06-05T18:00:00Z"), deletedAt: new Date() }, // deleted: not counted
    { id: uid(), ...base, status: "in_progress", startedAt: new Date("2026-06-06T17:00:00Z") }, // open: not counted
  ]);
  await env.db.insert(S.sessions).values([
    { id: uid(), userId: lifter.id, expiresAt: new Date("2027-01-01"), createdAt: new Date("2026-06-03T07:00:00Z") },
    { id: uid(), userId: lifter.id, expiresAt: new Date("2027-01-01"), createdAt: new Date("2026-06-06T07:00:00Z") },
  ]);

  fresh = await registerUser({ email: "new_100%@example.com", password: "correct horse battery", name: "Sam O'Neil", timezone: "UTC" });
  await env.db.update(S.users).set({ createdAt: new Date("2026-06-10T08:00:00Z") }).where(eq(S.users.id, fresh.id));

  const gone = await registerUser({ email: "gone@example.com", password: "correct horse battery", name: "Gone", timezone: "UTC" });
  await env.db.update(S.users).set({ deletedAt: new Date() }).where(eq(S.users.id, gone.id));
});
afterAll(() => env.cleanup());

describe("listAccounts", () => {
  it("lists every live account, newest first, with what an admin needs", async () => {
    const { listAccounts } = await import("@/server/services/admin-accounts");
    const rows = await listAccounts();
    expect(rows.map((r) => r.name)).toEqual(["Sam O'Neil", "Dana Reyes"]);
    expect(rows[1]).toMatchObject({
      email: "dana@example.com",
      role: "user",
      emailConfirmed: true,
      onboarded: true,
      program: "First Barbell",
      workoutsDone: 2,
      lastWorkoutAt: new Date("2026-06-04T18:10:00Z"),
      lastSignInAt: new Date("2026-06-06T07:00:00Z"),
    });
    expect(rows[0]).toMatchObject({ emailConfirmed: false, onboarded: false, program: null, workoutsDone: 0, lastWorkoutAt: null, lastSignInAt: null });
  });

  it("never returns password hashes, tokens or session ids", async () => {
    const { listAccounts } = await import("@/server/services/admin-accounts");
    const keys = Object.keys((await listAccounts())[0]).sort();
    expect(keys).toEqual(["email", "emailConfirmed", "id", "lastSignInAt", "lastWorkoutAt", "name", "onboarded", "program", "role", "signedUpAt", "workoutsDone"]);
  });

  it("searches name or email, case-insensitively, with % and _ taken literally", async () => {
    const { listAccounts } = await import("@/server/services/admin-accounts");
    expect((await listAccounts({ q: "DANA" })).map((r) => r.name)).toEqual(["Dana Reyes"]);
    expect((await listAccounts({ q: "reyes" })).map((r) => r.name)).toEqual(["Dana Reyes"]);
    expect((await listAccounts({ q: "100%" })).map((r) => r.name)).toEqual(["Sam O'Neil"]);
    expect(await listAccounts({ q: "%" })).toHaveLength(1);
    expect(await listAccounts({ q: "_" })).toHaveLength(1);
    expect(await listAccounts({ q: "gone" })).toHaveLength(0);
  });
});

describe("setAccountRole", () => {
  const roleOf = async (id: string) => {
    const S = await import("@/server/db/schema");
    return (await env.db.select({ role: S.users.role }).from(S.users).where(eq(S.users.id, id)))[0]?.role;
  };

  it("makes a member a coach and back again", async () => {
    const { setAccountRole } = await import("@/server/services/admin-accounts");
    const actor = await newUser("boss@example.com");
    await expect(setAccountRole(actor.id, lifter.id, "coach")).resolves.toEqual({ role: "coach" });
    expect(await roleOf(lifter.id)).toBe("coach");
    await expect(setAccountRole(actor.id, lifter.id, "coach")).resolves.toEqual({ role: "coach" }); // no-op is fine
    await setAccountRole(actor.id, lifter.id, "user");
    expect(await roleOf(lifter.id)).toBe("user");
  });

  it("refuses the admin's own account, other admins and deleted or unknown accounts", async () => {
    const S = await import("@/server/db/schema");
    const { setAccountRole } = await import("@/server/services/admin-accounts");
    const actor = await newUser("boss2@example.com");
    const other = await newUser("other-admin@example.com");
    await env.db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, other.id));
    await expect(setAccountRole(actor.id, actor.id, "coach")).rejects.toThrow("You can't change your own role.");
    await expect(setAccountRole(actor.id, other.id, "user")).rejects.toThrow("Admin accounts can't be changed here.");
    expect(await roleOf(other.id)).toBe("admin");
    const gone = (await env.db.select({ id: S.users.id }).from(S.users).where(eq(S.users.email, "gone@example.com")))[0];
    await expect(setAccountRole(actor.id, gone.id, "coach")).rejects.toThrow("That account no longer exists.");
    await expect(setAccountRole(actor.id, uid(), "coach")).rejects.toThrow("That account no longer exists.");
  });
});
