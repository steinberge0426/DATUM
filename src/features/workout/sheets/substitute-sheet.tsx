"use client";

import { useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import type { WorkoutExerciseState } from "@/lib/workout-types";
import { Sheet } from "@/components/ui/sheet";
import { Chip } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { apiFetch } from "@/lib/api-client";
import { LoadState, useFetched } from "../shared";

export type SearchItem = { id: string; name: string; equipment: string; primaryMuscles: string[]; note?: string | null; curated?: boolean };

/** Swap an exercise for today (or add the substitute as a new exercise once sets are logged). */
export function SubstituteSheet({ ex, workoutId, onClose, onDone }: { ex: WorkoutExerciseState; workoutId: string; onClose: () => void; onDone: (ex: WorkoutExerciseState, added: boolean) => void }) {
  const subs = useFetched<{ items: SearchItem[] }>(`/api/exercises/${ex.exercise.id}/substitutes`);
  const [q, setQ] = useState("");
  const search = useFetched<{ items: SearchItem[] }>(q.trim().length >= 2 ? `/api/exercises/search?q=${encodeURIComponent(q.trim())}` : null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasLogged = ex.sets.some((s) => s.isCompleted);

  async function pick(item: SearchItem) {
    setPending(item.id);
    setError(null);
    const res = hasLogged
      ? await apiFetch<WorkoutExerciseState>(`/api/workouts/${workoutId}/exercises`, { method: "POST", body: { workoutExerciseId: crypto.randomUUID(), exerciseId: item.id, sets: Math.max(1, ex.sets.filter((s) => !s.isCompleted).length || 3) } })
      : await apiFetch<WorkoutExerciseState>(`/api/workouts/${workoutId}/exercises/${ex.id}/substitute`, { method: "POST", body: { exerciseId: item.id } });
    setPending(null);
    if (!res.ok) {
      setError(res.offline ? "Swapping needs a connection. Your logged sets are safe; try again when you are back online." : res.error);
      return;
    }
    onDone(res.data, hasLogged);
  }

  const searching = q.trim().length >= 2;
  const list = searching ? search.data?.items.filter((i) => i.id !== ex.exercise.id) : subs.data?.items;
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Substitute ${ex.exercise.name}`}
      description={hasLogged ? "Sets are already logged, so the substitute is added as a new exercise." : "Keeps the session's intent. Your program is not changed."}
    >
      <div className="mb-4">
        <label htmlFor="substitute-search" className="text-label mb-1.5 block text-ink-2">
          Search all exercises
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input id="substitute-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. press" aria-label="Search all exercises" className="h-13 pl-10" />
        </div>
      </div>
      {error ? <p role="alert" className="mb-3 text-sm text-bad">{error}</p> : null}
      {list ? (
        list.length ? (
          <ul className="border-t border-line">
            {list.map((i) => (
              <li key={i.id} className="border-b border-line">
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() => pick(i)}
                  className="grid min-h-[72px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-left transition-colors hover:bg-surface-2 disabled:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[16px] font-extrabold">{i.name}</span>
                    <span className="mt-1 block truncate text-[12px] text-ink-2">{i.note ?? i.primaryMuscles.join(", ")}</span>
                  </span>
                  {pending === i.id ? <Loader2 className="size-4 animate-spin" /> : i.curated ? <Chip tone="signal">Coach pick</Chip> : !searching ? <Chip>Similar</Chip> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-sm text-ink-2">No matches. Try a different name or create a custom exercise from the library.</p>
        )
      ) : (
        <LoadState loading={searching ? search.loading : subs.loading} error={searching ? search.error : subs.error} retry={searching ? search.retry : subs.retry} />
      )}
    </Sheet>
  );
}

/** Add any exercise from the library to this workout. */
export function AddExerciseSheet({ workoutId, onClose, onAdded }: { workoutId: string; onClose: () => void; onAdded: (ex: WorkoutExerciseState) => void }) {
  const [q, setQ] = useState("");
  const search = useFetched<{ items: SearchItem[] }>(`/api/exercises/search?q=${encodeURIComponent(q.trim())}`);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function add(item: SearchItem) {
    setPending(item.id);
    setError(null);
    const res = await apiFetch<WorkoutExerciseState>(`/api/workouts/${workoutId}/exercises`, { method: "POST", body: { workoutExerciseId: crypto.randomUUID(), exerciseId: item.id, sets: 3 } });
    setPending(null);
    if (!res.ok) return setError(res.offline ? "Adding an exercise needs a connection." : res.error);
    onAdded(res.data);
  }
  return (
    <Sheet open onClose={onClose} title="Add exercise">
      <div className="mb-4">
        <label htmlFor="add-exercise-search" className="text-label mb-1.5 block text-ink-2">
          Search exercises
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input id="add-exercise-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. bench" aria-label="Search exercises" className="h-13 pl-10" />
        </div>
      </div>
      {error ? <p role="alert" className="mb-3 text-sm text-bad">{error}</p> : null}
      {search.data ? (
        <ul className="border-t border-line">
          {search.data.items.map((i) => (
            <li key={i.id} className="border-b border-line">
              <button type="button" disabled={!!pending} onClick={() => add(i)} className="grid min-h-[72px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-left transition-colors hover:bg-surface-2 disabled:opacity-60">
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-extrabold">{i.name}</span>
                  <span className="mt-1 block truncate text-[12px] text-ink-2">{i.primaryMuscles.join(", ")}</span>
                </span>
                {pending === i.id ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-5 text-ink-3" />}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <LoadState {...search} />
      )}
    </Sheet>
  );
}
