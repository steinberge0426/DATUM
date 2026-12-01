"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { markAllNotificationsRead, markNotificationRead, safeNotificationHref } from "@/server/services/notifications";

/** Opening a notification marks it read, then follows its link (same-site only). */
export async function openNotificationAction(id: string) {
  const user = await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return;
  const result = await markNotificationRead(user.id, parsed.data);
  revalidatePath("/", "layout");
  const href = safeNotificationHref(result?.href);
  if (href) redirect(href);
}

export async function markAllReadAction() {
  const user = await requireUser();
  await markAllNotificationsRead(user.id);
  revalidatePath("/", "layout");
}
