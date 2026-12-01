"use server";

/**
 * Exercise library Server Actions. Every action re-checks the admin role on the server
 * with `requireAdmin()` (non-admins get a 404) before validating input.
 */
import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/dal";
import * as svc from "@/server/services/admin-exercises";
import { attempt, dirSchema, idSchema } from "@/features/admin/action-utils";
import type { ActionResult } from "@/features/admin/types";

const nullableText = z.string().max(2000).nullable();

function revalidateLibrary() {
  revalidatePath("/", "layout");
}

async function mediaEdit(fn: () => Promise<unknown>): Promise<ActionResult> {
  const result = await attempt(async () => {
    await fn();
    return null;
  });
  if (result.ok) revalidateLibrary();
  return result;
}

export async function createExerciseAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const result = await attempt(async () => ({ id: (await svc.createLibraryExercise(input as svc.ExerciseInput)).id }));
  if (result.ok) revalidateLibrary();
  return result;
}

export async function updateExerciseAction(exerciseId: unknown, input: unknown): Promise<ActionResult<{ slug: string }>> {
  await requireAdmin();
  const result = await attempt(() => svc.updateLibraryExercise(idSchema.parse(exerciseId), input as svc.ExerciseInput));
  if (result.ok) revalidateLibrary();
  return result;
}

export async function addMediaAction(exerciseId: unknown, uploadId: unknown, alt: unknown) {
  await requireAdmin();
  return mediaEdit(() => svc.addExerciseMedia(idSchema.parse(exerciseId), idSchema.parse(uploadId), nullableText.parse(alt ?? null)));
}

export async function updateMediaAltAction(mediaId: unknown, alt: unknown) {
  await requireAdmin();
  return mediaEdit(() => svc.updateMediaAlt(idSchema.parse(mediaId), nullableText.parse(alt ?? null)));
}

export async function setMediaPosterAction(mediaId: unknown, uploadId: unknown) {
  await requireAdmin();
  return mediaEdit(() => svc.setMediaPoster(idSchema.parse(mediaId), uploadId == null ? null : idSchema.parse(uploadId)));
}

export async function moveMediaAction(mediaId: unknown, dir: unknown) {
  await requireAdmin();
  return mediaEdit(() => svc.moveMedia(idSchema.parse(mediaId), dirSchema.parse(dir)));
}

export async function deleteMediaAction(mediaId: unknown) {
  await requireAdmin();
  return mediaEdit(() => svc.deleteMedia(idSchema.parse(mediaId)));
}

export async function addSubstitutionAction(exerciseId: unknown, substituteId: unknown, note: unknown) {
  await requireAdmin();
  const result = await attempt(async () => {
    await svc.addSubstitution(idSchema.parse(exerciseId), idSchema.parse(substituteId), nullableText.parse(note ?? null));
    return null;
  });
  if (result.ok) refresh();
  return result;
}

export async function updateSubstitutionNoteAction(subId: unknown, note: unknown) {
  await requireAdmin();
  const result = await attempt(async () => {
    await svc.updateSubstitutionNote(idSchema.parse(subId), nullableText.parse(note ?? null));
    return null;
  });
  if (result.ok) refresh();
  return result;
}

export async function moveSubstitutionAction(subId: unknown, dir: unknown) {
  await requireAdmin();
  const result = await attempt(async () => {
    await svc.moveSubstitution(idSchema.parse(subId), dirSchema.parse(dir));
    return null;
  });
  if (result.ok) refresh();
  return result;
}

export async function removeSubstitutionAction(subId: unknown) {
  await requireAdmin();
  const result = await attempt(async () => {
    await svc.removeSubstitution(idSchema.parse(subId));
    return null;
  });
  if (result.ok) refresh();
  return result;
}
