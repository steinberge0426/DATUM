"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { deleteWorkout, WorkoutError } from "@/server/services/workouts";

/** Soft-deletes one of the user's completed workouts (and the records it set), then returns to history. */
export async function deleteWorkoutAction(workoutId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const id = z.string().min(1).max(64).safeParse(workoutId);
  if (!id.success) return { error: "That workout was not found." };
  try {
    await deleteWorkout(user.id, id.data);
  } catch (e) {
    if (e instanceof WorkoutError) return { error: e.code === "not_found" ? "That workout was not found." : e.message };
    throw e;
  }
  revalidatePath("/history");
  revalidatePath("/progress");
  revalidatePath("/");
  redirect("/history");
}
