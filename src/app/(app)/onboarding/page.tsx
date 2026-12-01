import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getOnboardingDefaults } from "@/server/services/profile";
import { Skeleton } from "@/components/ui/primitives";
import { OnboardingFlow } from "@/features/onboarding/onboarding-flow";

export const metadata: Metadata = { title: "Set up your training" };

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}

async function Onboarding() {
  const user = await requireUser();
  const d = await getOnboardingDefaults(user.id);
  return (
    <OnboardingFlow
      firstName={user.name.split(" ")[0] ?? ""}
      initial={{
        goal: d.goal,
        experience: d.experience,
        daysPerWeek: d.daysPerWeek,
        equipment: d.equipment,
        location: d.location,
        units: d.units,
        bodyweightKg: d.bodyweightKg,
        heightCm: d.heightCm,
      }}
    />
  );
}

function OnboardingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="mx-auto max-w-xl">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="mt-10 h-28 w-4/5" />
      <Skeleton className="mt-4 h-4 w-3/5" />
      <div className="mt-8 space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </div>
  );
}
