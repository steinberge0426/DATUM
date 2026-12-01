"use client";

import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";

/** Error boundary for the admin area: unexpected failures, never validation errors. */
export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto max-w-xl p-6 sm:p-8">
      <h1 className="text-display text-[40px] text-ink">Something went wrong</h1>
      <p className="mt-4 text-[13px] leading-relaxed text-ink-2">This admin page could not load. Your saved changes are safe. Try again, or go back to the overview.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" size="md" onClick={reset}>
          Try again
        </Button>
        <ButtonLink href="/admin" variant="secondary" size="md">
          Admin overview
        </ButtonLink>
      </div>
    </Card>
  );
}
