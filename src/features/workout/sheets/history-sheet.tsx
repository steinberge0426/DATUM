"use client";

import type { WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import type { ExerciseSession } from "@/server/services/exercise-history";
import { Sheet } from "@/components/ui/sheet";
import { formatWeight } from "@/domain/units";
import { setLine } from "@/lib/format";
import { LoadState, useFetched } from "../shared";

/** Past sessions of this exercise, newest first. */
export function HistorySheet({ ex, units, onClose }: { ex: WorkoutExerciseState; units: WorkoutState["settings"]["units"]; onClose: () => void }) {
  const q = useFetched<{ sessions: ExerciseSession[] }>(`/api/exercises/${ex.exercise.id}/history`);
  return (
    <Sheet open onClose={onClose} title={`${ex.exercise.name} history`} description={ex.bests.est_1rm ? `Best estimated 1RM ${formatWeight(ex.bests.est_1rm, units)}` : undefined}>
      {q.data ? (
        q.data.sessions.length ? (
          <ul className="border-t border-line">
            {q.data.sessions.map((s) => (
              <li key={s.workoutId} className="border-b border-line py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-extrabold uppercase tracking-[0.06em]">{new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(s.date)}</span>
                  <span className="text-[12px] text-ink-2">{s.bestE1rmKg ? `e1RM ${formatWeight(s.bestE1rmKg, units)}` : s.workoutName}</span>
                </div>
                <p className="mt-1.5 font-condensed text-[20px] font-bold text-ink tnum">
                  {s.sets
                    .filter((x) => x.setType !== "warmup")
                    .map((x) => measuredLine(x) ?? setLine(x.weightKg, x.reps, units))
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

/** A carry, hold or interval reads in its own measure (E-15): metres, seconds or calories, not "—". */
function measuredLine(x: ExerciseSession["sets"][number]): string | null {
  if (x.reps) return null;
  if (x.distanceM) return `${x.distanceM} m`;
  if (x.calories) return `${x.calories} cal`;
  if (x.durationSec) return `${x.durationSec}s`;
  return null;
}
