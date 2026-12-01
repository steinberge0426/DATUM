import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getWorkoutState } from "@/server/services/workouts";
import { WorkoutMode } from "@/features/workout/workout-mode";
import { Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Workout" };

async function Loader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const state = await getWorkoutState(user.id, id);
  if (!state || state.status === "discarded") notFound();
  if (state.status === "completed") redirect(`/workout/${id}/summary`);
  return <WorkoutMode initial={state} />;
}

export default function WorkoutPage({ params }: PageProps<"/workout/[id]">) {
  return (
    <Suspense fallback={<WorkoutSkeleton />}>
      <Loader params={params} />
    </Suspense>
  );
}

function WorkoutSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading workout…" className="min-h-dvh bg-app">
      <p className="sr-only">Loading workout…</p>
      {/* Header strip, session name and clock, then the set table — the shapes of training mode. */}
      <div className="border-b border-line">
        <div className="mx-auto max-w-3xl px-5">
          <div className="flex h-14 items-center justify-between">
            <Skeleton className="size-11" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-11 w-20" />
          </div>
          <div className="flex items-end justify-between pb-4 pt-2">
            <div>
              <Skeleton className="h-10 w-44" />
              <Skeleton className="mt-2.5 h-3 w-28" />
            </div>
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-3xl px-5 pt-6">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-3.5 h-12 w-full" />
        <Skeleton className="mt-2 h-12 w-3/4" />
        <Skeleton className="mt-4 h-7 w-36" />
        <Skeleton className="mt-6 h-24 w-full" />
        <div className="mt-6 space-y-px border-t border-line pt-px">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[72px] w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
