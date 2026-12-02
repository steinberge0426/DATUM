"use client";

import { useEffect, useRef, useState } from "react";
import type { RestTimer as RestState } from "./store";
import { Button } from "@/components/ui/button";
import { PlasmaBlob } from "@/components/ui/plasma";

/* The rest band in the glass dock: a plasma field drains as the rest runs out; SKIP REST is the one blue button. */

export type NextSet = { label: string; line: string | null };

/** "02:47" for the accessible label. */
function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** "2:47" on screen, the way the board sets the digits. */
function fmtShort(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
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
  next,
  sound,
  onAdjust,
  onTogglePause,
  onSkip,
}: {
  rest: RestState;
  /** What comes after the rest: "set 3 of 4" and its load, if known. */
  next: NextSet | null;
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
  const left = Math.max(0, Math.min(1, remaining / total));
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
        new Notification("Rest is over", { body: next ? `Up next: ${next.label}${next.line ? `, ${next.line}` : ""}` : "Time for your next set.", tag: "datum-rest", silent: !sound });
      } catch {
        /* some browsers require a service worker for notifications */
      }
    }
  }, [over, paused, sound, next]);

  return (
    <div role="timer" aria-live="off" aria-label={`Rest timer, ${fmt(remaining)} remaining${paused ? ", paused" : ""}`} className="relative border-b border-glass-line animate-[var(--animate-rise)]">
      {/* The field drains with the rest: wide at the start, a glimmer at the end. It lives in its own
          clipped layer so the band itself never gains scrollable overflow. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <PlasmaBlob blur={30} style={{ left: -40, bottom: -70, top: "auto", height: 190, width: 120 + 310 * (over ? 0 : left), transition: paused ? "none" : "width 900ms linear" }} />
      </div>

      <div className="relative flex items-center justify-between gap-3 px-5 py-3 [@media(max-height:560px)]:py-1.5 [@media(max-height:320px)]:py-1">
        <div className="flex shrink-0 flex-col [@media(max-height:320px)]:flex-row [@media(max-height:320px)]:items-baseline [@media(max-height:320px)]:gap-2">
          <p className="text-label tracking-[0.12em] text-signal-strong">{over ? "Rest over" : paused ? "Paused" : "Rest, then"}</p>
          <p className="mt-0.5 text-display text-[48px] text-ink text-lit tnum [@media(max-height:560px)]:text-[28px] [@media(max-height:320px)]:mt-0 [@media(max-height:320px)]:text-[22px]" aria-hidden>
            {over ? "Go" : fmtShort(remaining)}
          </p>
        </div>
        {next ? (
          <div className="min-w-0 flex-1 text-right [@media(max-height:320px)]:hidden">
            <p className="truncate text-meta text-ink-2">Up next: {next.label}</p>
            {next.line ? <p className="mt-1 truncate font-condensed text-[22px] font-black leading-none text-ink tnum">{next.line}</p> : null}
          </div>
        ) : (
          <div className="flex-1" />
        )}
        <Button variant="primary" size="lg" className="shrink-0 px-3.5 tracking-[0.08em] [@media(max-height:320px)]:h-10" onClick={onSkip}>
          {over ? "Next set" : "Skip rest"}
        </Button>
      </div>

      {!over ? (
        <div className="relative flex items-center justify-center gap-1 border-t border-glass-line px-5 py-1 [@media(max-height:320px)]:hidden">
          <TimerBtn onClick={() => onAdjust(-30)} label="Subtract 30 seconds">
            −30
          </TimerBtn>
          <button type="button" onClick={onTogglePause} aria-label={paused ? "Resume timer" : "Pause timer"} className="inline-flex h-11 items-center justify-center rounded-soft px-5 text-label text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink">
            {paused ? "Resume" : "Pause"}
          </button>
          <TimerBtn onClick={() => onAdjust(30)} label="Add 30 seconds">
            +30
          </TimerBtn>
        </div>
      ) : null}
    </div>
  );
}

function TimerBtn({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="inline-flex h-11 min-w-14 items-center justify-center rounded-soft px-3 font-semicondensed text-[18px] font-black tnum text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink">
      {children}
    </button>
  );
}
