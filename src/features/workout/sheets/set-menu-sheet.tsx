"use client";

import { useState } from "react";
import type { SetState, WorkoutExerciseState } from "@/lib/workout-types";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { SET_TYPE_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";

/** Options for one set: its type, splitting it into drops / rest-pause / myo-reps, a note, delete. */
export function SetMenuSheet({
  ex,
  set,
  onClose,
  onType,
  onNote,
  onChild,
  onDelete,
}: {
  ex: WorkoutExerciseState;
  set: SetState;
  onClose: () => void;
  onType: (t: string) => void;
  onNote: (n: string) => void;
  onChild: (k: "drop" | "rest_pause" | "myo") => void;
  onDelete: () => void;
}) {
  const [note, setNote] = useState(set.note ?? "");
  const types = ["warmup", "working", "top", "backoff", "amrap", "failure"];
  return (
    <Sheet open onClose={() => { if (note !== (set.note ?? "")) onNote(note); onClose(); }} title="Set options" description={ex.exercise.name}>
      {!set.parentSetId ? (
        <>
          <p className="text-label mb-2.5 text-ink-2">Set type</p>
          <div className="mb-6 flex flex-wrap gap-2">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={set.setType === t}
                onClick={() => onType(t)}
                className={cn(
                  "h-11 rounded-soft border px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors",
                  set.setType === t ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                {SET_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <p className="text-label mb-2.5 text-ink-2">Split this set</p>
          <div className="mb-6 grid grid-cols-3 gap-2">
            <Button onClick={() => onChild("drop")}>Drop set</Button>
            <Button onClick={() => onChild("rest_pause")}>Rest-pause</Button>
            <Button onClick={() => onChild("myo")}>Myo-reps</Button>
          </div>
        </>
      ) : null}
      <p className="text-label mb-2.5 text-ink-2">Note</p>
      <Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. belt on, felt fast" aria-label="Set note" />
      <div className="mt-5 flex justify-between gap-2">
        <Button variant="danger" onClick={onDelete}>
          Delete set
        </Button>
        <Button variant="primary" onClick={() => { if (note !== (set.note ?? "")) onNote(note); onClose(); }}>
          Done
        </Button>
      </div>
    </Sheet>
  );
}
