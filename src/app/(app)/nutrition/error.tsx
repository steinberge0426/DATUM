"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/primitives";

export default function NutritionError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div>
      <PageHeader title="Nutrition" />
      <EmptyState
        title="Your food log did not load"
        body={`Nothing you logged is lost. Check your connection and try again.${digest ? ` Reference ${digest}.` : ""}`}
        action={
          <Button variant="primary" onClick={() => retry()} icon={<RotateCcw className="size-4" />}>
            Try again
          </Button>
        }
      />
    </div>
  );
}
