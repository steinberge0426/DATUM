import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/server/auth/dal";
import { listCoaches } from "@/server/services/admin-programs";
import { Card, Skeleton } from "@/components/ui/primitives";
import { ProgramMetaForm } from "@/features/admin/program-meta-form";

export const metadata: Metadata = { title: "New program · Admin" };

export default function NewProgramPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <NewProgram />
    </Suspense>
  );
}

async function NewProgram() {
  await requireAdmin();
  const coaches = await listCoaches();
  return (
    <div className="animate-[var(--animate-rise)]">
      <p className="text-label mb-2.5 text-ink-2">
        <Link href="/admin/programs" className="hover:text-ink">
          Programs
        </Link>
        <span className="mx-1.5">/</span>
        New
      </p>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <h1 className="text-display text-[40px] text-ink sm:text-[48px]">New program</h1>
        <p className="max-w-[44ch] text-[13px] text-ink-2">Start with the shape: name, length and training days. You build the sessions next. New programs stay drafts until you publish them.</p>
      </header>
      <Card className="mt-5 max-w-[920px] p-5 sm:p-6">
        <ProgramMetaForm
          mode="create"
          coaches={coaches}
          durationWeeks={8}
          initial={{
            name: "",
            slug: "",
            tagline: "",
            description: "",
            basedOn: "",
            goal: "build_muscle",
            difficulty: "intermediate",
            daysPerWeek: 3,
            defaultWeekdays: [1, 3, 5],
            equipment: ["barbell", "dumbbell", "bench"],
            location: "commercial_gym",
            coachId: "",
            accent: "",
          }}
        />
      </Card>
    </div>
  );
}
