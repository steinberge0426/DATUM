/**
 * Account lifecycle (cookie-free so it can be tested and reused by scripts).
 * Route handlers / server actions own cookies and call into this module.
 */
import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { authTokens, sessions, users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { generateToken, hashToken, newId } from "@/server/auth/tokens";
import { appUrl, sendMail } from "@/server/mail";
import { ensureUserRows, isValidTimeZone } from "./settings";

export class AuthError extends Error {
  constructor(
    public code: "email_taken" | "invalid_credentials" | "invalid_token" | "rate_limited",
    message: string,
  ) {
    super(message);
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function registerUser(input: { email: string; password: string; name: string; timezone?: string }) {
  const email = normalizeEmail(input.email);
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length) throw new AuthError("email_taken", "An account with this email already exists.");
  const id = newId();
  await db.insert(users).values({
    id,
    email,
    name: input.name.trim(),
    passwordHash: await hashPassword(input.password),
  });
  await ensureUserRows(id, { timezone: isValidTimeZone(input.timezone) ? input.timezone : "UTC" });
  await sendVerificationEmail(id, email);
  return { id, email, name: input.name.trim() };
}

export async function authenticate(emailRaw: string, password: string) {
  const email = normalizeEmail(emailRaw);
  const user = (await db.select().from(users).where(and(eq(users.email, email), isNull(users.deletedAt))).limit(1))[0];
  const ok = await verifyPassword(password, user?.passwordHash);
  if (!user || !ok) throw new AuthError("invalid_credentials", "Email or password is incorrect.");
  return user;
}

async function issueToken(userId: string, kind: "verify_email" | "reset_password", ttlMs: number) {
  const token = generateToken();
  // Invalidate older unused tokens of the same kind.
  await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.userId, userId), eq(authTokens.kind, kind), isNull(authTokens.usedAt)));
  await db.insert(authTokens).values({ id: hashToken(token), userId, kind, expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

async function consumeToken(token: string, kind: "verify_email" | "reset_password") {
  const row = (
    await db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.id, hashToken(token)),
          eq(authTokens.kind, kind),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, new Date()),
        ),
      )
      .limit(1)
  )[0];
  if (!row) throw new AuthError("invalid_token", "This link is invalid or has expired.");
  await db.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, row.id));
  return row.userId;
}

export async function sendVerificationEmail(userId: string, email: string) {
  const token = await issueToken(userId, "verify_email", 48 * 60 * 60 * 1000);
  const link = appUrl(`/verify-email?token=${encodeURIComponent(token)}`);
  await sendMail({
    to: email,
    subject: "Confirm your email for DATUM",
    text: `Confirm your email address to secure your account:\n\n${link}\n\nThis link expires in 48 hours. If you did not create an account, ignore this email.`,
    html: `<p>Confirm your email address to secure your account.</p><p><a href="${link}">Confirm email</a></p><p>This link expires in 48 hours. If you did not create an account, ignore this email.</p>`,
  });
}

export async function verifyEmail(token: string) {
  const userId = await consumeToken(token, "verify_email");
  await db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  return userId;
}

/** Always resolves (no account enumeration). */
export async function requestPasswordReset(emailRaw: string) {
  const email = normalizeEmail(emailRaw);
  const user = (await db.select().from(users).where(and(eq(users.email, email), isNull(users.deletedAt))).limit(1))[0];
  if (!user) return;
  const token = await issueToken(user.id, "reset_password", 60 * 60 * 1000);
  const link = appUrl(`/reset-password?token=${encodeURIComponent(token)}`);
  await sendMail({
    to: email,
    subject: "Reset your DATUM password",
    text: `Use this link to choose a new password:\n\n${link}\n\nThe link expires in 1 hour. If you did not ask for a reset, you can ignore this email.`,
    html: `<p>Use this link to choose a new password.</p><p><a href="${link}">Reset password</a></p><p>The link expires in 1 hour. If you did not ask for a reset, you can ignore this email.</p>`,
  });
}

export async function resetPassword(token: string, newPassword: string) {
  const userId = await consumeToken(token, "reset_password");
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), updatedAt: new Date() })
    .where(eq(users.id, userId));
  // A reset signs out every device.
  await db.delete(sessions).where(eq(sessions.userId, userId));
  return userId;
}

export async function changePassword(userId: string, current: string, next: string) {
  const user = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!user || !(await verifyPassword(current, user.passwordHash))) {
    throw new AuthError("invalid_credentials", "Current password is incorrect.");
  }
  await db.update(users).set({ passwordHash: await hashPassword(next), updatedAt: new Date() }).where(eq(users.id, userId));
}
