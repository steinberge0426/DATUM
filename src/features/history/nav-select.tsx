"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";
import { Select } from "@/components/ui/form";
import { cn } from "@/lib/cn";

/** A labelled select whose options are links: choosing one navigates (URL keeps the state). */
export function NavSelect({
  label,
  value,
  options,
  className,
  hideLabel = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
  className?: string;
  hideLabel?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-label mb-1.5 block text-ink-2"}>
        {label}
      </label>
      <Select
        id={id}
        value={value}
        aria-busy={pending}
        className={cn("font-bold tracking-[0.02em]", pending && "opacity-70")}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value);
          if (next) start(() => router.push(next.href, { scroll: false }));
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
