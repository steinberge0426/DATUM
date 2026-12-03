import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, Search } from "lucide-react";
import { requireAdmin } from "@/server/auth/dal";
import { listAdminExercises } from "@/server/services/admin-exercises";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card, Chip, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { inputClass, Select } from "@/components/ui/form";
import { AdminNav } from "@/features/admin/admin-nav";
import { TRACKING_LABEL } from "@/features/admin/options";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Exercise library · Admin" };

/* USED IN and STATUS get room of their own so the heads and the count never touch the chip (QA V-25). */
const COLS = "xl:grid-cols-[minmax(160px,1.8fr)_minmax(120px,1.4fr)_minmax(90px,1fr)_minmax(90px,1fr)_4rem_5.5rem_8rem]";

export default function AdminExercisesPage(props: PageProps<"/admin/exercises">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ExerciseList {...props} />
    </Suspense>
  );
}

async function ExerciseList({ searchParams }: PageProps<"/admin/exercises">) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").slice(0, 80);
  const statusParam = typeof sp.status === "string" ? sp.status : "";
  const status = statusParam === "published" || statusParam === "unpublished" ? statusParam : undefined;
  const rows = await listAdminExercises({ q, status });
  const filtered = !!(q || status);
  const published = rows.filter((e) => e.isPublished).length;
  const unpublished = rows.length - published;

  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        eyebrow={
          <span className="tnum">
            {rows.length} {rows.length === 1 ? "exercise" : "exercises"} · {published} published · {unpublished} unpublished
            {filtered ? " · filtered" : ""}
          </span>
        }
        title="Exercises"
        className="border-b border-line pb-6 [&_h1]:text-[56px]"
        action={
          <ButtonLink href="/admin/exercises/new" variant="primary" size="md" icon={<Plus className="size-4" />}>
            New exercise
          </ButtonLink>
        }
      />
      <AdminNav active="exercises" accounts={admin.role === "admin"} />

      <Form role="search" action="/admin/exercises" className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1 sm:max-w-[420px]">
          <span className="sr-only">Search exercises</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-2" aria-hidden />
          <input type="search" name="q" defaultValue={q} placeholder="Search by name" className={cn(inputClass, "h-10 pl-9 text-[14px]")} />
        </label>
        <div className="flex gap-2 sm:ml-auto">
          <Select name="status" defaultValue={status ?? ""} aria-label="Filter by status" className="h-10 flex-1 text-[13px] sm:w-44 sm:flex-none">
            <option value="">All exercises</option>
            <option value="published">Published</option>
            <option value="unpublished">Unpublished</option>
          </Select>
          <button type="submit" className={buttonClass("secondary", "sm", "h-10 px-4 text-[12px]")}>
            Search
          </button>
        </div>
      </Form>

      {rows.length === 0 ? (
        <EmptyState
          title={filtered ? "No exercises match" : "The library is empty"}
          body={filtered ? "Try a shorter search or clear the filter." : "Add the movements your programs use, with cues, media and substitutes."}
          action={
            filtered ? (
              <ButtonLink href="/admin/exercises" variant="secondary">
                Clear search
              </ButtonLink>
            ) : (
              <ButtonLink href="/admin/exercises/new" variant="primary">
                Add an exercise
              </ButtonLink>
            )
          }
        />
      ) : (
        <Card aria-label="Exercise library" className="overflow-hidden">
          <div className={`hidden gap-3 border-b border-line px-6 py-3.5 text-label text-ink-2 xl:grid ${COLS}`}>
            <span>Name</span>
            <span>Muscles</span>
            <span>Equipment</span>
            <span>Tracking</span>
            <span className="text-right">Media</span>
            <span className="pr-3 text-right">Used in</span>
            <span>Status</span>
          </div>
          <ul>
            {rows.map((e) => {
              const muscles = e.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(" · ");
              const equipment = EQUIPMENT_LABEL[e.equipment] ?? e.equipment;
              const tracking = TRACKING_LABEL[e.trackingType as keyof typeof TRACKING_LABEL] ?? e.trackingType;
              return (
                <li key={e.id} className="border-b border-line">
                  <Link
                    href={`/admin/exercises/${e.id}`}
                    className={`grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-5 py-3 transition-colors hover:bg-surface-2 sm:px-6 xl:py-2 ${COLS}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-bold tracking-[0.01em] text-ink">{e.name}</span>
                      <span className="mt-0.5 block truncate text-[12px] font-medium text-ink-2 xl:hidden">
                        {equipment} · {muscles || "No muscles set"} · {tracking}
                      </span>
                    </span>
                    <span className="justify-self-end xl:order-last xl:justify-self-start">
                      <Chip tone={e.isPublished ? "signal" : "neutral"}>{e.isPublished ? "Published" : "Unpublished"}</Chip>
                    </span>
                    <span className="hidden truncate text-[13px] text-ink xl:block">{muscles || <span className="text-ink-3">No muscles set</span>}</span>
                    <span className="hidden truncate text-[13px] text-ink-2 xl:block">{equipment}</span>
                    <span className="hidden truncate text-[13px] text-ink-2 xl:block">{tracking}</span>
                    <span className="hidden text-right font-semicondensed text-[18px] font-extrabold tnum xl:block" title="Media items">
                      <span className="sr-only">Media items: </span>
                      {e.mediaCount ? (
                        <span className="text-ink">{e.mediaCount}</span>
                      ) : (
                        <>
                          <span aria-hidden className="text-bad">
                            &mdash;
                          </span>
                          <span className="sr-only">none</span>
                        </>
                      )}
                    </span>
                    <span className="hidden pr-3 text-right font-semicondensed text-[18px] font-extrabold tnum text-ink xl:block">
                      <span className="sr-only">Used in program slots: </span>
                      {e.programUses}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 px-6 py-3.5 text-[12px] text-ink-2 tnum">
            <span>
              Showing {rows.length} of {rows.length}
            </span>
            <span>{q ? "Sorted by best match" : "Sorted by name"}</span>
          </div>
        </Card>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading exercise library">
      <Skeleton className="h-3 w-64" />
      <Skeleton className="mt-4 h-12 w-72" />
      <Skeleton className="mt-8 h-11 w-full" />
      <Skeleton className="mt-6 h-10 w-full" />
      <Skeleton className="mt-5 h-[30rem]" />
    </div>
  );
}
