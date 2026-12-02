"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { changeUnits, ProfileError, removeAvatar, setAvatar, updateName, updateProfileFields } from "@/server/services/profile";
import { feetInchesToCm } from "@/domain/units";

export type ProfileFormState = { ok?: boolean; message?: string; error?: string; fieldErrors?: Record<string, string[] | undefined> } | undefined;

const EQUIPMENT = ["barbell", "dumbbell", "cable", "machine", "smith_machine", "kettlebell", "bands", "pullup_bar", "bench", "bodyweight", "strongman"] as const;

export async function updateNameAction(_: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const user = await requireUser();
  const parsed = z.object({ name: z.string().trim().min(1, "Enter your name.").max(80, "Use at most 80 characters.") }).safeParse({ name: form.get("name") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  await updateName(user.id, parsed.data.name);
  revalidatePath("/", "layout");
  return { ok: true, message: "Name saved." };
}

const optionalNumber = z.preprocess((v) => (v === "" || v == null ? null : Number(String(v).replace(",", "."))), z.number().nullable());

const trainingSchema = z
  .object({
    goal: z.enum(["build_muscle", "get_stronger", "lose_fat", "general_fitness", "athletic"]),
    experience: z.enum(["beginner", "intermediate", "advanced"]),
    daysPerWeek: z.coerce.number().int().min(2).max(6),
    location: z.enum(["commercial_gym", "home_gym", "minimal"]),
    equipment: z.array(z.enum(EQUIPMENT)).min(1, "Pick at least one piece of equipment."),
    units: z.enum(["metric", "imperial"]),
    heightCm: optionalNumber,
    heightFt: optionalNumber,
    heightIn: optionalNumber,
  })
  .transform((v) => {
    let height: number | null = null;
    if (v.units === "metric") height = v.heightCm;
    else if (v.heightFt != null || v.heightIn != null) height = feetInchesToCm(v.heightFt ?? 0, v.heightIn ?? 0);
    return { ...v, height: height == null ? null : Math.round(height * 10) / 10 };
  })
  .refine((v) => v.height == null || (v.height >= 100 && v.height <= 250), { path: ["height"], message: "Enter a height between 100 and 250 cm (3′4″ to 8′2″)." })
  .refine((v) => v.heightIn == null || (v.heightIn >= 0 && v.heightIn < 12), { path: ["height"], message: "Inches go from 0 to 11." });

export async function updateTrainingProfileAction(_: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const user = await requireUser();
  const parsed = trainingSchema.safeParse({
    goal: form.get("goal"),
    experience: form.get("experience"),
    daysPerWeek: form.get("daysPerWeek"),
    location: form.get("location"),
    equipment: form.getAll("equipment"),
    units: form.get("units"),
    heightCm: form.get("heightCm"),
    heightFt: form.get("heightFt"),
    heightIn: form.get("heightIn"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> };
  const v = parsed.data;
  await updateProfileFields(user.id, {
    goal: v.goal,
    experience: v.experience,
    daysPerWeek: v.daysPerWeek,
    location: v.location,
    equipment: [...new Set(v.equipment)],
    heightCm: v.height,
  });
  await changeUnits(user.id, v.units);
  revalidatePath("/", "layout");
  return { ok: true, message: "Training profile saved." };
}

export async function setAvatarAction(uploadId: string): Promise<ProfileFormState> {
  const user = await requireUser();
  const parsed = z.uuid().safeParse(uploadId);
  if (!parsed.success) return { error: "That photo could not be found. Upload it again." };
  try {
    await setAvatar(user.id, parsed.data);
  } catch (e) {
    if (e instanceof ProfileError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeAvatarAction(): Promise<ProfileFormState> {
  const user = await requireUser();
  await removeAvatar(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}
