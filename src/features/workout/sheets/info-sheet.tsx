"use client";

import Link from "next/link";
import type { WorkoutExerciseState } from "@/lib/workout-types";
import { Sheet } from "@/components/ui/sheet";
import { ExerciseDetail, type ExerciseDetailData } from "@/features/exercises/exercise-detail";
import { LoadState, useFetched } from "../shared";

/** "How to do it": the exercise's detail page in a sheet, with a link to the full page. */
export function InfoSheet({ ex, onClose }: { ex: WorkoutExerciseState; onClose: () => void }) {
  const q = useFetched<ExerciseDetailData>(`/api/exercises/${ex.exercise.id}`);
  return (
    <Sheet open onClose={onClose} title={ex.exercise.name} size="lg">
      {q.data ? <ExerciseDetail ex={q.data} compact /> : <LoadState {...q} />}
      <Link href={`/exercises/${ex.exercise.slug}`} className="mt-6 inline-flex h-11 items-center text-[12px] font-extrabold uppercase tracking-[0.08em] text-signal-soft hover:underline">
        Open full exercise page
      </Link>
    </Sheet>
  );
}
