"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { destroyAllSessions, destroyCurrentSession, destroyOtherSessions } from "@/server/auth/session";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/server/auth/password";
import { rateLimit } from "@/server/rate-limit";
import { AuthError, changePassword } from "@/server/services/auth-service";
import { isValidTimeZone } from "@/server/services/settings";
import { changeUnits, updateSettings } from "@/server/services/profile";
import { AccountError, deleteAccount } from "@/server/services/account";

export type SettingsResult = { ok?: boolean; error?: string; message?: string; fieldErrors?: Record<string, string[] | undefined> } | undefined;

const increment = z.number().min(0.25, "Use at least 0.25.").max(50, "Use at most 50.");

const patchSchema = z
  .object({
    units: z.enum(["metric", "imperial"]),
    restTimerDefaultSec: z.number().int().min(15).max(600),
    restTimerAutoStart: z.boolean(),
    restTimerSound: z.boolean(),
    effortScale: z.enum(["rir", "rpe"]),
    oneRmFormula: z.enum(["epley", "brzycki", "lombardi", "oconner"]),
    theme: z.enum(["dark", "light", "system"]),
    weekStartsOn: z.union([z.literal(0), z.literal(1)]),
    timezone: z.string().max(64).refine((tz) => isValidTimeZone(tz), "Choose a valid time zone."),
    profileVisibility: z.enum(["private", "followers", "public"]),
    notificationPrefs: z
      .object({
        workoutReminders: z.boolean(),
        reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 07:00."),
        programMilestones: z.boolean(),
        personalRecords: z.boolean(),
        streakReminders: z.boolean(),
        programUpdates: z.boolean(),
      })
      .partial()
      .strict(),
    progressionPrefs: z
      .object({
        style: z.enum(["conservative", "standard", "aggressive"]),
        upperIncrement: increment,
        lowerIncrement: increment,
        accessoryIncrement: increment,
      })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

export type SettingsPatchInput = z.input<typeof patchSchema>;

/** Saves one or more settings. Called by auto-saving controls. */
export async function updateSettingsAction(patch: SettingsPatchInput): Promise<SettingsResult> {
  const user = await requireUser();
  const parsed = patchSchema.safeParse(patch);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "That value is not allowed." };
  const { units, ...rest } = parsed.data;
  if (units) await changeUnits(user.id, units);
  if (Object.keys(rest).length) await updateSettings(user.id, rest);
  revalidatePath("/", "layout");
  return { ok: true };
}

const password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

export async function changePasswordAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const user = await requireUser();
  const parsed = z
    .object({ current: z.string().min(1, "Enter your current password.").max(PASSWORD_MAX), next: password, confirm: z.string() })
    .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords do not match." })
    .refine((v) => v.next !== v.current, { path: ["next"], message: "Choose a password you have not used here." })
    .safeParse({ current: form.get("current"), next: form.get("next"), confirm: form.get("confirm") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`change-password:${user.id}`, 5, 15 * 60_000);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.` };
  try {
    await changePassword(user.id, parsed.data.current, parsed.data.next);
  } catch (e) {
    if (e instanceof AuthError) return { fieldErrors: { current: [e.message] } };
    throw e;
  }
  // A new password invalidates every other device; this session stays signed in.
  await destroyOtherSessions(user.id);
  return { ok: true, message: "Password changed. Other devices were signed out." };
}

export async function signOutEverywhereAction() {
  const user = await requireUser();
  await destroyAllSessions(user.id);
  await destroyCurrentSession();
  redirect("/login");
}

export async function deleteAccountAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const user = await requireUser();
  const parsed = z
    .object({ password: z.string().min(1, "Enter your password to confirm.").max(PASSWORD_MAX) })
    .safeParse({ password: form.get("password") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`delete-account:${user.id}`, 5, 15 * 60_000);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.` };
  try {
    await deleteAccount(user.id, parsed.data.password);
  } catch (e) {
    if (e instanceof AccountError) return { fieldErrors: { password: [e.message] } };
    throw e;
  }
  await destroyCurrentSession();
  redirect("/signup");
}
