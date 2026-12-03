"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, ListOrdered } from "lucide-react";
import { GlassDock } from "@/components/ui/dock";
import type { SetState, WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import { blocksOf, WorkoutStore, type Snapshot } from "./store";
import { RestTimer, type NextSet } from "./rest-timer";
import { WorkoutHeader } from "./workout-header";
import { ExerciseCard, WorkoutNotes } from "./exercise-card";
import { ExerciseList } from "./exercise-list";
import { PrCelebration, type Celebration } from "./pr-celebration";
import { InfoSheet } from "./sheets/info-sheet";
import { HistorySheet } from "./sheets/history-sheet";
import { AddExerciseSheet, SubstituteSheet } from "./sheets/substitute-sheet";
import { SetMenuSheet } from "./sheets/set-menu-sheet";
import { FinishSheet } from "./sheets/finish-sheet";
import { ExerciseMenuSheet } from "./sheets/exercise-menu-sheet";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatEstimate, formatWeightValue, fromKg, toKg, weightUnit } from "@/domain/units";
import { estimateOneRm } from "@/domain/one-rm";
import { celebratable, detectRecords, RECORD_LABELS } from "@/domain/records";
import { restWords } from "@/lib/format";

/*
 * Workout mode: the store, the lifecycle (sync, wake lock, unload guard), the derived progress
 * and the actions, then the screen: header, the current block's exercise cards, the dock with the
 * rest timer and pager, and the sheets. Each piece of UI lives in its own module beside this one.
 */

const SET_TYPE_WORD: Record<string, string> = { drop: "drop set", rest_pause: "rest-pause set", myo: "myo-rep set" };

/* ------------------------------------------------------------------ */
/* Store hook                                                          */
/* ------------------------------------------------------------------ */

function useWorkoutStore(initial: WorkoutState) {
  const [store] = useState(() => new WorkoutStore(initial));
  const serverSnap = useMemo<Snapshot>(
    () => ({ workout: initial, outbox: [], status: "saved", lastError: null, lastSavedAt: null, activeIndex: 0, rest: null }),
    [initial],
  );
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, () => serverSnap);
  useEffect(() => () => store.pause(), [store]);
  return { store, snap };
}

/* ------------------------------------------------------------------ */
/* Workout mode                                                        */
/* ------------------------------------------------------------------ */

export function WorkoutMode({ initial }: { initial: WorkoutState }) {
  const { store, snap } = useWorkoutStore(initial);
  const router = useRouter();
  const toast = useToast();
  const w = snap.workout;
  const units = w.settings.units;
  const blocks = useMemo(() => blocksOf(w.exercises), [w.exercises]);
  const active = Math.min(snap.activeIndex, Math.max(0, blocks.length - 1));
  const block = blocks[active] ?? [];
  const celebrated = useRef(new Set<string>());
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [sheet, setSheet] = useState<
    | null
    | { kind: "list" }
    | { kind: "finish" }
    | { kind: "info"; ex: WorkoutExerciseState }
    | { kind: "history"; ex: WorkoutExerciseState }
    | { kind: "substitute"; ex: WorkoutExerciseState }
    | { kind: "exercise-menu"; ex: WorkoutExerciseState }
    | { kind: "set-menu"; ex: WorkoutExerciseState; set: SetState }
    | { kind: "add-exercise" }
  >(null);

  const readOnly = w.status !== "in_progress";

  /* ----- lifecycle: sync triggers, wake lock, unload guard ----- */
  useEffect(() => {
    if (store.getSnapshot().outbox.length) void store.flush();
    const online = () => void store.flush();
    const hidden = () => {
      if (document.visibilityState === "hidden") void store.flush({ keepalive: true });
    };
    const pagehide = () => void store.flush({ keepalive: true });
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (store.getSnapshot().outbox.length) {
        e.preventDefault();
      }
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", pagehide);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [store]);

  useEffect(() => {
    // Keep the screen awake while training (where supported).
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen");
      } catch {
        /* not allowed (battery saver etc.) */
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, []);

  /* ----- derived progress ----- */
  const allSets = w.exercises.filter((e) => e.status !== "skipped").flatMap((e) => e.sets);
  const doneSets = allSets.filter((s) => s.isCompleted).length;
  const totalSets = allSets.length;

  /* ----- actions ----- */
  /** What the rest band says comes next: "set 3 of 4" (or "Leg Press, set 1 of 3") and its load. */
  const nextSetInfo = useCallback(
    (afterExId: string): NextSet | null => {
      const b = blocks.find((bl) => bl.some((e) => e.id === afterExId));
      if (!b) return null;
      const unit = weightUnit(units);
      for (const e of [...b, ...blocks.slice(blocks.indexOf(b) + 1).flat()]) {
        if (e.status === "skipped") continue;
        // Prefer the first open set after the last one logged: a lifter on working sets is not
        // sent back to a warm-up they skipped (E-10). Earlier open sets are the fallback.
        const lastDone = e.sets.map((x) => x.isCompleted).lastIndexOf(true);
        const after = e.sets.slice(lastDone + 1).find((x) => !x.isCompleted);
        const s = after ?? e.sets.find((x) => !x.isCompleted);
        if (!s) continue;
        // Same numbering as the rows: main sets only, warm-ups and child sets aside.
        const main = e.sets.filter((x) => x.setType !== "warmup" && !x.parentSetId);
        const n = main.findIndex((x) => x.id === s.id) + 1;
        const which = s.setType === "warmup" ? "warm-up set" : n > 0 ? `set ${n} of ${main.length}` : (SET_TYPE_WORD[s.setType] ?? "set");
        const label = e.id === afterExId ? which : `${e.exercise.name}, ${which}`;
        // A carry is metres, with the load if there is one: "100 kg for 15 m", never "100 kg × ? reps".
        const line = e.exercise.trackingType === "distance" && s.distanceM
          ? s.weightKg
            ? `${formatWeightValue(s.weightKg, units)} ${unit} for ${s.distanceM} m`
            : `${s.distanceM} m`
          : s.weightKg
          ? `${formatWeightValue(s.weightKg, units)} ${unit} × ${s.reps ?? "?"} reps`
          : s.reps
            ? `${s.reps} reps`
            : s.durationSec
              ? `${s.durationSec} sec`
              : s.distanceM
                ? `${s.distanceM} m`
                : null;
        return { label, line };
      }
      return null;
    },
    [blocks, units],
  );

  const toggleComplete = useCallback(
    (ex: WorkoutExerciseState, set: SetState) => {
      if (readOnly) return;
      if (set.isCompleted) {
        store.updateSet(ex.id, set.id, { isCompleted: false });
        return;
      }
      const tracking = ex.exercise.trackingType;
      if ((tracking === "weight_reps" || tracking === "bodyweight_reps" || tracking === "reps") && !set.reps) {
        toast.push({ tone: "bad", title: "Enter reps first", body: "Type how many reps you did, then tick the set." });
        return;
      }
      const updated = store.updateSet(ex.id, set.id, { isCompleted: true }, { immediate: true });
      navigator.vibrate?.(12);

      // Live PR check against bests from previous sessions plus this session's earlier sets.
      if (updated && set.setType !== "warmup" && (tracking === "weight_reps" || tracking === "bodyweight_reps")) {
        const sessionSets = store
          .getSnapshot()
          .workout.exercises.filter((e) => e.exercise.id === ex.exercise.id)
          .flatMap((e) => e.sets)
          .filter((s) => s.isCompleted);
        const before = sessionSets.filter((s) => s.id !== updated.id);
        const bests = { ...ex.bests };
        for (const r of detectRecords(before.map((s) => ({ ...s, completed: true })), {}, { formula: w.settings.oneRmFormula, trackingType: tracking })) {
          bests[r.kind] = Math.max(bests[r.kind] ?? 0, r.value);
        }
        const hits = celebratable(detectRecords([{ ...updated, completed: true }], bests, { formula: w.settings.oneRmFormula, trackingType: tracking }));
        const hit = hits[0];
        const key = `${ex.exercise.id}:${hit?.kind}`;
        if (hit && Object.keys(ex.bests).length && !celebrated.current.has(key)) {
          celebrated.current.add(key);
          const e1 = estimateOneRm(updated.weightKg, updated.reps, w.settings.oneRmFormula);
          setCelebration({
            exercise: ex.exercise.name,
            label: RECORD_LABELS[hit.kind],
            line: updated.weightKg ? `${formatWeightValue(updated.weightKg, units)} × ${updated.reps}` : `${updated.reps} reps`,
            e1rm: e1 ? formatEstimate(e1, units) : null,
          });
          window.setTimeout(() => setCelebration(null), 4200);
        }
      }

      // Rest: within a superset round, go straight to the next exercise; rest after the round.
      const b = blocks.find((bl) => bl.some((e) => e.id === ex.id)) ?? [ex];
      const live = b.filter((e) => e.status !== "skipped");
      const idx = live.findIndex((e) => e.id === ex.id);
      const isLastInRound = idx === live.length - 1;
      if (live.length > 1 && !isLastInRound) {
        const nextEx = live[idx + 1];
        window.setTimeout(() => {
          const el = document.querySelector<HTMLElement>(`[data-exercise-id="${nextEx.id}"]`);
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
        return;
      }
      if (w.settings.restTimerAutoStart) {
        const restSec = set.setType === "warmup" ? 60 : ex.restSec ?? w.settings.restTimerDefaultSec;
        store.startRest(restSec, ex.id, set.id);
      }
    },
    [blocks, readOnly, store, toast, units, w.settings],
  );

  async function finish() {
    const flushed = await store.flushAll();
    if (!flushed) {
      toast.push({ tone: "bad", title: "Unable to save your last sets", body: "Your workout is safe on this device. Reconnect and try again.", action: { label: "Retry", onClick: finish } });
      return false;
    }
    const res = await apiFetch(`/api/workouts/${w.id}/finish`, { method: "POST" });
    if (!res.ok) {
      toast.push({ tone: "bad", title: "Could not finish the workout", body: res.error, action: { label: "Retry", onClick: finish } });
      return false;
    }
    store.endRest();
    store.clearLocal();
    router.replace(`/workout/${w.id}/summary`);
    return true;
  }

  async function discard() {
    const res = await apiFetch(`/api/workouts/${w.id}/discard`, { method: "POST" });
    if (!res.ok) {
      toast.push({ tone: "bad", title: "Could not discard", body: res.error });
      return;
    }
    store.clearLocal();
    router.replace("/");
  }

  const go = (i: number) => {
    store.setActiveIndex(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /** One edit adjusts the rest of the exercise: later unlogged sets that shared the old load (or rep target) follow the change. */
  const changeSet = (ex: WorkoutExerciseState, set: SetState, patch: Partial<SetState>) => {
    store.updateSet(ex.id, set.id, patch);
    if (set.setType === "warmup" || set.parentSetId) return;
    // First load entered for this exercise: fill empty warm-ups at ~50% / ~70%.
    if ("weightKg" in patch && patch.weightKg) {
      const warmups = ex.sets.filter((x) => x.setType === "warmup" && !x.isCompleted && x.weightKg == null);
      const step = units === "imperial" ? 5 : 2.5;
      warmups.forEach((x, i) => {
        const pct = warmups.length === 1 ? 0.6 : i === 0 ? 0.5 : 0.7;
        const display = Math.max(step, Math.round((fromKg(patch.weightKg!, units) * pct) / step) * step);
        store.updateSet(ex.id, x.id, { weightKg: toKg(display, units) });
      });
    }
    // Percentage waves (AMRAP technique) prescribe a different load per set: never flatten them.
    if (ex.technique === "amrap") return;
    const later = ex.sets.filter((x) => x.position > set.position && !x.isCompleted && !x.parentSetId && x.setType === set.setType);
    for (const x of later) {
      const follow: Partial<SetState> = {};
      if ("weightKg" in patch && x.weightKg === set.weightKg) follow.weightKg = patch.weightKg;
      if ("reps" in patch && x.reps === set.reps) follow.reps = patch.reps;
      if (Object.keys(follow).length) store.updateSet(ex.id, x.id, follow);
    }
  };

  const blockDone = block.every((e) => e.status === "skipped" || e.sets.every((s) => s.isCompleted));
  // Superset: the exercise to do now is the one furthest behind in the round (fewest logged sets,
  // earliest wins ties) — after A1's set is ticked the round moves on to A2.
  const liveBlock = block.filter((e) => e.status !== "skipped");
  const loggedCount = (e: WorkoutExerciseState) => e.sets.filter((s) => s.isCompleted).length;
  let currentEx: WorkoutExerciseState | undefined;
  for (const e of liveBlock) {
    if (!e.sets.some((s) => !s.isCompleted)) continue;
    if (!currentEx || loggedCount(e) < loggedCount(currentEx)) currentEx = e;
  }
  const currentInBlock = (currentEx ?? liveBlock[0])?.id;
  const roundRestSec = (liveBlock[liveBlock.length - 1] ?? block[block.length - 1])?.restSec ?? w.settings.restTimerDefaultSec;
  const groupLabel = block[0]?.groupType === "giant_set" ? "Giant set" : block[0]?.groupType === "circuit" ? "Circuit" : "Superset";

  return (
    <div className={cn("min-h-dvh bg-app text-ink", snap.rest ? "pb-[calc(16rem+env(safe-area-inset-bottom))]" : "pb-[calc(6rem+env(safe-area-inset-bottom))]")}>
      <WorkoutHeader
        snap={snap}
        doneSets={doneSets}
        totalSets={totalSets}
        exerciseIndex={active}
        exerciseCount={blocks.length}
        onFinish={() => setSheet({ kind: "finish" })}
        onRetrySync={() => void store.flush()}
        readOnly={readOnly}
      />

      <div className="mx-auto max-w-3xl px-5 pt-6">
        {snap.status === "offline" ? (
          <div role="note" className="mb-6 rounded-soft border border-line bg-surface px-4.5 py-4">
            <p className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink">No signal. Keep lifting.</p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">Every set is saved on this device and syncs on its own when you are back online. Closing the app will not lose anything.</p>
          </div>
        ) : null}

        {celebration ? <PrCelebration c={celebration} onClose={() => setCelebration(null)} /> : null}

        {block.length > 1 ? (
          <div className="mb-5">
            <p className="text-label text-signal-strong">
              {groupLabel} {block[0].groupKey}
            </p>
            {/* Plain words, no arrows (design review D-7). */}
            <p className="mt-2 text-[13px] leading-[1.5] text-ink-2">
              Go straight from {block.map((e) => e.exercise.name).join(" to ")}, then rest {restWords(roundRestSec)}.
            </p>
          </div>
        ) : null}

        <div className={cn(block.length > 1 ? "space-y-5" : "space-y-8")}>
          {block.map((ex, i) => (
            <ExerciseCard
              key={ex.id}
              ex={ex}
              label={block.length > 1 ? `${ex.groupKey}${i + 1}` : null}
              current={block.length > 1 && ex.id === currentInBlock}
              w={w}
              readOnly={readOnly}
              onToggle={toggleComplete}
              onChange={(set, patch) => changeSet(ex, set, patch)}
              onSetMenu={(set) => setSheet({ kind: "set-menu", ex, set })}
              onInfo={() => setSheet({ kind: "info", ex })}
              onSubstitute={() => setSheet({ kind: "substitute", ex })}
              onMenu={() => setSheet({ kind: "exercise-menu", ex })}
              onAddSet={() => store.addSet(ex.id)}
              onAddChild={(parent, kind) => store.addChildSet(ex.id, parent.id, kind)}
              onNotes={(notes) => store.updateExercise(ex.id, { notes })}
            />
          ))}
        </div>

        {blockDone && active < blocks.length - 1 && !readOnly ? (
          <button
            type="button"
            onClick={() => go(active + 1)}
            className="mt-7 flex w-full items-center justify-between gap-4 rounded-soft border border-line bg-surface px-5 py-4 text-left transition-colors hover:border-line-strong"
          >
            <span className="min-w-0">
              <span className="text-label block text-signal-strong">Up next</span>
              <span className="text-display mt-2 block text-[28px] [overflow-wrap:anywhere]">{blocks[active + 1].map((e) => e.exercise.name).join(" + ")}</span>
            </span>
            <ChevronRight className="size-6 shrink-0 text-signal-strong" />
          </button>
        ) : null}
        {blockDone && active === blocks.length - 1 && !readOnly ? (
          <Button variant="primary" size="xl" className="mt-7 w-full" onClick={() => setSheet({ kind: "finish" })}>
            Finish workout
          </Button>
        ) : null}

        <WorkoutNotes notes={w.notes} onSave={(n) => store.updateWorkoutNotes(n)} readOnly={readOnly} />
      </div>

      {/* The glass dock: the rest band while resting, and the pager, on every screen size. */}
      <GlassDock className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-3xl">
          {snap.rest ? (
            <RestTimer
              rest={snap.rest}
              sound={w.settings.restTimerSound}
              next={nextSetInfo(snap.rest.afterExerciseId)}
              onAdjust={(d) => store.adjustRest(d)}
              onTogglePause={() => store.toggleRestPause()}
              onSkip={() => store.endRest()}
            />
          ) : null}
          <div className="grid h-[72px] grid-cols-[1fr_auto_1fr] [@media(max-height:560px)]:h-14 [@media(max-height:320px)]:h-11">
            <button
              type="button"
              onClick={() => go(active - 1)}
              disabled={active === 0}
              className="flex items-center justify-center gap-1.5 border-r border-glass-line text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:text-ink disabled:pointer-events-none disabled:text-ink-3 disabled:opacity-60"
            >
              <ChevronLeft className="size-4" strokeWidth={2.2} /> Prev
            </button>
            <button
              type="button"
              onClick={() => setSheet({ kind: "list" })}
              aria-haspopup="dialog"
              className="flex min-w-24 items-center justify-center gap-2 border-r border-glass-line px-4 font-semicondensed text-[18px] font-black tnum text-ink transition-colors hover:bg-surface"
            >
              <ListOrdered className="size-4 text-ink-2" aria-hidden />
              {active + 1} of {blocks.length}
            </button>
            <button
              type="button"
              onClick={() => go(active + 1)}
              disabled={active >= blocks.length - 1}
              className="flex items-center justify-center gap-1.5 text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink transition-colors hover:bg-surface disabled:pointer-events-none disabled:text-ink-3 disabled:opacity-60"
            >
              Next <ChevronRight className="size-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </GlassDock>

      {/* ---------------- Sheets ---------------- */}
      {/* This sheet stays mounted, so closing it programmatically (to open "Add exercise") also fires
          its close event: only clear the state if the list is still what is open (E-16). */}
      <Sheet open={sheet?.kind === "list"} onClose={() => setSheet((s) => (s?.kind === "list" ? null : s))} title="Exercises">
        <ExerciseList
          blocks={blocks}
          active={active}
          onPick={(i) => {
            setSheet(null);
            go(i);
          }}
          onAdd={() => setSheet({ kind: "add-exercise" })}
          readOnly={readOnly}
        />
      </Sheet>

      {sheet?.kind === "finish" ? (
        <FinishSheet snap={snap} doneSets={doneSets} totalSets={totalSets} onClose={() => setSheet(null)} onFinish={finish} onDiscard={discard} />
      ) : null}

      {sheet?.kind === "info" ? <InfoSheet ex={sheet.ex} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "history" ? <HistorySheet ex={sheet.ex} units={units} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "substitute" ? (
        <SubstituteSheet
          ex={sheet.ex}
          workoutId={w.id}
          onClose={() => setSheet(null)}
          onDone={(updated, added) => {
            store.upsertExerciseFromServer(updated);
            setSheet(null);
            toast.push({ tone: "ok", title: added ? `Added ${updated.exercise.name}` : `Swapped to ${updated.exercise.name}`, body: added ? undefined : "Your program is unchanged. This swap applies to today only." });
          }}
        />
      ) : null}
      {sheet?.kind === "add-exercise" ? (
        <AddExerciseSheet
          workoutId={w.id}
          onClose={() => setSheet(null)}
          onAdded={(ex) => {
            store.upsertExerciseFromServer(ex);
            setSheet(null);
            const nb = blocksOf([...w.exercises, ex]);
            go(nb.length - 1);
          }}
        />
      ) : null}
      {sheet?.kind === "exercise-menu" ? (
        <ExerciseMenuSheet
          ex={sheet.ex}
          readOnly={readOnly}
          onClose={() => setSheet(null)}
          onHistory={() => setSheet({ kind: "history", ex: sheet.ex })}
          onAddSet={() => {
            store.addSet(sheet.ex.id);
            setSheet(null);
          }}
          onSubstitute={() => setSheet({ kind: "substitute", ex: sheet.ex })}
          onUnskip={() => {
            store.updateExercise(sheet.ex.id, { status: "pending" });
            setSheet(null);
          }}
          onSkip={() => {
            store.updateExercise(sheet.ex.id, { status: "skipped" });
            setSheet(null);
            toast.push({ title: `Skipped ${sheet.ex.exercise.name}` });
          }}
          onRemoveAll={() => {
            const ex = sheet.ex;
            setSheet(null);
            for (const s of ex.sets) store.removeSet(ex.id, s.id);
            store.updateExercise(ex.id, { status: "skipped" });
            toast.push({ title: `Removed all sets for ${ex.exercise.name}` });
          }}
        />
      ) : null}
      {sheet?.kind === "set-menu" ? (
        <SetMenuSheet
          ex={sheet.ex}
          set={sheet.set}
          onClose={() => setSheet(null)}
          onType={(t) => store.updateSet(sheet.ex.id, sheet.set.id, { setType: t as SetState["setType"] })}
          onNote={(n) => store.updateSet(sheet.ex.id, sheet.set.id, { note: n || null })}
          onChild={(k) => { store.addChildSet(sheet.ex.id, sheet.set.id, k); setSheet(null); }}
          onDelete={() => { store.removeSet(sheet.ex.id, sheet.set.id); setSheet(null); }}
        />
      ) : null}
    </div>
  );
}
