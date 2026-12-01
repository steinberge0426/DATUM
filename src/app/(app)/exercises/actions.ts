"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { rateLimit } from "@/server/rate-limit";
import { CustomExerciseError, createCustomExerciseWithMedia, softDeleteCustomExercise } from "@/server/services/exercise-library";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL } from "@/lib/format";
import type { Equipment, MuscleGroup, TrackingType } from "@/server/db/schema";

export type ExerciseFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;

const MUSCLES = Object.keys(MUSCLE_LABELS) as [MuscleGroup, ...MuscleGroup[]];
const EQUIPMENT = Object.keys(EQUIPMENT_LABEL) as [Equipment, ...Equipment[]];
const TRACKING = ["weight_reps", "bodyweight_reps", "reps", "duration", "distance", "calories"] as const satisfies readonly TrackingType[];
const PATTERNS = [
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "squat",
  "hinge",
  "lunge",
  "isolation_upper",
  "isolation_lower",
  "core",
  "carry",
  "conditioning",
] as const;

const schema = z
  .object({
    name: z.string().trim().min(2, "Give the exercise a name of at least 2 characters.").max(80, "Keep the name under 80 characters."),
    primaryMuscles: z.array(z.enum(MUSCLES)).min(1, "Choose at least one primary muscle.").max(6, "Choose up to 6 primary muscles."),
    secondaryMuscles: z.array(z.enum(MUSCLES)).max(8, "Choose up to 8 secondary muscles."),
    equipment: z.enum(EQUIPMENT, { message: "Choose the equipment." }),
    trackingType: z.enum(TRACKING, { message: "Choose how sets are tracked." }),
    bodyRegion: z.enum(["upper", "lower", "core", "full"], { message: "Choose a body region." }),
    movementPattern: z.union([z.enum(PATTERNS), z.literal("")]),
    instructions: z.string().max(4000, "Keep instructions under 4,000 characters."),
    notes: z.string().trim().max(1000, "Keep notes under 1,000 characters."),
    uploadId: z.string().max(64),
  })
  .refine((v) => !v.secondaryMuscles.some((m) => v.primaryMuscles.includes(m)), {
    path: ["secondaryMuscles"],
    message: "A muscle can be primary or secondary, not both.",
  });

/** Creates a custom exercise owned by the signed-in user, then opens it. */
export async function createExerciseAction(_: ExerciseFormState, form: FormData): Promise<ExerciseFormState> {
  const user = await requireUser();
  const parsed = schema.safeParse({
    name: form.get("name") ?? "",
    primaryMuscles: form.getAll("primaryMuscles"),
    secondaryMuscles: form.getAll("secondaryMuscles"),
    equipment: form.get("equipment") ?? "",
    trackingType: form.get("trackingType") ?? "",
    bodyRegion: form.get("bodyRegion") ?? "",
    movementPattern: form.get("movementPattern") ?? "",
    instructions: form.get("instructions") ?? "",
    notes: form.get("notes") ?? "",
    uploadId: form.get("uploadId") ?? "",
  });
  if (!parsed.success) return { error: "Check the highlighted fields.", fieldErrors: parsed.error.flatten().fieldErrors };
  const limit = await rateLimit(`custom-exercise:${user.id}`, 30, 60 * 60_000);
  if (!limit.ok) return { error: "You have created a lot of exercises in a short time. Try again later." };

  const v = parsed.data;
  let slug: string;
  try {
    const created = await createCustomExerciseWithMedia(
      user.id,
      {
        name: v.name,
        primaryMuscles: v.primaryMuscles,
        secondaryMuscles: v.secondaryMuscles,
        equipment: v.equipment,
        trackingType: v.trackingType,
        bodyRegion: v.bodyRegion,
        movementPattern: v.movementPattern || null,
        instructions: v.instructions
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 20),
        notes: v.notes || null,
      },
      v.uploadId || null,
    );
    // "/exercises/new" is the create form, so an exercise slugged "new" opens by ID instead.
    slug = created.slug === "new" ? created.id : created.slug;
  } catch (e) {
    if (e instanceof CustomExerciseError) return e.field ? { fieldErrors: { [e.field]: [e.message] } } : { error: e.message };
    throw e;
  }
  revalidatePath("/exercises");
  redirect(`/exercises/${slug}`);
}

/** Soft-deletes the user's own custom exercise. Past workouts keep its name. */
export async function deleteCustomExerciseAction(exerciseId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const id = z.string().min(1).max(64).safeParse(exerciseId);
  if (!id.success) return { error: "That exercise was not found." };
  const ok = await softDeleteCustomExercise(user.id, id.data);
  if (!ok) return { error: "Only your own custom exercises can be deleted." };
  revalidatePath("/exercises");
  redirect("/exercises");
}
