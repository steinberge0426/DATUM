"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, SkipForward } from "lucide-react";
import type { RestTimer as RestState } from "./store";
import { cn } from "@/lib/cn";

function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** One short tone via Web Audio — no asset download, respects the user's sound setting. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.5);
    o.onended = () => void ctx.close();
  } catch {
    /* audio unavailable */
  }
}

export function RestTimer({
  rest,
  nextLabel,
  sound,
  onAdjust,
  onTogglePause,
  onSkip,
}: {
  rest: RestState;
  nextLabel: string | null;
  sound: boolean;
  onAdjust: (deltaSec: number) => void;
  onTogglePause: () => void;
  onSkip: () => void;
}) {
  const paused = rest.pausedRemainingMs != null;
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);

  useEffect(() => {
    if (paused) return;
    let raf = 0;
    const tick = () => {
      setNow(Date.now());
      raf = window.setTimeout(tick, 250) as unknown as number;
    };
    tick();
    return () => window.clearTimeout(raf);
  }, [paused, rest.endsAt]);

  const remaining = paused ? rest.pausedRemainingMs! : rest.endsAt - now;
  const total = rest.durationSec * 1000;
  const pct = Math.max(0, Math.min(1, 1 - remaining / total));
  const over = remaining <= 0;

  useEffect(() => {
    fired.current = false;
  }, [rest.endsAt]);

  useEffect(() => {
    if (!over || fired.current || paused) return;
    fired.current = true;
    if (sound) beep();
    navigator.vibrate?.([180, 80, 180]);
    if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("Rest is over", { body: nextLabel ? `Next: ${nextLabel}` : "Time for your next set.", tag: "datum-rest", silent: !sound });
      } catch {
        /* some browsers require a service worker for notifications */
      }
    }
  }, [over, paused, sound, nextLabel]);

  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={`Rest timer, ${fmt(remaining)} remaining${paused ? ", paused" : ""}`}
      className={cn("border-b animate-[var(--animate-rise)]", over ? "border-signal bg-signal text-signal-ink" : "border-line bg-app text-ink")}
    >
      {/* Rest elapsed: a chalk bar filling left to right (black on blue once the rest is over). */}
      <div className={cn("relative h-[3px] w-full", over ? "bg-signal-ink/15" : "bg-surface-3")}>
        <div className={cn("absolute inset-y-0 left-0", over ? "bg-signal-ink/40" : "bg-chalk")} style={{ width: `${pct * 100}%`, transition: paused ? "none" : "width 250ms linear" }} />
      </div>

      {/* Short viewports (phone landscape, keyboard up): the figure moves into the control row so the set table stays usable. */}
      <div className="flex items-end justify-between gap-4 px-5 pb-3 pt-3 [@media(max-height:560px)]:hidden">
        <div className="min-w-0 shrink-0">
          {/* Plain string: twMerge would drop `text-label` next to a text colour. */}
          <p className={`text-label ${over ? "text-signal-ink/70" : "text-signal"}`}>{over ? "Rest over" : paused ? "Paused" : "Rest"}</p>
          <p className="text-display mt-1 text-[56px] tnum" aria-hidden>
            {over ? "GO" : fmt(remaining)}
          </p>
        </div>
        {nextLabel ? (
          <p className={cn("min-w-0 text-right text-[12px] font-semibold uppercase tracking-[0.06em]", over ? "text-signal-ink/80" : "text-ink-2")}>
            Next
            <span className={cn("mt-0.5 block truncate text-[15px] font-extrabold normal-case tracking-normal", over ? "text-signal-ink" : "text-ink")}>{nextLabel}</span>
          </p>
        ) : null}
      </div>

      <div
        className={cn(
          "grid border-t",
          over
            ? "grid-cols-1 border-signal-ink/20 [@media(max-height:560px)]:grid-cols-[auto_1fr]"
            : "grid-cols-[1fr_1.4fr_1fr] border-line [@media(max-height:560px)]:grid-cols-[auto_1fr_1.4fr_1fr_1fr]",
        )}
      >
        <p
          aria-hidden
          className={cn(
            "hidden items-center gap-2 px-3 font-semicondensed text-[22px] font-black tnum [@media(max-height:560px)]:flex",
            over ? "text-signal-ink" : paused ? "text-ink-2" : "text-ink",
          )}
        >
          <span className={`text-label ${over ? "text-signal-ink/70" : "text-signal"}`}>{over ? "Rest over" : paused ? "Paused" : "Rest"}</span>
          {over ? "GO" : fmt(remaining)}
        </p>
        {!over ? (
          <TimerBtn onClick={() => onAdjust(-30)} label="Subtract 30 seconds" className="border-r border-line [@media(max-height:560px)]:border-l">
            −30
          </TimerBtn>
        ) : null}
        <button
          type="button"
          onClick={onSkip}
          className={cn(
            "inline-flex h-14 items-center justify-center gap-2 font-semicondensed text-[18px] font-black uppercase tracking-[0.06em] transition-colors active:scale-[0.98] [@media(max-height:560px)]:h-12",
            over ? "bg-signal-ink text-signal" : "bg-signal text-signal-ink shadow-cta hover:bg-signal-strong",
          )}
        >
          {over ? "Next set" : "Skip"}
          <SkipForward className="size-4" />
        </button>
        {!over ? (
          <TimerBtn onClick={() => onAdjust(30)} label="Add 30 seconds" className="border-l border-line">
            +30
          </TimerBtn>
        ) : null}
        {!over ? (
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? "Resume timer" : "Pause timer"}
            className="col-span-full flex h-12 w-full items-center justify-center gap-2 border-t border-line text-label text-ink-2 transition-colors hover:bg-surface hover:text-ink [@media(max-height:560px)]:col-span-1 [@media(max-height:560px)]:border-l [@media(max-height:560px)]:border-t-0"
          >
            {paused ? <Play className="size-3.5" fill="currentColor" /> : <Pause className="size-3.5" fill="currentColor" />}
            <span className="[@media(max-height:560px)_and_(max-width:639px)]:sr-only">{paused ? "Resume" : "Pause"}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

function TimerBtn({ children, onClick, label, className }: { children: React.ReactNode; onClick: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn("inline-flex h-14 items-center justify-center font-semicondensed text-[24px] font-black tnum text-ink transition-colors hover:bg-surface [@media(max-height:560px)]:h-12 [@media(max-height:560px)]:text-[18px]", className)}
    >
      {children}
    </button>
  );
}
