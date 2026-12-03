import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { requireAdmin } from "@/server/auth/dal";
import { listAdminPrograms } from "@/server/services/admin-programs";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { AdminNav } from "@/features/admin/admin-nav";
import { STATUS_LABEL } from "@/features/admin/options";
import { GOAL_LABEL, LEVEL_LABEL, timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Programs · Admin" };

const STATUS_CHIP = { draft: "neutral", published: "signal", archived: "neutral" } as const;

const COLS = "xl:grid-cols-[minmax(200px,2fr)_7rem_4.5rem_4.5rem_6rem_minmax(6rem,1fr)_2.5rem]";

export default function AdminProgramsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ProgramList />
    </Suspense>
  );
}

async function ProgramList() {
  const admin = await requireAdmin();
  const rows = await listAdminPrograms();
  const published = rows.filter((p) => p.status === "published").length;
  const drafts = rows.filter((p) => p.status === "draft").length;
  const archived = rows.length - published - drafts;
  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        eyebrow={
          <span className="tnum">
            {rows.length} {rows.length === 1 ? "program" : "programs"} · {published} published · {drafts} {drafts === 1 ? "draft" : "drafts"}
            {archived ? ` · ${archived} archived` : ""}
          </span>
        }
        title="Programs"
        className="border-b border-line pb-6 [&_h1]:text-[56px]"
        action={
          <ButtonLink href="/admin/programs/new" variant="primary" size="md" icon={<Plus className="size-4" />}>
            New program
          </ButtonLink>
        }
      />
      <AdminNav active="programs" accounts={admin.role === "admin"} />
      {rows.length === 0 ? (
        <EmptyState
          title="No programs yet"
          body="Create a program, choose how many weeks and training days it has, then fill each session with exercises and sets."
          action={
            <ButtonLink href="/admin/programs/new" variant="primary">
              Create the first program
            </ButtonLink>
          }
        />
      ) : (
        <Card aria-label="Programs" className="overflow-hidden">
          <div className={`hidden gap-3 border-b border-line px-6 py-3.5 text-label text-ink-2 xl:grid ${COLS}`}>
            <span>Name</span>
            <span>Status</span>
            <span className="text-right">Weeks</span>
            <span className="text-right">Days/wk</span>
            <span className="text-right">Following</span>
            <span className="text-right">Updated</span>
            <span />
          </div>
          <ul>
            {rows.map((p) => (
              <li key={p.id} className="border-b border-line">
                <Link
                  href={`/admin/programs/${p.id}`}
                  className={`grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-5 py-3 transition-colors hover:bg-surface-2 sm:px-6 xl:py-2 ${COLS}`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span aria-hidden className="h-9 w-[3px] shrink-0 bg-surface-3" style={p.accent ? { backgroundColor: p.accent } : undefined} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-bold tracking-[0.01em] text-ink">{p.name}</span>
                      <span className="mt-0.5 block truncate text-[12px] font-medium text-ink-2">
                        {GOAL_LABEL[p.goal]} · {LEVEL_LABEL[p.difficulty]}
                        {p.coachName ? ` · ${p.coachName}` : ""}
                      </span>
                    </span>
                  </span>
                  <span className="justify-self-end xl:justify-self-start">
                    <Chip tone={STATUS_CHIP[p.status]} className={p.status === "archived" ? "text-ink-3" : undefined}>
                      {STATUS_LABEL[p.status]}
                    </Chip>
                  </span>
                  <span className="col-span-2 flex flex-wrap gap-x-3 text-[12px] text-ink-2 tnum xl:hidden">
                    <span>{p.durationWeeks} weeks</span>
                    <span>{p.daysPerWeek} days a week</span>
                    {p.activeEnrollments ? <span>{p.activeEnrollments} following</span> : null}
                    <span className="text-ink-3">Updated {timeAgo(p.updatedAt)}</span>
                  </span>
                  <span className="hidden text-right font-semicondensed text-[18px] font-extrabold tnum text-ink xl:block">{p.durationWeeks}</span>
                  <span className="hidden text-right font-semicondensed text-[18px] font-extrabold tnum text-ink xl:block">{p.daysPerWeek}</span>
                  <span className="hidden text-right font-semicondensed text-[18px] font-extrabold tnum xl:block">
                    {p.activeEnrollments ? (
                      <span className="text-ink">{p.activeEnrollments}</span>
                    ) : (
                      <>
                        <span aria-hidden className="text-ink-3">
                          &mdash;
                        </span>
                        <span className="sr-only">None</span>
                      </>
                    )}
                  </span>
                  <span className="hidden text-right text-[13px] text-ink-2 xl:block">{timeAgo(p.updatedAt)}</span>
                  <span className="hidden size-10 items-center justify-center text-ink-2 xl:inline-flex" aria-hidden>
                    <ChevronRight className="size-4" strokeWidth={2.4} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3 px-6 py-3.5 text-[12px] text-ink-2 tnum">
            <span>
              Showing {rows.length} of {rows.length}
            </span>
            <span>Sorted by last edited</span>
          </div>
        </Card>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading programs">
      <Skeleton className="h-3 w-56" />
      <Skeleton className="mt-4 h-12 w-64" />
      <Skeleton className="mt-8 h-11 w-full" />
      <Skeleton className="mt-6 h-[28rem]" />
    </div>
  );
}
