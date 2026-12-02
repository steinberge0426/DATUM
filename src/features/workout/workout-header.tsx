"use client";

import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, CloudOff, Loader2 } from "lucide-react";
import type { Snapshot } from "./store";
import { pad2, useNow } from "./shared";
import { ProgressBar } from "@/components/ui/primitives";
import { formatDuration } from "@/domain/units";

/* The top of workout mode: the sticky strip (leave, sync state, FINISH, set progress) and the name line. */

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
  const attention = snap.status === "offline" || snap.status === "error";
  return (
    <>
      {/* Sticky strip: leave, mode / sync state, finish — and the set progress bar along its bottom edge. */}
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] backdrop-blur-md">
        <div className="mx-auto grid h-14 max-w-3xl grid-cols-[auto_minmax(0,1fr)_auto] items-center px-5">
          <Link href="/" aria-label="Leave workout mode (your workout keeps running)" className="-ml-3 inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink">
            <ChevronLeft className="size-6" />
          </Link>
          <div className="flex min-w-0 items-center justify-center gap-2.5">
            {attention ? null : <p className="text-label truncate text-signal">Training mode</p>}
            <SyncIndicator snap={snap} onRetry={onRetrySync} />
          </div>
          {!readOnly ? (
            <button
              type="button"
              onClick={onFinish}
              className="inline-flex h-11 items-center rounded-soft border border-chalk px-3.5 text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink transition-[background-color,transform] hover:bg-surface-3 active:scale-[0.98]"
            >
              Finish
            </button>
          ) : (
            <span className="w-11" aria-hidden />
          )}
        </div>
        <ProgressBar value={doneSets} max={totalSets} label="Sets completed" />
      </header>

      {/* Session name, position and the running clock. */}
      <div className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-end justify-between gap-4 px-5 pb-4 pt-3.5">
          <div className="min-w-0">
            <p className="text-display text-[44px] [overflow-wrap:anywhere] sm:text-[52px]">{snap.workout.name}</p>
            <p className="mt-2 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2 tnum">
              {pad2(exerciseIndex + 1)} / {pad2(exerciseCount)} exercises
            </p>
          </div>
          <p className="shrink-0 font-semicondensed text-[30px] font-extrabold leading-none tnum" aria-label={elapsed == null ? undefined : `Elapsed ${formatDuration(elapsed)}`}>
            {elapsed == null ? "–:––" : formatDuration(elapsed)}
          </p>
        </div>
      </div>
    </>
  );
}

export function SyncIndicator({ snap, onRetry }: { snap: Snapshot; onRetry: () => void }) {
  const n = snap.outbox.length;
  if (snap.status === "offline") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-soft border border-warn/40 bg-warn/8 px-2.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-warn" aria-live="polite">
        <CloudOff className="size-3.5" /> Offline{n ? ` · ${n} queued` : ""}
      </button>
    );
  }
  if (snap.status === "error") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-soft border border-bad/40 bg-bad/8 px-2.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-bad" aria-live="assertive" title={snap.lastError ?? undefined}>
        <AlertTriangle className="size-3.5" /> Unable to save. Retry
      </button>
    );
  }
  if (snap.status === "saving" || snap.status === "pending") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-ink-3" aria-live="polite">
        <Loader2 className="size-3.5 animate-spin" /> <span className="sr-only sm:not-sr-only">Saving set…</span>
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-ink-3" aria-live="polite">
      <Check className="size-3.5" /> <span className="sr-only sm:not-sr-only">Saved</span>
    </span>
  );
}
