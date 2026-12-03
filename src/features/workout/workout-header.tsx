"use client";

import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, CloudOff, Loader2 } from "lucide-react";
import type { Snapshot } from "./store";
import { useNow } from "./shared";
import { ProgressBar } from "@/components/ui/primitives";
import { formatDuration } from "@/domain/units";

/*
 * The top of workout mode, as the Main board draws it: one compact sticky row (leave, the workout's
 * name over "Exercise 1 of 6", the clock, FINISH) with the 3 px filament of logged sets along its
 * bottom edge. The sync state lives on the name's second line so the header stays one row tall.
 */

export function WorkoutHeader({
  snap,
  doneSets,
  totalSets,
  exerciseIndex,
  exerciseCount,
  onFinish,
  onRetrySync,
  readOnly,
}: {
  snap: Snapshot;
  doneSets: number;
  totalSets: number;
  exerciseIndex: number;
  exerciseCount: number;
  onFinish: () => void;
  onRetrySync: () => void;
  readOnly: boolean;
}) {
  const now = useNow(1000);
  const elapsed = now == null ? null : Math.max(0, Math.floor((now - snap.workout.startedAt) / 1000));
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-5 pt-2.5 [@media(max-height:320px)]:pt-0.5">
        <Link href="/" aria-label="Leave workout mode (your workout keeps running)" className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink">
          <ChevronLeft className="size-[22px]" strokeWidth={1.8} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-condensed text-[18px] font-black uppercase leading-none tracking-[0.01em] text-ink">{snap.workout.name}</p>
          <div className="mt-[3px] flex min-w-0 items-center gap-2.5">
            <p className="whitespace-nowrap text-label text-ink-2">
              Exercise {exerciseIndex + 1} of {exerciseCount}
            </p>
            <SyncIndicator snap={snap} onRetry={onRetrySync} />
          </div>
        </div>
        <p className="mr-2.5 shrink-0 font-semicondensed text-[22px] font-extrabold leading-none text-ink tnum" aria-label={elapsed == null ? undefined : `Elapsed ${formatDuration(elapsed)}`}>
          {elapsed == null ? "–:––" : formatDuration(elapsed)}
        </p>
        {!readOnly ? (
          <button
            type="button"
            onClick={onFinish}
            className="inline-flex h-11 shrink-0 items-center rounded-soft border border-chalk px-3 text-[12px] font-extrabold uppercase tracking-[0.06em] text-ink transition-[background-color,transform] hover:bg-surface-3 active:scale-[0.98]"
          >
            Finish
          </button>
        ) : (
          <span className="w-11" aria-hidden />
        )}
      </div>
      <ProgressBar className="mt-2.5 [@media(max-height:320px)]:mt-0.5" value={doneSets} max={totalSets} label="Sets completed" lit core />
    </header>
  );
}

export function SyncIndicator({ snap, onRetry }: { snap: Snapshot; onRetry: () => void }) {
  const n = snap.outbox.length;
  if (snap.status === "offline") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-soft border border-warn/40 bg-warn/8 px-2 text-[10px] font-extrabold uppercase tracking-[0.08em] text-warn" aria-live="polite">
        <CloudOff className="size-3" /> Offline{n ? ` · ${n} queued` : ""}
      </button>
    );
  }
  if (snap.status === "error") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-soft border border-bad/40 bg-bad/8 px-2 text-[10px] font-extrabold uppercase tracking-[0.08em] text-bad" aria-live="assertive" title={snap.lastError ?? undefined}>
        {/* Nothing queued means the server refused a value (S-38): there is nothing to retry, the saved value is back on screen. */}
        <AlertTriangle className="size-3" /> {n ? "Unable to save. Retry" : "Not saved"}
        {snap.lastError ? <span className="sr-only">. {snap.lastError}</span> : null}
      </button>
    );
  }
  if (snap.status === "saving" || snap.status === "pending") {
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-ink-3" aria-live="polite">
        <Loader2 className="size-3 animate-spin" /> <span className="sr-only sm:not-sr-only">Saving set…</span>
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-ink-3" aria-live="polite">
      <Check className="size-3" /> <span className="sr-only sm:not-sr-only">Saved</span>
    </span>
  );
}
