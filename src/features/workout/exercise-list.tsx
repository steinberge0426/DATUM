"use client";

import { Check, Plus } from "lucide-react";
import type { WorkoutExerciseState } from "@/lib/workout-types";
import { pad2 } from "./shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/* The "Exercises" sheet: every block of the workout with its logged-set count; tap to jump. */

export function ExerciseList({ blocks, active, onPick, onAdd, readOnly }: { blocks: WorkoutExerciseState[][]; active: number; onPick: (i: number) => void; onAdd: () => void; readOnly: boolean }) {
  return (
    <div>
      <ol className="border-t border-line">
        {blocks.map((b, i) => {
          const sets = b.flatMap((e) => (e.status === "skipped" ? [] : e.sets));
          const done = sets.filter((s) => s.isCompleted).length;
          const complete = sets.length > 0 && done === sets.length;
          const skipped = b.every((e) => e.status === "skipped");
          return (
            <li key={b[0].id}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-current={i === active ? "step" : undefined}
                className={cn(
                  "grid w-full grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-2 border-b border-line py-2.5 pr-2 text-left transition-colors",
                  i === active ? "bg-surface-2 bar-left" : "hover:bg-surface-2",
                )}
              >
                <span
                  className={cn(
                    "flex h-11 items-center pl-3 font-semicondensed text-[20px] font-black leading-none tnum",
                    complete ? "text-signal" : skipped ? "text-ink-3 line-through" : i === active ? "text-ink" : "text-ink-2",
                  )}
                  aria-hidden
                >
                  {complete ? <Check className="size-5" strokeWidth={3} /> : b.length > 1 ? b[0].groupKey : pad2(i + 1)}
                </span>
                <span className="min-w-0">
                  {b.map((e) => (
                    <span key={e.id} className="block truncate text-[15px] font-extrabold uppercase text-ink">
                      {e.exercise.name}
                    </span>
                  ))}
                </span>
                <span className="text-label text-ink-3 tnum">{skipped ? "Skipped" : `${done}/${sets.length} sets`}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {!readOnly ? (
        <Button variant="secondary" size="lg" icon={<Plus className="size-4" />} onClick={onAdd} className="mt-4 w-full">
          Add exercise
        </Button>
      ) : null}
    </div>
  );
}
