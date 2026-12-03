"use client";

/**
 * "Workout in progress" bar across the top of every app page while a workout is open, so the
 * lifter can get back to it from anywhere (QA V-23). Home and the Workout tab show their own
 * Resume card, so the bar stays off there; the workout screen itself has no app layout.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Play } from "lucide-react";
import { formatMinutes } from "@/domain/units";
import { useNow } from "@/features/workout/shared";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { nameLines } from "@/lib/format";

const HIDDEN_ON = new Set(["/", "/workout"]);
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" });

/** "23 min", "1 h 5 min"; after half a day it is a leftover, so name the day it started. */
export function sinceLabel(startedAtMs: number, nowMs: number): string {
  const sec = Math.max(0, (nowMs - startedAtMs) / 1000);
  return sec < 12 * 3600 ? formatMinutes(sec) : `started ${weekday.format(new Date(startedAtMs))}`;
}

export function ResumeBar({ id, name, startedAt }: { id: string; name: string; startedAt: number }) {
  const pathname = usePathname();
  const now = useNow(30_000);
  if (HIDDEN_ON.has(pathname)) return null;
  const since = now == null ? null : sinceLabel(startedAt, now);
  return (
    <div className="sticky top-0 z-30 border-b border-hot-line bg-surface/95 backdrop-blur-sm" role="region" aria-label="Workout in progress">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-5 py-2 sm:px-6 lg:px-10">
        <span className="size-2 shrink-0 rounded-[2px] bg-signal shadow-[0_0_10px_var(--color-signal)]" aria-hidden />
        {/* Phones stack the name over "In progress · 23 min" so the time is never the part cut off;
            wider screens keep one line and shorten the name first. The name reads as on the
            Workout tab ("Bench press", not "Bench — Bench press"). */}
        <div className="min-w-0 flex-1 text-[13px] leading-tight sm:flex sm:items-baseline sm:gap-1">
          <p className="min-w-0 truncate font-bold text-ink">{nameLines(name).join(" — ")}</p>
          <p className="truncate text-[12px] text-ink-2 max-sm:mt-0.5 max-sm:first-letter:uppercase sm:shrink-0 sm:text-[13px]">
            in progress{since ? <span className="tnum">{` · ${since}`}</span> : null}
          </p>
        </div>
        <Link
          href={`/workout/${id}`}
          className={cn(buttonClass("primary", "sm", "h-11 shrink-0 gap-1.5 px-4 lg:h-9"))}
        >
          <Play className="size-3.5" fill="currentColor" strokeWidth={0} aria-hidden />
          Resume
        </Link>
      </div>
    </div>
  );
}
