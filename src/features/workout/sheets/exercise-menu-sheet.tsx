"use client";

import { Plus, Repeat } from "lucide-react";
import type { WorkoutExerciseState } from "@/lib/workout-types";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

/** The "⋯" menu of an exercise: add a set, substitute, skip / unskip, remove all sets. */
export function ExerciseMenuSheet({
  ex,
  onClose,
  onAddSet,
  onSubstitute,
  onSkip,
  onUnskip,
  onRemoveAll,
}: {
  ex: WorkoutExerciseState;
  onClose: () => void;
  onAddSet: () => void;
  onSubstitute: () => void;
  onSkip: () => void;
  onUnskip: () => void;
  onRemoveAll: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={ex.exercise.name}>
      <div className="grid gap-2">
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
      </div>
    </Sheet>
  );
}
