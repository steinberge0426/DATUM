"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ExercisePanel = { key: string; label: string; content: ReactNode };

/**
 * HOW TO / HISTORY / RECORDS: on a phone one panel shows at a time behind three pressed buttons
 * (the board); at `lg` the switcher goes and every panel is on screen, the how-to on the left and
 * the record-keeping on the right. Panels are server-rendered and passed in whole.
 */
export function ExerciseSections({ panels, className }: { panels: ExercisePanel[]; className?: string }) {
  const [active, setActive] = useState(panels[0]?.key);
  return (
    <div className={className}>
      <div role="group" aria-label="Exercise sections" className="grid grid-cols-3 overflow-hidden rounded-soft border border-line lg:hidden">
        {panels.map((p, i) => {
          const on = p.key === active;
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={on}
              aria-controls={`exercise-${p.key}`}
              onClick={() => setActive(p.key)}
              className={cn("h-11 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors", i > 0 && "border-l border-line", on ? "bg-chalk text-iron-950" : "bg-transparent text-ink-2 hover:text-ink")}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-x-10">
        {panels.map((p, i) => (
          <div key={p.key} id={`exercise-${p.key}`} className={cn("mt-[26px] scroll-mt-20 lg:block", p.key === active ? "block" : "hidden", i === 0 ? "lg:col-start-1 lg:row-span-3 lg:row-start-1" : "lg:col-start-2")}>
            {p.content}
          </div>
        ))}
      </div>
    </div>
  );
}
