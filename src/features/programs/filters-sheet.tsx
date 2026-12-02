"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/**
 * The phone's "More filters" button and the sheet it opens. The filters inside are plain links
 * (server-rendered), so the sheet is only a container: it closes when the URL changes under it.
 */
export function FiltersSheet({ active, count, children }: { active: number; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const key = `${pathname}?${search}`;
  const [seen, setSeen] = useState(key);
  // A tapped filter navigates; close once the URL under the sheet has changed.
  if (key !== seen) {
    setSeen(key);
    setOpen(false);
  }
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="-mr-1 inline-flex h-11 items-center gap-2 px-1 text-hint text-ink-2 hover:text-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-4">
          <path d="M4 7h16M4 17h16" />
          <circle cx="9" cy="7" r="2.2" fill="var(--bg)" />
          <circle cx="15" cy="17" r="2.2" fill="var(--bg)" />
        </svg>
        More filters{active ? <span className="tnum"> ({active})</span> : null}
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="More filters"
        footer={
          <Button variant="primary" size="lg" className="w-full" onClick={() => setOpen(false)}>
            Show {count} {count === 1 ? "program" : "programs"}
          </Button>
        }
      >
        {children}
      </Sheet>
    </>
  );
}
