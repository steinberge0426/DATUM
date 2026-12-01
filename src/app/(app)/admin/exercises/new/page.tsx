import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/server/auth/dal";
import { Card, Skeleton } from "@/components/ui/primitives";
import { EMPTY_EXERCISE, ExerciseForm } from "@/features/admin/exercise-form";

export const metadata: Metadata = { title: "New exercise · Admin" };

export default function NewExercisePage() {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <NewExercise />
    </Suspense>
  );
}

async function NewExercise() {
  await requireAdmin();
  return (
    <div className="animate-[var(--animate-rise)]">
      <p className="text-label mb-2.5 text-ink-2">
        <Link href="/admin/exercises" className="hover:text-ink">
          Exercises
        </Link>
        <span className="mx-1.5">/</span>
        New
      </p>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <h1 className="text-display text-[40px] text-ink sm:text-[48px]">New exercise</h1>
        <p className="max-w-[44ch] text-[13px] text-ink-2">Add the movement first. Media and substitutes can be added once it is saved.</p>
      </header>
      <Card className="mt-5 max-w-[920px] p-5 sm:p-6">
        <ExerciseForm mode="create" initial={EMPTY_EXERCISE} />
      </Card>
    </div>
  );
}
