import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowUpRight, Settings } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { getProfileOverview } from "@/server/services/profile";
import { formatDateLabel } from "@/domain/dates";
import { formatHeight, formatNumber, fromKg, weightUnit, formatBodyweight } from "@/domain/units";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { AvatarEditor, NameForm, TrainingProfileForm } from "@/features/profile/profile-forms";
import { LOCATION_LABEL } from "@/features/programs/labels";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const session = await requireUser();
  const data = await getProfileOverview(session.id);
  if (!data) notFound();
  const { user, profile, settings, enrollment, latestWeight, stats } = data;
  const units = settings.units;
  const volume = fromKg(stats.totalVolumeKg, units);
  const since = formatDateLabel(user.createdAt.toISOString().slice(0, 10), { month: "short", year: "numeric" });

  const facts: { k: string; v: string | null }[] = [
    { k: "Goal", v: profile?.goal ? GOAL_LABEL[profile.goal] : null },
    { k: "Experience", v: profile?.experience ? LEVEL_LABEL[profile.experience] : null },
    { k: "Days per week", v: profile?.daysPerWeek ? String(profile.daysPerWeek) : null },
    { k: "Where you train", v: profile?.location ? LOCATION_LABEL[profile.location] : null },
    { k: "Bodyweight", v: latestWeight?.weightKg != null ? formatBodyweight(latestWeight.weightKg, units) : null },
    { k: "Height", v: profile?.heightCm ? formatHeight(profile.heightCm, units) : null },
  ];

  return (
    <div className="animate-[var(--animate-rise)]">
      <div className="-mt-2 flex h-14 items-center justify-between border-b border-line lg:-mt-4">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">Profile</p>
        <ButtonLink href="/settings" variant="ghost" className="-mr-3 text-ink-2 hover:text-ink" icon={<Settings className="size-5" aria-hidden />}>
          Settings
        </ButtonLink>
      </div>

      <div className="grid gap-8 pt-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-8">
          <section aria-label="Identity">
            <div className="flex items-start gap-[18px]">
              <AvatarEditor name={user.name} avatarUrl={user.avatarUrl} />
              <div className="min-w-0 pt-1">
                <h1 className="text-display break-words text-[44px] text-ink sm:text-[56px]">{user.name}</h1>
                <p className="mt-2.5 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2">Training since {since}</p>
              </div>
            </div>
            <div className="mt-6 border-t border-line pt-5">
              <NameForm name={user.name} />
              <p className="mt-3 text-[12px] font-medium text-ink-3">{user.email}</p>
            </div>
          </section>

          <Card>
            <CardHeader
              title="Training profile"
              sub="Used for program recommendations and loads."
              action={
                <Link href="/onboarding" className="-mr-2 -mt-2 inline-flex h-11 shrink-0 items-center px-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
                  Retake setup
                </Link>
              }
            />
            <dl className="mx-5 mt-4 border-t border-line">
              {facts.map((f) => (
                <div key={f.k} className="flex min-h-14 items-center justify-between gap-4 border-b border-line">
                  <dt className="text-sm text-ink-2">{f.k}</dt>
                  <dd className={f.v ? "text-right text-sm font-bold text-ink" : "text-right text-sm text-ink-3"}>{f.v ?? "Not set"}</dd>
                </div>
              ))}
            </dl>
            <div className="p-5">
              <TrainingProfileForm
                initial={{
                  goal: profile?.goal ?? null,
                  experience: profile?.experience ?? null,
                  daysPerWeek: profile?.daysPerWeek ?? null,
                  location: profile?.location ?? null,
                  equipment: (profile?.equipment ?? []).filter((e) => e in EQUIPMENT_LABEL),
                  units,
                  heightCm: profile?.heightCm ?? null,
                }}
              />
            </div>
          </Card>
        </div>

        <div className="space-y-8">
          <section aria-label="Training statistics">
            <StatGrid cols={2}>
              <ProfileStat label="Workouts" value={formatNumber(stats.totalWorkouts)} hint="Completed" href="/history" />
              <ProfileStat label="Total volume" value={formatNumber(volume)} unit={weightUnit(units)} hint="Working sets" />
              <ProfileStat label="Personal records" value={formatNumber(stats.prCount)} href="/progress/records" />
              <ProfileStat label="Streak" value={String(stats.streakWeeks)} unit={stats.streakWeeks === 1 ? "week" : "weeks"} hint="Weeks with training" />
              <ProfileStat label="Member since" value={since} small />
              <ProfileStat
                label="Bodyweight"
                value={latestWeight?.weightKg != null ? formatNumber(fromKg(latestWeight.weightKg, units), 1) : "—"}
                unit={latestWeight?.weightKg != null ? weightUnit(units) : undefined}
                hint={latestWeight ? `Logged ${formatDateLabel(latestWeight.date)}` : "Not logged yet"}
                href="/body"
              />
            </StatGrid>
          </section>

          {enrollment ? (
            <Link
              href={`/programs/${enrollment.slug}`}
              className="block rounded-soft border border-line bg-surface px-5 py-[18px] shadow-[inset_3px_0_0_var(--color-signal),var(--shadow-raise)] transition-colors hover:bg-surface-2"
            >
              <span className="text-label block text-signal">Current program</span>
              <span className="text-display mt-2 block text-[30px] text-ink">{enrollment.name}</span>
              <span className="mt-3 flex items-center justify-between gap-3 text-[12px] font-semibold text-ink-2">
                <span>Started {formatDateLabel(enrollment.startDate, { month: "short", day: "numeric", year: "numeric" })}</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink">
                  Progress and schedule <ArrowUpRight className="size-3.5" aria-hidden />
                </span>
              </span>
            </Link>
          ) : (
            <Card className="px-5 py-[18px]">
              <p className="text-label text-ink-2">Current program</p>
              <p className="text-display mt-2 text-[30px] text-ink">None yet</p>
              <p className="mt-3 max-w-[34ch] text-sm leading-relaxed text-ink-2">You are not following a program. Pick one and your daily workout appears on home.</p>
              <ButtonLink href="/programs" variant="primary" className="mt-5">
                Browse programs
              </ButtonLink>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function ProfileStat({ label, value, unit, hint, href, small }: { label: string; value: string; unit?: string; hint?: string; href?: string; small?: boolean }) {
  const figure = (
    <>
      {value}
      {unit ? (
        <span className="ml-1.5 text-[12px] font-bold uppercase text-ink-2" style={{ fontStretch: "100%" }}>
          {unit}
        </span>
      ) : null}
    </>
  );
  const figureClass = small ? "text-[28px]" : "text-[40px] sm:text-[44px]";
  return (
    <StatCell>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className={`mt-1.5 font-condensed font-black leading-[0.88] tnum text-ink ${figureClass}`}>
        {href ? (
          <Link href={href} className="-m-1 inline-flex min-h-11 items-end rounded-soft p-1 hover:text-signal-soft">
            {figure}
          </Link>
        ) : (
          figure
        )}
      </dd>
      {hint ? <dd className="mt-1.5 text-[11px] font-semibold text-ink-3">{hint}</dd> : null}
    </StatCell>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading profile">
      <Skeleton className="mb-7 h-14" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <Skeleton className="h-60" />
          <Skeleton className="h-96" />
        </div>
        <div className="space-y-8">
          <Skeleton className="h-72" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </div>
  );
}
