import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { currentEnrollment, recommendPrograms } from "@/server/services/program-library";
import { weekdayName } from "@/domain/dates";
import { Card, EmptyState, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { RowList, SoftRow } from "@/components/ui/rows";
import { SessionGrid, type SessionCell } from "@/components/ui/timeline";
import { ButtonLink } from "@/components/ui/button";
import { PlasmaBlob } from "@/components/ui/plasma";
import { StartRecommendedButton } from "@/features/onboarding/start-recommended";
import { GoalTile } from "@/features/programs/goal-icon";
import { countWord, listWords } from "@/features/programs/labels";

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
  // Nothing done yet: only the first workout is lit, the one the lifter would start with.
  const cells: SessionCell[] = top ? Array.from({ length: top.program.durationWeeks * top.program.daysPerWeek }, (_, i) => (i === 0 ? "next" : "later")) : [];

  return (
    <div className="mx-auto max-w-xl animate-[var(--animate-rise)]">
      <header className="pt-1.5">
        <h1 className="text-display text-[64px] text-ink">
          <span className="block">Your best </span>
          <span className="block">match</span>
        </h1>
        <p className="mt-3.5 border-b border-line-faint pb-[22px] text-[13px] leading-[1.45] text-iron-200">
          Your answers are saved. Start now and today&apos;s workout appears on your home screen. Training days follow the program&apos;s default; change them any time from the program page.
        </p>
      </header>
      {current ? (
        <p className="mt-4 rounded-soft border border-warn/40 bg-warn/8 px-3.5 py-3 text-[13px] leading-[1.5] text-ink">
          You are following {current.name}. Starting another program ends it; your logged workouts stay.
        </p>
      ) : null}

      {!top ? (
        <EmptyState
          className="mt-6"
          title="No programs are published yet"
          body="Your profile is set up. Programs will appear in the library as soon as they are published."
          action={<ButtonLink href="/" variant="primary">Go to home</ButtonLink>}
        />
      ) : (
        <>
          <Card as="section" aria-labelledby="top-pick-title" className="relative isolate mt-[22px] overflow-hidden px-5 pb-5 pt-[18px] [transform:translateZ(0)]">
            <p className="text-label tracking-[0.1em] text-signal-strong">Top pick</p>
            <div className="mt-2.5 flex items-start gap-3">
              <GoalTile goal={top.program.goal} className="mt-0.5" />
              <h2 id="top-pick-title" className="min-w-0 break-words text-display text-[52px] text-ink">
                {top.program.name}
              </h2>
            </div>
            {top.program.tagline ? <p className="mt-3 text-[13px] leading-[1.45] text-iron-200">{top.program.tagline}</p> : null}
            <p className="mt-1.5 text-[13px] leading-[1.45] text-ink-2">
              {countWord(top.program.daysPerWeek)} workouts a week for {top.program.durationWeeks} weeks, on {listWords(top.program.defaultWeekdays.map((d) => weekdayName(d, true)))}.
            </p>
            <div className="relative mt-[18px]">
              <PlasmaBlob motion="breathe" blur={14} className="opacity-[var(--glow-halo)]" style={{ left: -22, top: -18, width: 72, height: 50 }} />
              <SessionGrid
                weeks={top.program.durationWeeks}
                perWeek={top.program.daysPerWeek}
                cells={cells}
                nowLabel={`WEEK ${Math.ceil(top.program.durationWeeks / 2)}`}
                label={`Program grid: ${top.program.durationWeeks} weeks of ${top.program.daysPerWeek} workouts, none done yet; the first workout is next`}
              />
            </div>
            <div className="mt-[18px]">
              <SectionHeading as="h3" title="Why it fits" className="pb-2" />
              <ul className="mt-2.5 flex flex-col gap-2">
                {top.reasons.map((r) => (
                  <li key={r} className="flex items-start gap-2 text-[13px] leading-[1.4] text-ink">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} className="mt-0.5 size-3.5 shrink-0 text-signal-strong">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
            <StartRecommendedButton programId={top.program.id} programName={top.program.name} size="xl" className="mt-[18px] w-full">
              Start program
            </StartRecommendedButton>
          </Card>

          {alternates.length ? (
            <section className="mt-[26px]" aria-labelledby="alt-heading">
              <SectionHeading id="alt-heading" title="Also a good fit" />
              <RowList as="ul" className="mt-2.5">
                {alternates.map((a) => (
                  <SoftRow key={a.program.id} as="li" className="flex items-center gap-3 px-3.5 py-3">
                    <GoalTile goal={a.program.goal} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-extrabold leading-[1.2] text-ink">{a.program.name}</h3>
                      <p className="mt-1.5 text-[12px] leading-[1.4] text-ink-2">
                        {a.program.tagline ? `${a.program.tagline} ` : ""}
                        {a.program.durationWeeks} weeks.
                      </p>
                    </div>
                    <StartRecommendedButton programId={a.program.id} programName={a.program.name} variant="chalk" size="md" icon={false} className="tracking-[0.06em]">
                      Start
                    </StartRecommendedButton>
                  </SoftRow>
                ))}
              </RowList>
            </section>
          ) : null}
        </>
      )}

      <nav aria-label="Other choices" className="mt-6 flex items-center justify-between gap-4">
        <Link href="/programs" className="inline-flex h-11 items-center text-[13px] font-bold text-ink-2 hover:text-ink">
          Browse all programs
        </Link>
        <Link href="/" className="inline-flex h-11 items-center text-[13px] font-bold text-ink-2 hover:text-ink">
          Skip for now
        </Link>
      </nav>
    </div>
  );
}

function RecSkeleton() {
  return (
    <div aria-busy="true" aria-label="Finding your programs" className="mx-auto max-w-xl">
      <Skeleton className="mt-1.5 h-28 w-2/3" />
      <Skeleton className="mt-4 h-16" />
      <Skeleton className="mt-6 h-[560px]" />
      <div className="mt-7 space-y-1.5">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
    </div>
  );
}
