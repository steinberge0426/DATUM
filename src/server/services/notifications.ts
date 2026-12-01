/** In-app notifications. Every query is scoped by userId. */
import "server-only";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { notifications } from "@/server/db/schema";

export async function listNotifications(userId: string, limit = 100) {
  const [rows, unread] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit),
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);
  return { items: rows, unread: Number(unread[0]?.n ?? 0) };
}

/** Marks one notification read. Returns its link (if any) or null when it is not the user's. */
export async function markNotificationRead(userId: string, id: string): Promise<{ href: string | null } | null> {
  const row = (
    await db
      .select({ id: notifications.id, href: notifications.href, readAt: notifications.readAt })
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .limit(1)
  )[0];
  if (!row) return null;
  if (!row.readAt) {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  }
  return { href: row.href };
}

export async function markAllNotificationsRead(userId: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

/** Only same-site relative links are followed from a notification. */
export function safeNotificationHref(href: string | null | undefined): string | null {
  if (!href) return null;
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\") ? href : null;
}
