"use server";

/**
 * Accounts Server Actions. Coaches pass `requireAdmin()` (they edit content), so role changes
 * check for role admin explicitly; anyone else gets the not-found page, like the list itself.
 */
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/dal";
import { ASSIGNABLE_ROLES, setAccountRole, type AssignableRole } from "@/server/services/admin-accounts";
import { attempt, idSchema } from "@/features/admin/action-utils";
import type { ActionResult } from "@/features/admin/types";

const roleSchema = z.enum(ASSIGNABLE_ROLES, { message: "Choose Member or Coach." });

export async function setAccountRoleAction(accountId: unknown, role: unknown): Promise<ActionResult<{ role: AssignableRole }>> {
  const admin = await requireAdmin();
  if (admin.role !== "admin") notFound();
  const result = await attempt(() => setAccountRole(admin.id, idSchema.parse(accountId), roleSchema.parse(role)));
  if (result.ok) revalidatePath("/admin/accounts");
  return result;
}
