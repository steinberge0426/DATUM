"use client";

import type { WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import type { ExerciseSession } from "@/server/services/exercise-history";
import { Sheet } from "@/components/ui/sheet";
import { formatEstimate } from "@/domain/units";
import { setLabel } from "@/features/history/set-format";
import { LoadState, useFetched } from "../shared";

/** Past sessions of this exercise, newest first. */
export function HistorySheet({ ex, units, onClose }: { ex: WorkoutExerciseState; units: WorkoutState["settings"]["units"]; onClose: () => void }) {
  const q = useFetched<{ sessions: ExerciseSession[] }>(`/api/exercises/${ex.exercise.id}/history`);
  return (
    <Sheet open onClose={onClose} title={`${ex.exercise.name} history`} description={ex.bests.est_1rm ? `Best estimated 1-rep max ${formatEstimate(ex.bests.est_1rm, units)}` : undefined}>
      {q.data ? (
        q.data.sessions.length ? (
          <ul className="border-t border-line">
            {q.data.sessions.map((s) => (
              <li key={s.workoutId} className="border-b border-line py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-extrabold uppercase tracking-[0.06em]">{new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(s.date)}</span>
                  <span className="text-[12px] text-ink-2">{s.bestE1rmKg ? `Estimated max ${formatEstimate(s.bestE1rmKg, units)}` : s.workoutName}</span>
                </div>
                <p className="mt-1.5 font-condensed text-[20px] font-bold text-ink tnum">
                  {s.sets
                    .filter((x) => x.setType !== "warmup")
                    // One formatter for every kind of set: "60 × 8", "45 s", "100 kg for 20 m" (E-15, S-37).
                    .map((x) => setLabel(x, ex.exercise.trackingType, units))
                    .join("  ·  ")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-sm text-ink-2">No history yet. After today, your sets for this exercise appear here.</p>
        )
      ) : (
        <LoadState {...q} />
      )}
    </Sheet>
  );
}
