"use client";

import { History as HistoryIcon, Plus, Repeat } from "lucide-react";
import type { WorkoutExerciseState } from "@/lib/workout-types";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

/** The "⋯" menu of an exercise: history, add a set, substitute, skip / unskip, remove all sets. */
export function ExerciseMenuSheet({
  ex,
  readOnly,
  onClose,
  onHistory,
  onAddSet,
  onSubstitute,
  onSkip,
  onUnskip,
  onRemoveAll,
}: {
  ex: WorkoutExerciseState;
  readOnly: boolean;
  onClose: () => void;
  onHistory: () => void;
  onAddSet: () => void;
  onSubstitute: () => void;
  onSkip: () => void;
  onUnskip: () => void;
  onRemoveAll: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={ex.exercise.name}>
      <div className="grid gap-2">
        <Button size="lg" className="justify-start" icon={<HistoryIcon className="size-5" />} onClick={onHistory} aria-label={`${ex.exercise.name} history`}>
          History
        </Button>
        {!readOnly ? (
          <>
            <Button size="lg" className="justify-start" icon={<Plus className="size-5" />} onClick={onAddSet}>
              Add a set
            </Button>
            <Button size="lg" className="justify-start" icon={<Repeat className="size-5" />} onClick={onSubstitute}>
              Substitute exercise
            </Button>
            {ex.status === "skipped" ? (
              <Button size="lg" className="justify-start" onClick={onUnskip}>
                Unskip exercise
              </Button>
            ) : (
              <Button size="lg" className="justify-start" onClick={onSkip}>
                Skip exercise
              </Button>
            )}
            <Button size="lg" variant="danger" className="justify-start" onClick={onRemoveAll}>
              Remove all sets
            </Button>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
