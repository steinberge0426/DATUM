import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { hasPassword } from "@/server/services/account";
import { Card, PageHeader, Skeleton } from "@/components/ui/primitives";
import { PreferencesForm } from "@/features/settings/preferences-form";
import { AccountSection } from "@/features/settings/account-section";
import { Row } from "@/features/settings/controls";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="animate-[var(--animate-rise)]">
      <Link href="/profile" className="-ml-1 mb-2 inline-flex h-11 items-center gap-1.5 px-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
        <ArrowLeft className="size-4" aria-hidden />
        Profile
      </Link>
      <PageHeader title="Settings" className="border-b border-line pb-5" />
      <div className="pt-6">
        <Suspense fallback={<SettingsSkeleton />}>
          <Settings />
        </Suspense>
      </div>
    </div>
  );
}

function timeZones(current: string) {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [];
  }
  return [...new Set(["UTC", ...zones, current])].sort((a, b) => (a === "UTC" ? -1 : b === "UTC" ? 1 : a.localeCompare(b)));
}

async function Settings() {
  const user = await requireUser();
  const [settings, withPassword] = await Promise.all([getSettings(user.id), hasPassword(user.id)]);
  return (
    <div className="max-w-3xl space-y-8">
      {/* Remount after a units change so converted increments come from the server. */}
      <PreferencesForm key={settings.units} initial={settings} timezones={timeZones(settings.timezone)} />
      <AccountSection email={user.email} emailVerified={user.emailVerified} hasPassword={withPassword} />
      <NoticesSection />
    </div>
  );
}

/** Attribution for third-party assets shipped with the app (static files under /public/licenses). */
function NoticesSection() {
  return (
    <section aria-labelledby="notices-h">
      <h2 id="notices-h" className="mb-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink-2">
        About
      </h2>
      <Card className="divide-y divide-line">
        <Row
          title="Open-source notices"
          description={
            <a href="/licenses/react-body-highlighter.txt" className="-my-3.5 inline-block py-3.5 underline decoration-line-strong underline-offset-2 hover:text-ink">
              Body figure: react-body-highlighter, MIT, © 2020 GV79
            </a>
          }
        >
          {null}
        </Row>
      </Card>
    </section>
  );
}

function SettingsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="max-w-3xl space-y-8">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-72" />
      <Skeleton className="h-96" />
    </div>
  );
}
