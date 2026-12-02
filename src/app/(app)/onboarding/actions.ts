"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { saveOnboarding } from "@/server/services/profile";
import { enroll } from "@/server/services/programs";
import { getProgramById } from "@/server/services/program-content";

export type ActionResult = { ok?: boolean; error?: string } | undefined;

const EQUIPMENT = ["barbell", "dumbbell", "cable", "machine", "smith_machine", "kettlebell", "bands", "pullup_bar", "bench", "bodyweight", "strongman"] as const;

const onboardingSchema = z
  .object({
    goal: z.enum(["build_muscle", "get_stronger", "lose_fat", "general_fitness", "athletic"]),
    experience: z.enum(["beginner", "intermediate", "advanced"]),
    daysPerWeek: z.number().int().min(2).max(6),
    equipment: z.array(z.enum(EQUIPMENT)).min(1, "Pick at least one piece of equipment.").max(EQUIPMENT.length),
    location: z.enum(["commercial_gym", "home_gym", "minimal"]),
    units: z.enum(["metric", "imperial"]),
    bodyweight: z.number().positive().nullable(),
    heightCm: z.number().min(100, "Enter a height between 100 and 250 cm.").max(250, "Enter a height between 100 and 250 cm.").nullable(),
  })
  .refine((v) => v.bodyweight == null || (v.units === "metric" ? v.bodyweight >= 30 && v.bodyweight <= 300 : v.bodyweight >= 66 && v.bodyweight <= 660), {
    path: ["bodyweight"],
    message: "Enter a realistic bodyweight.",
  });

export async function saveOnboardingAction(input: z.input<typeof onboardingSchema>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your answers and try again." };
  const a = parsed.data;
  await saveOnboarding(user.id, { ...a, equipment: [...new Set(a.equipment)] });
  revalidatePath("/", "layout");
  redirect("/onboarding/recommendations");
}

/** Start a recommended program on its default training days, from today. */
export async function startRecommendedAction(programId: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.uuid().safeParse(programId);
  if (!parsed.success) return { error: "This program is no longer available." };
  const program = await getProgramById(parsed.data);
  if (!program || program.status !== "published") return { error: "This program is no longer available." };
  try {
    await enroll(user.id, program.id, { trainingWeekdays: program.defaultWeekdays });
  } catch {
    return { error: "Could not start the program. Try again." };
  }
  revalidatePath("/", "layout");
  redirect("/");
}
