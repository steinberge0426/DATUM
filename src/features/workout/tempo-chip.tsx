"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { describeTempo, parseTempo, tempoPhaseAt, type Tempo } from "@/domain/tempo";

/*
 * Tempo meter. Shows the prescribed four counts (down / hold / up / hold) as a compact chip and,
 * with `pacer`, a PACE button that lights each phase in turn so a rep can be followed without
 * counting. Renders nothing when the tempo is missing or unreadable.
 */
export function TempoChip({ tempo: raw, pacer = false, size = "md", className }: { tempo: string | null | undefined; pacer?: boolean; size?: "sm" | "md"; className?: string }) {
  const tempo = parseTempo(raw);
  if (!tempo) return null;
  return <Meter tempo={tempo} pacer={pacer} size={size} className={className} />;
}

function Meter({ tempo, pacer, size, className }: { tempo: Tempo; pacer: boolean; size: "sm" | "md"; className?: string }) {
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<{ index: number; progress: number }>({ index: 0, progress: 0 });
  const started = useRef(0);

  // Tick at 10 Hz while running; cleared on stop and on unmount.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setPhase(tempoPhaseAt(tempo, performance.now() - started.current)), 100);
    return () => window.clearInterval(id);
  }, [running, tempo]);

  function toggle() {
    if (!running) {
      started.current = performance.now();
      setPhase({ index: tempoPhaseAt(tempo, 0).index, progress: 0 });
    }
    setRunning((r) => !r);
  }

  const label = describeTempo(tempo);
  const sm = size === "sm";

  return (
    <div role="group" aria-label={running ? `${label}. Pacer running, now ${tempo.phases[phase.index].label.toLowerCase()}` : label} className={cn("flex items-center justify-between gap-2.5", className)}>
      <p className="inline-flex items-stretch overflow-hidden rounded-soft border border-line bg-surface">
        <span className={cn("flex items-center border-r border-line text-ink-2", sm ? "px-2 text-[9px] font-extrabold tracking-[0.1em]" : "px-2.5 text-[10px] font-extrabold tracking-[0.1em]")}>TEMPO</span>
        {tempo.phases.map((p, i) => {
          const active = running && phase.index === i;
          const dim = p.seconds === 0 && !p.explosive;
          return (
            <span
              key={p.key}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex flex-col items-center justify-start text-center transition-colors duration-150",
                i > 0 && "border-l border-line",
                sm ? "min-w-[34px] px-1.5 pt-1" : "min-w-[44px] px-2 pt-1.5",
                active ? "bg-signal text-signal-ink" : dim ? "text-ink-3" : "text-ink",
              )}
            >
              <span className={cn("font-condensed font-black leading-none tnum", sm ? "text-[16px]" : "text-[20px]")}>{p.explosive ? "X" : p.seconds}</span>
              <span className={cn("mt-0.5 font-extrabold tracking-[0.08em]", sm ? "text-[8px]" : "text-[9px]")}>{p.label}</span>
              <span aria-hidden className={cn("mt-1 block w-full", sm ? "h-[2px]" : "h-[2px]")} style={{ background: active ? "rgb(10 10 10 / 0.25)" : "transparent" }}>
                <span className="block h-full bg-iron-950 transition-[width] duration-100 ease-linear" style={{ width: active ? `${Math.round(phase.progress * 100)}%` : 0 }} />
              </span>
            </span>
          );
        })}
      </p>
      {pacer ? (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={running}
          aria-label={running ? "Stop tempo pacer" : "Start tempo pacer"}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-soft border px-3 text-[10px] font-extrabold uppercase tracking-[0.08em] transition-colors",
            running ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink hover:border-line-strong",
          )}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-3" fill="currentColor">
            {running ? <path d="M6 6h12v12H6z" /> : <path d="M7 4l13 8-13 8z" />}
          </svg>
          {running ? "Stop" : "Pace"}
        </button>
      ) : null}
    </div>
  );
}
