import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/server/auth/dal";
import { getBuilder } from "@/server/services/admin-programs";
import { Card, Skeleton } from "@/components/ui/primitives";
import { LinkTabs } from "@/components/ui/tabs";
import { SaveStatusProvider } from "@/features/admin/ui";
import { BuilderHeader } from "@/features/admin/builder/builder-header";
import { WeekBar, WeekPanel } from "@/features/admin/builder/week-panel";
import { ProgramImage } from "@/features/admin/builder/program-image";
import { ProgramMetaForm } from "@/features/admin/program-meta-form";

export const metadata: Metadata = { title: "Program builder · Admin" };

export default function ProgramBuilderPage(props: PageProps<"/admin/programs/[id]">) {
  return (
    <Suspense fallback={<BuilderSkeleton />}>
      <Builder {...props} />
    </Suspense>
  );
}

async function Builder({ params, searchParams }: PageProps<"/admin/programs/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const weekParam = Number(Array.isArray(sp.week) ? sp.week[0] : sp.week);
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) === "details" ? "details" : "schedule";
  const data = await getBuilder(id, Number.isInteger(weekParam) ? weekParam : undefined);
  if (!data) notFound();
  const p = data.program;
  const base = `/admin/programs/${p.id}`;

  return (
    <SaveStatusProvider>
      <div className="animate-[var(--animate-rise)]">
        <BuilderHeader data={data} />
        <div className="mb-5">
          <LinkTabs
            label="Program builder sections"
            active={tab}
            items={[
              { key: "schedule", href: data.week ? `${base}?week=${data.week.weekNumber}` : base, label: "Weeks & sessions" },
              { key: "details", href: `${base}?tab=details`, label: "Details" },
            ]}
          />
        </div>
        {tab === "details" ? (
          <Card className="max-w-[920px] p-5 sm:p-6">
            <ProgramImage programId={p.id} imageUrl={p.imageUrl} accent={p.accent} name={p.name} />
            <ProgramMetaForm
              key={JSON.stringify([p.name, p.slug, p.tagline, p.description, p.basedOn, p.goal, p.difficulty, p.daysPerWeek, p.defaultWeekdays, p.equipment, p.location, p.coachId, p.accent])}
              mode="edit"
              programId={p.id}
              coaches={data.coaches}
              durationWeeks={p.durationWeeks}
              structureLocked={data.structureLocked}
              followers={data.followers}
              initial={{
                name: p.name,
                slug: p.slug,
                tagline: p.tagline ?? "",
                description: p.description ?? "",
                basedOn: p.basedOn ?? "",
                goal: p.goal,
                difficulty: p.difficulty,
                daysPerWeek: p.daysPerWeek,
                defaultWeekdays: p.defaultWeekdays,
                equipment: p.equipment,
                location: p.location,
                coachId: p.coachId ?? "",
                accent: p.accent ?? "",
              }}
            />
          </Card>
        ) : (
          <>
            <WeekBar data={data} />
            <WeekPanel key={data.week?.id ?? "none"} data={data} />
          </>
        )}
      </div>
    </SaveStatusProvider>
  );
}

function BuilderSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading program builder">
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-4 h-11 w-80 max-w-full" />
      <Skeleton className="mt-4 h-10 w-full" />
      <Skeleton className="mt-6 h-10 w-full" />
      <div className="mt-5 flex gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-28" />
        ))}
      </div>
      <Skeleton className="mt-4 h-36" />
      <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
