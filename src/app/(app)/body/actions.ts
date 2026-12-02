"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { addProgressPhoto, BodyError, deleteBodyMetric, deleteProgressPhoto, logBodyMetrics, MEASUREMENTS } from "@/server/services/body";
import { todayInTz } from "@/domain/dates";
import { isISODate } from "@/domain/nutrition";
import { CM_PER_IN, toKg } from "@/domain/units";
import { nowDate } from "@/server/clock";

export type BodyFormState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; ok?: boolean; savedAt?: number } | undefined;

// A real calendar day: a date input can be retyped to send "2026-02-31", which would be stored as a
// day that never exists (X-15).
const isoDate = z.string().refine(isISODate, "Enter a valid date.");

/** "" -> undefined, "81,5" -> 81.5, junk -> NaN (rejected by the schema). */
function num(v: FormDataEntryValue | null): number | undefined {
  const s = typeof v === "string" ? v.trim().replace(",", ".") : "";
  return s === "" ? undefined : Number(s);
}

function revalidateBody() {
  revalidatePath("/body");
  revalidatePath("/progress");
  revalidatePath("/");
}

/** Logs (or updates) the day's weigh-in and measurements. Inputs are in the user's units. */
export async function logBodyAction(_: BodyFormState, form: FormData): Promise<BodyFormState> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const imperial = settings.units === "imperial";
  const today = todayInTz(settings.timezone, await nowDate());
  const len = (label: string) =>
    z
      .number({ message: `Enter ${label} as a number.` })
      .refine((v) => Number.isFinite(v), `Enter ${label} as a number.`)
      .refine((v) => v >= (imperial ? 4 : 10) && v <= (imperial ? 120 : 300), `That ${label} looks off. Check the value and unit.`)
      .optional();

  const parsed = z
    .object({
      date: isoDate.refine((d) => d <= today, "The date cannot be in the future.").refine((d) => d >= "1900-01-01", "Enter a valid date."),
      weight: z
        .number({ message: "Enter weight as a number." })
        .refine((v) => Number.isFinite(v), "Enter weight as a number.")
        .refine((v) => v >= (imperial ? 44 : 20) && v <= (imperial ? 880 : 400), "That weight looks off. Check the value and unit.")
        .optional(),
      bodyFat: z
        .number({ message: "Enter body fat as a number." })
        .refine((v) => Number.isFinite(v) && v >= 2 && v <= 75, "Body fat should be between 2 and 75%.")
        .optional(),
      waistCm: len("waist"),
      chestCm: len("chest"),
      hipsCm: len("hips"),
      armCm: len("arm"),
      thighCm: len("thigh"),
      neckCm: len("neck"),
    })
    .safeParse({
      date: form.get("date"),
      weight: num(form.get("weight")),
      bodyFat: num(form.get("bodyFat")),
      ...Object.fromEntries(MEASUREMENTS.map((m) => [m.key, num(form.get(m.key))])),
    });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const v = parsed.data;
  const measurements = Object.fromEntries(
    MEASUREMENTS.map((m) => [m.key, v[m.key] == null ? undefined : imperial ? v[m.key]! * CM_PER_IN : v[m.key]]),
  );
  if (v.weight == null && v.bodyFat == null && Object.values(measurements).every((x) => x == null)) {
    return { fieldErrors: { weight: ["Enter a weight, body fat or at least one measurement."] } };
  }
  await logBodyMetrics(user.id, {
    date: v.date,
    weightKg: v.weight == null ? null : toKg(v.weight, settings.units),
    bodyFatPct: v.bodyFat ?? null,
    ...measurements,
  });
  revalidateBody();
  return { ok: true, savedAt: Date.now() };
}

export async function deleteBodyEntryAction(entryId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const id = z.string().min(1).max(64).safeParse(entryId);
  if (!id.success || !(await deleteBodyMetric(user.id, id.data))) return { error: "That entry was not found. It may already be deleted." };
  revalidateBody();
  return {};
}

const photoSchema = z.object({
  uploadId: z.string().min(1).max(64),
  date: isoDate,
  pose: z.enum(["front", "side", "back", "other"]),
  note: z.string().trim().max(200).optional(),
});

/** Links an uploaded image (purpose progress_photo, owned by the user) as a progress photo. */
export async function addProgressPhotoAction(input: z.input<typeof photoSchema>): Promise<{ error?: string }> {
  const user = await requireUser();
  const parsed = photoSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the photo details." };
  const settings = await getSettings(user.id);
  if (parsed.data.date > todayInTz(settings.timezone, await nowDate())) return { error: "The date cannot be in the future." };
  try {
    await addProgressPhoto(user.id, parsed.data);
  } catch (e) {
    if (e instanceof BodyError) return { error: e.message };
    throw e;
  }
  revalidatePath("/body");
  return {};
}

export async function deleteProgressPhotoAction(photoId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const id = z.string().min(1).max(64).safeParse(photoId);
  if (!id.success || !(await deleteProgressPhoto(user.id, id.data))) return { error: "That photo was not found. It may already be deleted." };
  revalidatePath("/body");
  return {};
}
