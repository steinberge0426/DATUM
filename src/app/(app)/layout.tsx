import { Suspense } from "react";
import { and, count, eq, isNull } from "drizzle-orm";
import { AppNav } from "@/components/shell/app-nav";
import { NavShell } from "@/components/shell/nav-shell";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { InstallPrompt } from "@/components/shell/install-prompt";
import { ResumeBar } from "@/components/shell/resume-bar";
import { getActiveWorkout } from "@/server/services/workouts";
import { requireUser, isAdmin } from "@/server/auth/dal";
import { db } from "@/server/db";
import { notifications, profiles } from "@/server/db/schema";

async function NavWithUser() {
  const user = await requireUser();
  const [[{ n }], [profile]] = await Promise.all([
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
    db.select({ onboardedAt: profiles.onboardedAt }).from(profiles).where(eq(profiles.userId, user.id)).limit(1),
  ]);
  // Until setup is answered there is nowhere useful to go: no dock, no rail (design review D-11).
  return <AppNav isAdmin={isAdmin(user)} unread={n} onboarded={!!profile?.onboardedAt} />;
}

/** The open workout, if any, as a bar on every page (QA V-23). Streams in; nothing shows meanwhile. */
async function ActiveWorkoutBar() {
  const user = await requireUser();
  const active = await getActiveWorkout(user.id);
  return active ? <ResumeBar id={active.id} name={active.name} startedAt={active.startedAt.getTime()} /> : null;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-soft focus:bg-signal focus:px-3 focus:py-2 focus:text-[12px] focus:font-extrabold focus:uppercase focus:tracking-[0.08em] focus:text-signal-ink">
        Skip to content
      </a>
      <Suspense fallback={<NavShell />}>
        <NavWithUser />
      </Suspense>
      <main id="main" className="pb-32 short:pb-20 lg:pb-12 lg:pl-60">
        <Suspense fallback={null}>
          <ActiveWorkoutBar />
        </Suspense>
        <OfflineBanner />
        <InstallPrompt />
        <div className="mx-auto w-full max-w-6xl px-5 pt-6 sm:px-6 lg:px-10 lg:pt-10">{children}</div>
      </main>
    </>
  );
}
