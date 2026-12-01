"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroyCurrentSession } from "@/server/auth/session";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/server/auth/password";
import { rateLimit } from "@/server/rate-limit";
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

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

async function clientKey() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/** Only allow same-site relative redirects after login. */
function safeNext(next: FormDataEntryValue | null): string {
  const v = typeof next === "string" ? next : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/";
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX) }).safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const ip = await clientKey();
  const limit = await rateLimit(`login:${ip}:${parsed.data.email}`, 8, 15 * 60_000);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.` };
  try {
    const user = await authenticate(parsed.data.email, parsed.data.password);
    await createSession(user.id, (await headers()).get("user-agent"));
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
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
  await requestPasswordReset(parsed.data.email);
  return { ok: true, message: "If an account exists for that email, a reset link is on its way. It expires in 1 hour." };
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ token: z.string().min(10).max(200), password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." })
    .safeParse({ token: form.get("token"), password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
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
