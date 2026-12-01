"use client";

import { Button } from "@/components/ui/button";

export function RetryButton() {
  return (
    <Button variant="primary" size="lg" className="mt-8 w-full" onClick={() => window.location.reload()}>
      Try again
    </Button>
  );
}
