import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { Skeleton } from "@/components/ui/primitives";
import { CustomExerciseForm } from "@/features/exercises/custom-exercise-form";

export const metadata: Metadata = { title: "New exercise" };

export default function NewExercisePage(props: PageProps<"/exercises/new">) {
  return (
    <div className="mx-auto max-w-3xl">
      <header className="border-b border-line pb-5">
        <Link href="/exercises" className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-soft px-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal">
          <ArrowLeft className="size-4" /> Exercises
        </Link>
        <h1 className="mt-2.5 text-display text-[56px] text-ink sm:text-[64px]">
          New
          <br />
          exercise
        </h1>
        <p className="mt-3 max-w-prose text-[13px] leading-relaxed text-ink-2">Add a machine or variation the library does not have. Only you can see your custom exercises.</p>
      </header>
      <div className="pt-6">
        <Suspense fallback={<FormSkeleton />}>
          <FormLoader searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function FormLoader({ searchParams }: { searchParams: PageProps<"/exercises/new">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const raw = Array.isArray(sp.name) ? sp.name[0] : sp.name;
  return <CustomExerciseForm defaultName={(raw ?? "").slice(0, 80)} />;
}

function FormSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading form" className="space-y-[22px]">
      <Skeleton className="h-[78px]" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-24" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-[78px]" />
        <Skeleton className="h-[78px]" />
      </div>
      <Skeleton className="h-32" />
      <Skeleton className="h-[120px]" />
    </div>
  );
}
