import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { requireAdmin } from "@/server/auth/dal";
import { adminOverview } from "@/server/services/admin-programs";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, PageHeader, Skeleton } from "@/components/ui/primitives";
import { AdminNav } from "@/features/admin/admin-nav";
import { STATUS_LABEL } from "@/features/admin/options";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Admin" };

/* Status chips: PUBLISHED is the one blue thing in a row; DRAFT and ARCHIVED are hairline. */
const STATUS_CHIP = { draft: "neutral", published: "signal", archived: "neutral" } as const;

export default function AdminPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const admin = await requireAdmin();
  const o = await adminOverview();
  const exerciseTotal = o.exercises.published + o.exercises.unpublished;
  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        eyebrow="Coach console"
        title="Admin"
        className="border-b border-line pb-6 [&_h1]:text-[56px]"
        action={
          <ButtonLink href="/admin/programs/new" variant="primary" size="md" icon={<Plus className="size-4" />}>
            New program
          </ButtonLink>
        }
      />
      <AdminNav active="overview" accounts={admin.role === "admin"} />

      <dl className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Published" value={o.programs.published} hint={`${o.programs.archived} archived`} href="/admin/programs" tone="accent" />
        <StatTile label="Drafts" value={o.programs.draft} hint="Not visible to athletes" href="/admin/programs" />
        <StatTile label="Exercises" value={exerciseTotal} hint={o.exercises.unpublished ? `${o.exercises.unpublished} unpublished` : "All published"} href="/admin/exercises" />
        <StatTile label="Accounts" value={o.users} hint="In total" href={admin.role === "admin" ? "/admin/accounts" : undefined} />
        <StatTile label="Active enrollments" value={o.activeEnrollments} hint="Following a program" />
      </dl>

      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
        <Card aria-labelledby="recent-title">
          <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
            <h2 id="recent-title" className="text-label text-ink-2">
              Recently edited
            </h2>
            <Link href="/admin/programs" className="inline-flex min-h-9 max-lg:min-h-11 items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
              All programs <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {o.recent.length ? (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_5.5rem] gap-3 border-b border-line px-6 py-3 text-label text-ink-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_8rem]">
                <span>Name</span>
                <span>Status</span>
                <span className="text-right">Last edited</span>
              </div>
              <ul>
                {o.recent.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-b-0">
                    <Link
                      href={`/admin/programs/${p.id}`}
                      className="grid min-h-14 grid-cols-[minmax(0,1fr)_6.5rem_5.5rem] items-center gap-3 px-6 py-2 hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_8rem]"
                    >
                      <span className="truncate text-[14px] font-bold tracking-[0.01em] text-ink">{p.name}</span>
                      <span>
                        <Chip tone={STATUS_CHIP[p.status]} className={p.status === "archived" ? "text-ink-3" : undefined}>
                          {STATUS_LABEL[p.status]}
                        </Chip>
                      </span>
                      <span className="text-right text-[13px] text-ink-2">{timeAgo(p.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="px-6 py-5 text-[13px] text-ink-2">No programs yet. Create one to start building weeks and sessions.</p>
          )}
        </Card>

        <section aria-labelledby="quick-title">
          <h2 id="quick-title" className="mb-3 text-label text-ink-2">
            Quick links
          </h2>
          <ul className="space-y-3">
            <QuickLink href="/admin/programs/new" title="+ New program" body="Set the length and days per week, then fill in each session." />
            <QuickLink href="/admin/programs" title="Programs" body="Edit, publish, archive or duplicate programs." />
            <QuickLink href="/admin/exercises/new" title="+ New exercise" body="Add a movement with cues, media and substitutes." />
            <QuickLink
              href="/admin/exercises"
              title="Exercise library"
              body={`${exerciseTotal} ${exerciseTotal === 1 ? "exercise" : "exercises"} · ${o.exercises.unpublished} unpublished`}
            />
          </ul>
        </section>
      </div>
    </div>
  );
}

function StatTile({ label, value, hint, href, tone = "ink" }: { label: string; value: number; hint?: string; href?: string; tone?: "ink" | "accent" }) {
  const inner = (
    <>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className={cn("mt-2.5 font-condensed text-[48px] font-black leading-[0.85] tnum sm:text-[56px]", tone === "accent" ? "text-signal" : "text-ink")}>{value}</dd>
      {hint ? <dd className="mt-2 text-[12px] text-ink-3">{hint}</dd> : null}
    </>
  );
  return (
    <div className="border-b border-r border-line bg-app">
      {href ? (
        <Link href={href} className="block px-5 py-5 transition-colors hover:bg-surface sm:px-6">
          {inner}
        </Link>
      ) : (
        <div className="px-5 py-5 sm:px-6">{inner}</div>
      )}
    </div>
  );
}

function QuickLink({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center justify-between gap-4 rounded-soft border border-line bg-surface px-6 py-5 shadow-raise transition-colors hover:border-line-strong"
      >
        <span className="min-w-0">
          <span className="block font-condensed text-[24px] font-black uppercase leading-none text-ink">{title}</span>
          <span className="mt-2 block text-[13px] text-ink-2">{body}</span>
        </span>
        <ArrowRight className="size-5 shrink-0 text-signal" aria-hidden strokeWidth={2.4} />
      </Link>
    </li>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading admin overview">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-4 h-12 w-40" />
      <Skeleton className="mt-8 h-11 w-full" />
      <div className="mt-6 grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
