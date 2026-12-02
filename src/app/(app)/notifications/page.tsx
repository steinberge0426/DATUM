import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Bell, CheckCheck, Dumbbell, Flag, Flame, Info, LayoutGrid, Settings, Trophy, type LucideIcon } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { listNotifications, safeNotificationHref } from "@/server/services/notifications";
import { timeAgo } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { markAllReadAction, openNotificationAction } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

const KIND: Record<string, { icon: LucideIcon; label: string }> = {
  workout_reminder: { icon: Dumbbell, label: "Workout reminder" },
  program_milestone: { icon: Flag, label: "Program milestone" },
  personal_record: { icon: Trophy, label: "Personal record" },
  streak: { icon: Flame, label: "Streak" },
  program_update: { icon: LayoutGrid, label: "Program update" },
  system: { icon: Info, label: "Account" },
};

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl animate-[var(--animate-rise)]">
      <Suspense fallback={<NotificationsSkeleton />}>
        <Notifications />
      </Suspense>
    </div>
  );
}

const rowClass = "grid w-full grid-cols-[44px_minmax(0,1fr)] items-start gap-3.5 px-5 py-4 text-left sm:px-6 lg:px-5";

async function Notifications() {
  const user = await requireUser();
  const { items, unread } = await listNotifications(user.id);

  return (
    <>
      <PageHeader
        eyebrow={unread ? `${unread} new` : items.length ? "All read" : undefined}
        title="Notifications"
        className="-mx-5 border-b border-line px-5 pb-5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
        action={
          <>
            {unread ? (
              <form action={markAllReadAction}>
                <Button type="submit" variant="secondary" icon={<CheckCheck className="size-4" aria-hidden />}>
                  Mark all read
                </Button>
              </form>
            ) : null}
            <ButtonLink href="/settings#notifications-h" variant="quiet" icon={<Settings className="size-4" aria-hidden />}>
              Preferences
            </ButtonLink>
          </>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<Bell className="size-6" aria-hidden />}
          title="No notifications yet"
          body="Records, finished program weeks and reminders show up here. Choose which ones you get in settings."
          action={<ButtonLink href="/settings#notifications-h" variant="secondary">Notification preferences</ButtonLink>}
        />
      ) : (
        <ol className="-mx-5 sm:-mx-6 lg:mx-0">
          {items.map((n) => {
            const kind = KIND[n.kind] ?? KIND.system;
            const Icon = kind.icon;
            const isUnread = n.readAt == null;
            const href = safeNotificationHref(n.href);
            const open = openNotificationAction.bind(null, n.id);
            const body = (
              <>
                <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-soft border border-line", isUnread ? "text-ink" : "text-ink-3")}>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className={cn("min-w-0 truncate text-[15px] font-extrabold", isUnread ? "text-ink" : "text-ink-2")}>{n.title}</span>
                    {isUnread ? <span className="shrink-0 rounded-soft bg-signal px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.1em] text-signal-ink">New</span> : null}
                  </span>
                  {n.body ? <span className={cn("mt-1 block text-[13px] leading-snug", isUnread ? "text-ink-2" : "text-ink-3")}>{n.body}</span> : null}
                  <span className="mt-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-ink-3 tnum">
                    <time dateTime={n.createdAt.toISOString()}>{timeAgo(n.createdAt.getTime())}</time>
                    <span aria-hidden> · </span>
                    <span className="sr-only">, </span>
                    {kind.label}
                    {href ? " · Open" : isUnread ? " · Tap to mark as read" : ""}
                  </span>
                </span>
              </>
            );
            return (
              <li key={n.id} className="border-b border-line">
                {href || isUnread ? (
                  <form action={open}>
                    <button type="submit" className={cn(rowClass, "transition-colors hover:bg-surface-2", isUnread && "bar-left bg-surface")}>
                      {body}
                    </button>
                  </form>
                ) : (
                  <div className={rowClass}>{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-5 text-[12px] text-ink-3">
        Choose which notifications you get in{" "}
        <Link href="/settings#notifications-h" className="-my-3.5 inline-block py-3.5 font-bold text-ink-2 underline-offset-2 hover:text-ink hover:underline">
          Settings
        </Link>
        .
      </p>
    </>
  );
}

function NotificationsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading notifications">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="mt-3 h-12 w-72 max-w-full" />
      <div className="mt-6 border-t border-line">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-start gap-3.5 border-b border-line py-4">
            <Skeleton className="size-11" />
            <div className="flex-1">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-2 h-3 w-64" />
              <Skeleton className="mt-2 h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
