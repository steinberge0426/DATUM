"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroyCurrentSession } from "@/server/auth/session";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/server/auth/password";
import { rateLimit, rateLimitPeek } from "@/server/rate-limit";
import {
  AuthError,
  authenticate,
  registerUser,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
} from "@/server/services/auth-service";
import { getCurrentUser } from "@/server/auth/dal";

export type FormState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; ok?: boolean; message?: string } | undefined;

// Same rule as the browser's <input type="email"> (dotless domains such as admin@test are allowed),
// so the server never rejects what the form already accepted.
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+$/, "Enter a valid email address.");
const password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

/**
 * Best-effort client address for rate-limit buckets. `X-Forwarded-For` is a list the client
 * can start and every proxy appends to, so only the LAST hop (added by our own reverse
 * proxy) is trusted; the leftmost entry is attacker-controlled. Buckets that must hold
 * against header rotation are keyed by account as well (see loginAction).
 */
async function clientKey() {
  const h = await headers();
  const hops = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // TRUSTED_PROXY_HOPS: how many trailing entries our own infrastructure appends (CDN + load
  // balancer = 2). Default 1. The entry just inside that many hops is the client.
  const trusted = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS ?? 1) || 1);
  return hops[hops.length - trusted] || h.get("x-real-ip") || "local";
}

const LOGIN_WINDOW_MS = 15 * 60_000;
/** Failed attempts per account (any client) before the account is throttled. */
const LOGIN_PER_ACCOUNT = 20;

/**
 * Only allow same-site relative redirects after login. Browsers strip tab/newline characters
 * and treat backslashes as slashes while parsing a URL, so `/\t/evil.example` turns into the
 * protocol-relative `//evil.example` after a plain prefix check. Control characters and
 * backslashes are refused outright and the result is re-parsed against a dummy origin.
 */
function safeNext(next: FormDataEntryValue | null): string {
  const v = typeof next === "string" ? next : "";
  if (!v.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(v)) return "/";
  try {
    const u = new URL(v, "http://datum.invalid");
    if (u.origin !== "http://datum.invalid") return "/";
    const out = `${u.pathname}${u.search}${u.hash}`;
    // Dot-segment normalisation can leave a protocol-relative path behind (`/.//evil` -> `//evil`).
    if (out.startsWith("//") || out.startsWith("/\\")) return "/";
    return out;
  } catch {
    return "/";
  }
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX) }).safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const ip = await clientKey();
  const tooMany = (retryAfterSec: number) => ({ error: `Too many attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minutes.` });
  // Per client+account (counts every attempt) and per account (counts failures only, so a
  // header-rotating attacker still runs into a wall while multi-device users are unaffected).
  const accountKey = `login-account:${parsed.data.email}`;
  const perAccount = await rateLimitPeek(accountKey, LOGIN_PER_ACCOUNT, LOGIN_WINDOW_MS);
  if (!perAccount.ok) return tooMany(perAccount.retryAfterSec);
  const limit = await rateLimit(`login:${ip}:${parsed.data.email}`, 8, LOGIN_WINDOW_MS);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  try {
    const user = await authenticate(parsed.data.email, parsed.data.password);
    await createSession(user.id, (await headers()).get("user-agent"));
  } catch (e) {
    if (e instanceof AuthError) {
      await rateLimit(accountKey, LOGIN_PER_ACCOUNT, LOGIN_WINDOW_MS);
      return { error: e.message };
    }
    throw e;
  }
  redirect(safeNext(form.get("next")));
}

export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Enter your name.").max(80),
      email,
      password,
      timezone: z.string().max(64).optional(),
    })
    .safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password"), timezone: form.get("timezone") ?? undefined });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`signup:${await clientKey()}`, 5, 60 * 60_000);
  if (!limit.ok) return { error: "Too many sign-ups from this network. Try again later." };
  try {
    const user = await registerUser(parsed.data);
    await createSession(user.id, (await headers()).get("user-agent"));
  } catch (e) {
    if (e instanceof AuthError) return { fieldErrors: { email: [e.message] } };
    throw e;
  }
  redirect("/onboarding");
}

export async function logoutAction() {
  await destroyCurrentSession();
  redirect("/login");
}

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email }).safeParse({ email: form.get("email") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`reset:${await clientKey()}`, 5, 60 * 60_000);
  if (!limit.ok) return { error: "Too many requests. Try again later." };
  // Per address too, so one mailbox cannot be flooded from rotating clients. Silent on purpose
  // (the response must not reveal whether the account exists).
  const perEmail = await rateLimit(`reset-email:${parsed.data.email}`, 3, 60 * 60_000);
  if (perEmail.ok) await requestPasswordReset(parsed.data.email);
  return { ok: true, message: "If an account exists for that email, a reset link is on its way. It expires in 1 hour." };
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ token: z.string().min(10).max(200), password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." })
    .safeParse({ token: form.get("token"), password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`reset-token:${await clientKey()}`, 20, 15 * 60_000);
  if (!limit.ok) return { error: "Too many attempts. Request a new reset link and try again later." };
  try {
    await resetPassword(parsed.data.token, parsed.data.password);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  return { ok: true, message: "Password updated. Sign in with your new password." };
}

export async function resendVerificationAction(): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.emailVerified) return { ok: true, message: "Your email is already confirmed." };
  const limit = await rateLimit(`verify:${user.id}`, 3, 60 * 60_000);
  if (!limit.ok) return { error: "You have requested several links recently. Check your inbox or try later." };
  await sendVerificationEmail(user.id, user.email);
  return { ok: true, message: `We sent a new confirmation link to ${user.email}.` };
}
