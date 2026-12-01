import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { currentEnrollment, recommendPrograms } from "@/server/services/program-library";
import { weekdayName } from "@/domain/dates";
import { GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { Card, EmptyState, PhotoPanel, Skeleton } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { StartRecommendedButton } from "@/features/onboarding/start-recommended";

export const metadata: Metadata = { title: "Your recommended programs" };

export default function RecommendationsPage() {
  return (
    <Suspense fallback={<RecSkeleton />}>
      <Recommendations />
    </Suspense>
  );
}

async function Recommendations() {
  const user = await requireUser();
  const [{ onboarded, picks }, current] = await Promise.all([recommendPrograms(user.id), currentEnrollment(user.id)]);
  if (!onboarded) redirect("/onboarding");
  const [top, ...alternates] = picks;

  return (
    <div className="mx-auto max-w-3xl animate-[var(--animate-rise)]">
      <header>
        <p className="text-label text-ink-2">Your answers are saved</p>
        <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">
          <span className="block">Your best </span>
          <span className="block">match</span>
        </h1>
        <p className="mt-3.5 max-w-[34ch] text-sm leading-relaxed text-ink-2">
          Start now and today&apos;s workout appears on your home screen. Training days follow the program&apos;s default; change them any time from the program page.
        </p>
      </header>
      {current ? (
        <p className="mt-4 rounded-xs border border-warn/40 bg-warn/8 px-3.5 py-3 text-sm leading-relaxed text-ink">
          You are following {current.name}. Starting another program ends it; your logged workouts stay.
        </p>
      ) : null}

      {!top ? (
        <EmptyState
          className="mt-8"
          title="No programs are published yet"
          body="Your profile is set up. Programs will appear in the library as soon as they are published."
          action={<ButtonLink href="/" variant="primary">Go to home</ButtonLink>}
        />
      ) : (
        <>
          <Card className="mt-6 overflow-hidden border-signal shadow-[var(--shadow-float)]">
            <PhotoPanel label={GOAL_LABEL[top.program.goal] ?? top.program.goal}>
              <div className="p-5 sm:p-6">
                <span className="inline-flex h-6 items-center rounded-xs bg-signal px-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-signal-ink">Top pick</span>
                <h2 className="mt-[70px] break-words text-display text-[52px] text-ink sm:text-[64px]">{top.program.name}</h2>
                <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.08em] text-ink-2 tnum">
                  {top.program.durationWeeks} weeks · {top.program.daysPerWeek} days · {top.program.defaultWeekdays.map((d) => weekdayName(d)).join(" ")}
                </p>
                {top.program.tagline ? <p className="mt-2 text-sm leading-relaxed text-ink-2">{top.program.tagline}</p> : null}
                <div className="mt-4 border-t border-line pt-3.5">
                  <h3 className="text-label text-ink-2">Why it fits</h3>
                  <ul className="mt-1">
                    {top.reasons.map((r) => (
                      <li key={r} className="mt-2 flex items-start gap-2 text-[13px] leading-snug text-ink">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-signal" strokeWidth={3} aria-hidden />
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </PhotoPanel>
          </Card>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <StartRecommendedButton programId={top.program.id} programName={top.program.name} size="lg" className="h-14 w-full min-w-0" />
            <ButtonLink href={`/programs/${top.program.slug}`} variant="secondary" size="lg" className="h-14 w-full min-w-0 border-chalk">
              See the full plan
            </ButtonLink>
          </div>

          {alternates.length ? (
            <section className="mt-8" aria-labelledby="alt-heading">
              <h2 id="alt-heading" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
                Also a good fit
              </h2>
              <ul className="mt-3 border-t border-line">
                {alternates.map((a) => (
                  <li key={a.program.id} className="border-b border-line py-4">
                    <p className="text-label text-ink-2 tnum">
                      {GOAL_LABEL[a.program.goal]} · {LEVEL_LABEL[a.program.difficulty]} · {a.program.daysPerWeek} days
                    </p>
                    <h3 className="mt-1.5 break-words text-display text-[30px] text-ink">{a.program.name}</h3>
                    <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3 tnum">{a.program.durationWeeks} weeks</p>
                    <ul className="mt-2">
                      {a.reasons.slice(0, 3).map((r) => (
                        <li key={r} className="mt-1 flex items-start gap-2 text-[13px] leading-snug text-ink-2">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-ink-3" strokeWidth={3} aria-hidden />
                          {r}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <StartRecommendedButton programId={a.program.id} programName={a.program.name} variant="secondary" size="md" />
                      <Link href={`/programs/${a.program.slug}`} className="inline-flex h-11 items-center text-label text-ink-2 hover:text-ink">
                        Details
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-5">
        <Link href="/onboarding" className="inline-flex h-11 items-center text-label text-ink-2 hover:text-ink">
          Change my answers
        </Link>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/programs" variant="ghost">
            Browse all programs
          </ButtonLink>
          <ButtonLink href="/" variant="quiet">
            Skip for now
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

function RecSkeleton() {
  return (
    <div aria-busy="true" aria-label="Finding your programs" className="mx-auto max-w-3xl">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-3 h-28 w-2/3" />
      <Skeleton className="mt-6 h-[420px]" />
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <Skeleton className="h-15" />
        <Skeleton className="h-15" />
      </div>
      <div className="mt-8 space-y-px">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}
