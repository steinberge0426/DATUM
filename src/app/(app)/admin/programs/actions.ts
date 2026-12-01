"use server";

/**
 * Program builder Server Actions. Each one re-checks the admin role on the server with
 * `requireAdmin()` (non-admins get a 404) before validating input and touching data.
 * Builder edits call `refresh()` so the current page re-renders in the same roundtrip.
 */
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/dal";
import * as svc from "@/server/services/admin-programs";
import { attempt, dirSchema, idSchema } from "@/features/admin/action-utils";
import type { ActionResult } from "@/features/admin/types";

/** Catalogue-facing changes: refresh every page that may list programs. */
function revalidateCatalogue() {
  revalidatePath("/", "layout");
}

async function builderEdit<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  const result = await attempt(fn);
  if (result.ok) refresh();
  return result;
}

export async function createProgramAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();
  const result = await attempt(async () => {
    const created = await svc.createProgram(admin.id, input as z.input<typeof svc.createProgramSchema>);
    return { id: created.id };
  });
  if (result.ok) revalidatePath("/admin", "layout");
  return result;
}

export async function updateProgramMetaAction(programId: unknown, input: unknown): Promise<ActionResult<{ slug: string }>> {
  await requireAdmin();
  const result = await attempt(() => svc.updateProgramMeta(idSchema.parse(programId), input as svc.ProgramMetaInput));
  if (result.ok) revalidateCatalogue();
  return result;
}

export async function setProgramImageAction(programId: unknown, uploadId: unknown): Promise<ActionResult<{ imageUrl: string | null }>> {
  await requireAdmin();
  const result = await attempt(() => svc.setProgramImage(idSchema.parse(programId), uploadId == null ? null : idSchema.parse(uploadId)));
  if (result.ok) revalidateCatalogue();
  return result;
}

export async function setProgramStatusAction(programId: unknown, status: unknown): Promise<ActionResult<{ status: string }>> {
  await requireAdmin();
  const result = await attempt(async () => {
    const r = await svc.setProgramStatus(idSchema.parse(programId), z.enum(["draft", "published", "archived"]).parse(status));
    return r;
  });
  if (!result.ok) return result;
  if (!result.data.ok) {
    return {
      ok: false,
      error: `Fix ${result.data.issues.length} ${result.data.issues.length === 1 ? "issue" : "issues"} before publishing.`,
      issues: result.data.issues,
    };
  }
  revalidateCatalogue();
  return { ok: true, data: { status: result.data.status } };
}

export async function duplicateProgramAction(programId: unknown): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();
  const result = await attempt(async () => ({ id: (await svc.duplicateProgram(admin.id, idSchema.parse(programId))).id }));
  if (result.ok) revalidatePath("/admin", "layout");
  return result;
}

/** On success this navigates to the program list (the builder page no longer exists). */
export async function deleteProgramAction(programId: unknown): Promise<ActionResult> {
  await requireAdmin();
  const result = await attempt(async () => {
    await svc.softDeleteProgram(idSchema.parse(programId));
    return null;
  });
  if (!result.ok) return result;
  revalidateCatalogue();
  redirect("/admin/programs");
}

/* ---------- Weeks ---------- */

export async function addWeekAction(programId: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.addWeek(idSchema.parse(programId)));
}

export async function duplicateWeekAction(weekId: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.duplicateWeek(idSchema.parse(weekId)));
}

export async function deleteWeekAction(weekId: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.deleteWeek(idSchema.parse(weekId)));
}

export async function updateWeekAction(weekId: unknown, patch: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.updateWeek(idSchema.parse(weekId), svc.weekPatchSchema.parse(patch));
    return null;
  });
}

export async function applyWeekStructureAction(weekId: unknown, opts: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.applyWeekStructure(idSchema.parse(weekId), svc.applyStructureSchema.parse(opts)));
}

/* ---------- Days ---------- */

export async function addDayAction(weekId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.addDay(idSchema.parse(weekId));
    return null;
  });
}

export async function updateDayAction(dayId: unknown, patch: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.updateDay(idSchema.parse(dayId), svc.dayPatchSchema.parse(patch));
    return null;
  });
}

export async function deleteDayAction(dayId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.deleteDay(idSchema.parse(dayId));
    return null;
  });
}

export async function moveDayAction(dayId: unknown, dir: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.moveDay(idSchema.parse(dayId), dirSchema.parse(dir));
    return null;
  });
}

export async function copyDayToAllWeeksAction(dayId: unknown, skipDeload: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.copyDayToAllWeeks(idSchema.parse(dayId), z.boolean().parse(skipDeload)));
}

/* ---------- Exercises in a day ---------- */

export async function addDayExerciseAction(dayId: unknown, exerciseId: unknown) {
  await requireAdmin();
  return builderEdit(() => svc.addDayExercise(idSchema.parse(dayId), idSchema.parse(exerciseId)));
}

export async function replaceDayExerciseAction(pdeId: unknown, exerciseId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.replaceDayExercise(idSchema.parse(pdeId), idSchema.parse(exerciseId));
    return null;
  });
}

export async function updateDayExerciseAction(pdeId: unknown, patch: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.updateDayExercise(idSchema.parse(pdeId), svc.exercisePatchSchema.parse(patch));
    return null;
  });
}

export async function removeDayExerciseAction(pdeId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.removeDayExercise(idSchema.parse(pdeId));
    return null;
  });
}

export async function moveDayExerciseAction(pdeId: unknown, dir: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.moveDayExercise(idSchema.parse(pdeId), dirSchema.parse(dir));
    return null;
  });
}

export async function linkWithNextAction(pdeId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.linkWithNext(idSchema.parse(pdeId));
    return null;
  });
}

export async function unlinkFromNextAction(pdeId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.unlinkFromNext(idSchema.parse(pdeId));
    return null;
  });
}

/* ---------- Sets ---------- */

export async function addSetAction(pdeId: unknown, kind: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.addSet(idSchema.parse(pdeId), z.enum(["copy", "warmup"]).parse(kind));
    return null;
  });
}

export async function updateSetAction(setId: unknown, patch: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.updateSet(idSchema.parse(setId), svc.setPatchSchema.parse(patch));
    return null;
  });
}

export async function removeSetAction(setId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.removeSet(idSchema.parse(setId));
    return null;
  });
}

export async function applySetToSameTypeAction(setId: unknown) {
  await requireAdmin();
  return builderEdit(async () => {
    await svc.applySetToSameType(idSchema.parse(setId));
    return null;
  });
}
