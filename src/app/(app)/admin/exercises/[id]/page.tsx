import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Eye } from "lucide-react";
import { requireAdmin } from "@/server/auth/dal";
import { getAdminExercise } from "@/server/services/admin-exercises";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, Skeleton } from "@/components/ui/primitives";
import { ExerciseForm } from "@/features/admin/exercise-form";
import { ExerciseMedia } from "@/features/admin/exercise-media";
import { ExerciseSubstitutions } from "@/features/admin/exercise-substitutions";

export const metadata: Metadata = { title: "Edit exercise · Admin" };

export default function EditExercisePage(props: PageProps<"/admin/exercises/[id]">) {
  return (
    <Suspense fallback={<EditSkeleton />}>
      <EditExercise {...props} />
    </Suspense>
  );
}

async function EditExercise({ params }: PageProps<"/admin/exercises/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const detail = await getAdminExercise(id);
  if (!detail) notFound();
  const ex = detail.exercise;
  return (
    <div className="animate-[var(--animate-rise)]">
      <p className="text-label mb-2.5 text-ink-2">
        <Link href="/admin/exercises" className="hover:text-ink">
          Exercises
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink">{ex.name}</span>
      </p>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3.5">
          <h1 className="text-display text-[40px] text-ink sm:text-[48px]">{ex.name}</h1>
          <Chip tone={ex.isPublished ? "signal" : "neutral"}>{ex.isPublished ? "Published" : "Unpublished"}</Chip>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="mr-2 text-[12px] text-ink-2 tnum">
            {detail.programUses ? `Used in ${detail.programUses} ${detail.programUses === 1 ? "program" : "programs"}` : "Not used in any program"}
          </span>
          {ex.isPublished ? (
            <ButtonLink href={`/exercises/${ex.slug}`} variant="secondary" size="sm" className="h-10 px-4 text-[12px]" icon={<Eye className="size-4" />}>
              View
            </ButtonLink>
          ) : null}
        </div>
      </header>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)] lg:items-start">
        <Card className="p-5 sm:p-6">
          <ExerciseForm
            key={JSON.stringify([ex.name, ex.slug, ex.description, ex.notes, ex.instructions, ex.formCues, ex.commonMistakes, ex.primaryMuscles, ex.secondaryMuscles, ex.equipment, ex.movementPattern, ex.bodyRegion, ex.difficulty, ex.trackingType, ex.isPublished])}
            mode="edit"
            exerciseId={ex.id}
            initial={{
              name: ex.name,
              slug: ex.slug,
              description: ex.description ?? "",
              notes: ex.notes ?? "",
              instructions: ex.instructions.join("\n"),
              formCues: ex.formCues.join("\n"),
              commonMistakes: ex.commonMistakes.join("\n"),
              primaryMuscles: ex.primaryMuscles,
              secondaryMuscles: ex.secondaryMuscles,
              equipment: ex.equipment,
              movementPattern: ex.movementPattern ?? "",
              bodyRegion: ex.bodyRegion,
              difficulty: ex.difficulty,
              trackingType: ex.trackingType,
              isPublished: ex.isPublished,
            }}
          />
        </Card>
        <div className="grid gap-6">
          <Card>
            <ExerciseMedia exerciseId={ex.id} exerciseName={ex.name} media={detail.media} />
          </Card>
          <Card>
            <ExerciseSubstitutions exerciseId={ex.id} exerciseName={ex.name} subs={detail.substitutions} />
          </Card>
        </div>
      </div>
    </div>
  );
}

function EditSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading exercise">
      <Skeleton className="h-3 w-48" />
      <Skeleton className="mt-4 h-11 w-80 max-w-full" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <Skeleton className="h-[40rem]" />
        <div className="grid gap-6">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </div>
  );
}
