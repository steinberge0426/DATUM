import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupDb, makeUser } from "./helpers";

let env: Awaited<ReturnType<typeof setupDb>>;
beforeAll(async () => {
  env = await setupDb();
});
afterAll(() => env.cleanup());

describe("authentication", () => {
  it("registers with a scrypt hash, never the plain password", async () => {
    const S = await import("@/server/db/schema");
    const u = await makeUser("ada@example.com");
    const row = (await env.db.select().from(S.users).where(eq(S.users.id, u.id)))[0];
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(row.passwordHash).not.toContain("correct horse");
    expect(row.emailVerifiedAt).toBeNull();
  });

  it("rejects duplicate emails case-insensitively", async () => {
    await expect(makeUser("ADA@example.com")).rejects.toMatchObject({ code: "email_taken" });
  });

  it("authenticates the right password and rejects the wrong one with a generic error", async () => {
    const { authenticate } = await import("@/server/services/auth-service");
    await expect(authenticate("ada@example.com", "correct horse battery")).resolves.toMatchObject({ email: "ada@example.com" });
    await expect(authenticate("ada@example.com", "wrong password")).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(authenticate("nobody@example.com", "whatever123")).rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("verifies email with a single-use token delivered by the mailer", async () => {
    const S = await import("@/server/db/schema");
    const { verifyEmail } = await import("@/server/services/auth-service");
    const mail = (await env.db.select().from(S.mailOutbox).where(eq(S.mailOutbox.to, "ada@example.com")))[0];
    const token = decodeURIComponent(mail.text.match(/token=([^\s]+)/)![1]);
    const userId = await verifyEmail(token);
    const row = (await env.db.select().from(S.users).where(eq(S.users.id, userId)))[0];
    expect(row.emailVerifiedAt).not.toBeNull();
    await expect(verifyEmail(token)).rejects.toMatchObject({ code: "invalid_token" });
  });

  it("resets a password, consumes the token and signs out every session", async () => {
    const S = await import("@/server/db/schema");
    const A = await import("@/server/services/auth-service");
    const { validateSessionToken } = await import("@/server/auth/session");
    const { generateToken, hashToken } = await import("@/server/auth/tokens");
    const user = (await env.db.select().from(S.users).where(eq(S.users.email, "ada@example.com")))[0];
    const sessionToken = generateToken();
    await env.db.insert(S.sessions).values({ id: hashToken(sessionToken), userId: user.id, expiresAt: new Date(Date.now() + 86_400_000) });
    expect(await validateSessionToken(sessionToken)).toMatchObject({ id: user.id });

    await A.requestPasswordReset("ada@example.com");
    const mails = await env.db.select().from(S.mailOutbox).where(eq(S.mailOutbox.subject, "Reset your DATUM password"));
    const token = decodeURIComponent(mails[mails.length - 1].text.match(/token=([^\s]+)/)![1]);
    await A.resetPassword(token, "a brand new passphrase");
    await expect(A.authenticate("ada@example.com", "a brand new passphrase")).resolves.toBeTruthy();
    await expect(A.authenticate("ada@example.com", "correct horse battery")).rejects.toBeTruthy();
    await expect(A.resetPassword(token, "again again again")).rejects.toMatchObject({ code: "invalid_token" });
    expect(await validateSessionToken(sessionToken)).toBeNull();
  });

  it("does not reveal whether an email exists on reset requests", async () => {
    const { requestPasswordReset } = await import("@/server/services/auth-service");
    await expect(requestPasswordReset("ghost@example.com")).resolves.toBeUndefined();
  });

  it("rejects expired sessions", async () => {
    const S = await import("@/server/db/schema");
    const { validateSessionToken } = await import("@/server/auth/session");
    const { generateToken, hashToken } = await import("@/server/auth/tokens");
    const user = (await env.db.select().from(S.users).where(eq(S.users.email, "ada@example.com")))[0];
    const t = generateToken();
    await env.db.insert(S.sessions).values({ id: hashToken(t), userId: user.id, expiresAt: new Date(Date.now() - 1000) });
    expect(await validateSessionToken(t)).toBeNull();
  });
});
