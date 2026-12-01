"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  History as HistoryIcon,
  ListOrdered,
  Loader2,
  MoreHorizontal,
  Plus,
  Repeat,
  Search,
  Check,
  AlertTriangle,
} from "lucide-react";
import type { SetState, WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import { blocksOf, WorkoutStore, type Snapshot } from "./store";
import { SetRow } from "./set-row";
import { RestTimer } from "./rest-timer";
import { TempoChip } from "@/features/workout/tempo-chip";
import { Sheet } from "@/components/ui/sheet";
import { Button, IconButton } from "@/components/ui/button";
import { Chip, ProgressBar } from "@/components/ui/primitives";
import { Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatDuration, formatWeight, formatWeightValue, fromKg, toKg } from "@/domain/units";
import { estimateOneRm } from "@/domain/one-rm";
import { celebratable, detectRecords, RECORD_LABELS } from "@/domain/records";
import { EQUIPMENT_LABEL, prescriptionLabel, restLabel, SET_TYPE_LABEL, setLine, TECHNIQUE_LABEL } from "@/lib/format";
import { ExerciseDetail, type ExerciseDetailData } from "@/features/exercises/exercise-detail";
import type { ExerciseSession } from "@/server/services/exercise-history";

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

/** Current time, null until mounted so server and client render the same first frame. */
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

type Celebration = { exercise: string; label: string; line: string; e1rm: string | null };

/** "01", "06" — the boards count exercises and sets with two digits. */
const pad2 = (n: number) => String(n).padStart(2, "0");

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
  const nextSetLabel = useCallback(
    (afterExId: string): string | null => {
      const b = blocks.find((bl) => bl.some((e) => e.id === afterExId));
      if (!b) return null;
      const label = (e: WorkoutExerciseState, s: SetState) => `${e.exercise.name}${s.weightKg ? `, ${setLine(s.weightKg, s.reps, units)}` : s.reps ? `, ${s.reps} reps` : ""}`;
      for (const e of [...b, ...blocks.slice(blocks.indexOf(b) + 1).flat()]) {
        if (e.status === "skipped") continue;
        // Prefer the first open set after the last one logged: a lifter on working sets is not
        // sent back to a warm-up they skipped (E-10). Earlier open sets are the fallback.
        const lastDone = e.sets.map((x) => x.isCompleted).lastIndexOf(true);
        const after = e.sets.slice(lastDone + 1).find((x) => !x.isCompleted);
        const s = after ?? e.sets.find((x) => !x.isCompleted);
        if (s) return label(e, s);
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
            e1rm: e1 ? formatWeight(e1, units) : null,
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
    <div className={cn("min-h-dvh bg-app text-ink", snap.rest ? "pb-[calc(18rem+env(safe-area-inset-bottom))]" : "pb-[calc(6rem+env(safe-area-inset-bottom))]")}>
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
          <div role="note" className="mb-6 rounded-xs border border-line bg-surface px-4.5 py-4 shadow-[var(--shadow-raise)]">
            <p className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink">No signal. Keep lifting.</p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">Every set is saved on this device and syncs on its own when you are back online. Closing the app will not lose anything.</p>
          </div>
        ) : null}

        {celebration ? <PrCelebration c={celebration} onClose={() => setCelebration(null)} /> : null}

        {block.length > 1 ? (
          <div className="mb-6">
            <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-signal">
              {groupLabel} {block[0].groupKey}
            </p>
            <ol className="mt-3.5 flex flex-wrap items-center gap-2.5 font-semicondensed text-[24px] font-black leading-none">
              {block.map((e, i) => (
                <Fragment key={e.id}>
                  <li className={cn("rounded-xs px-3 py-1.5", e.id === currentInBlock ? "bg-chalk text-iron-950" : "border border-chalk text-ink")}>
                    {block[0].groupKey}
                    {i + 1}
                  </li>
                  <li aria-hidden className="text-[16px] text-ink-3">
                    →
                  </li>
                </Fragment>
              ))}
              <li className="rounded-xs border border-line px-3 py-1.5 uppercase text-ink-2">Rest {restLabel(roundRestSec)}</li>
            </ol>
            <p className="mt-3.5 text-[13px] text-ink-2">Go straight from {block.map((_, i) => `${block[0].groupKey}${i + 1}`).join(" to ")}; rest after the round.</p>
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
              onChange={(set, patch) => {
                store.updateSet(ex.id, set.id, patch);
                // One edit adjusts the rest of the exercise: later unlogged sets that
                // shared the old load (or rep target) follow the change.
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
              }}
              onSetMenu={(set) => setSheet({ kind: "set-menu", ex, set })}
              onInfo={() => setSheet({ kind: "info", ex })}
              onHistory={() => setSheet({ kind: "history", ex })}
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
            className="mt-7 flex w-full items-center justify-between gap-4 rounded-xs border border-line bg-surface px-5 py-4 text-left shadow-[var(--shadow-raise)] transition-colors hover:border-line-strong"
          >
            <span className="min-w-0">
              <span className="text-label block text-signal">Up next</span>
              <span className="text-display mt-2 block text-[28px] [overflow-wrap:anywhere]">{blocks[active + 1].map((e) => e.exercise.name).join(" + ")}</span>
            </span>
            <ChevronRight className="size-6 shrink-0 text-signal" />
          </button>
        ) : null}
        {blockDone && active === blocks.length - 1 && !readOnly ? (
          <Button variant="primary" size="xl" className="mt-7 w-full" onClick={() => setSheet({ kind: "finish" })}>
            Finish workout
          </Button>
        ) : null}

        <WorkoutNotes notes={w.notes} onSave={(n) => store.updateWorkoutNotes(n)} readOnly={readOnly} />
      </div>

      {/* Bottom dock: rest timer + exercise pager, on every screen size */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-app shadow-dock">
        <div className="mx-auto max-w-3xl">
          {snap.rest ? (
            <RestTimer
              rest={snap.rest}
              sound={w.settings.restTimerSound}
              nextLabel={nextSetLabel(snap.rest.afterExerciseId)}
              onAdjust={(d) => store.adjustRest(d)}
              onTogglePause={() => store.toggleRestPause()}
              onSkip={() => store.endRest()}
            />
          ) : null}
          <div className="pb-safe grid grid-cols-[1fr_auto_1fr]">
            <button
              type="button"
              onClick={() => go(active - 1)}
              disabled={active === 0}
              className="flex h-[72px] items-center justify-center gap-1 border-r [@media(max-height:560px)]:h-14 border-line text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:text-ink disabled:pointer-events-none disabled:text-ink-3 disabled:opacity-60"
            >
              <ChevronLeft className="size-5" /> Prev
            </button>
            <button
              type="button"
              onClick={() => setSheet({ kind: "list" })}
              aria-haspopup="dialog"
              className="flex h-[72px] min-w-24 items-center [@media(max-height:560px)]:h-14 justify-center gap-2 border-r border-line px-4 font-semicondensed text-[18px] font-black tnum text-ink transition-colors hover:bg-surface"
            >
              <ListOrdered className="size-5 text-ink-2" />
              {pad2(active + 1)}/{pad2(blocks.length)}
            </button>
            <button
              type="button"
              onClick={() => go(active + 1)}
              disabled={active >= blocks.length - 1}
              className="flex h-[72px] items-center justify-center gap-1 text-[14px] [@media(max-height:560px)]:h-14 font-extrabold uppercase tracking-[0.06em] text-ink transition-colors hover:bg-surface disabled:pointer-events-none disabled:text-ink-3 disabled:opacity-60"
            >
              Next <ChevronRight className="size-5" />
            </button>
          </div>
        </div>
      </div>

      {/* ---------------- Sheets ---------------- */}
      <Sheet open={sheet?.kind === "list"} onClose={() => setSheet(null)} title="Exercises">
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
        <Sheet open onClose={() => setSheet(null)} title={sheet.ex.exercise.name}>
          <div className="grid gap-2">
            <Button size="lg" className="justify-start" icon={<Plus className="size-5" />} onClick={() => { store.addSet(sheet.ex.id); setSheet(null); }}>
              Add a set
            </Button>
            <Button size="lg" className="justify-start" icon={<Repeat className="size-5" />} onClick={() => setSheet({ kind: "substitute", ex: sheet.ex })}>
              Substitute exercise
            </Button>
            {sheet.ex.status === "skipped" ? (
              <Button size="lg" className="justify-start" onClick={() => { store.updateExercise(sheet.ex.id, { status: "pending" }); setSheet(null); }}>
                Unskip exercise
              </Button>
            ) : (
              <Button size="lg" className="justify-start" onClick={() => { store.updateExercise(sheet.ex.id, { status: "skipped" }); setSheet(null); toast.push({ title: `Skipped ${sheet.ex.exercise.name}` }); }}>
                Skip exercise
              </Button>
            )}
            <Button size="lg" variant="danger" className="justify-start" onClick={() => {
              const ex = sheet.ex;
              setSheet(null);
              for (const s of ex.sets) store.removeSet(ex.id, s.id);
              store.updateExercise(ex.id, { status: "skipped" });
              toast.push({ title: `Removed all sets for ${ex.exercise.name}` });
            }}>
              Remove all sets
            </Button>
          </div>
        </Sheet>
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

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

function WorkoutHeader({
  snap,
  doneSets,
  totalSets,
  exerciseIndex,
  exerciseCount,
  onFinish,
  onRetrySync,
  readOnly,
}: {
  snap: Snapshot;
  doneSets: number;
  totalSets: number;
  exerciseIndex: number;
  exerciseCount: number;
  onFinish: () => void;
  onRetrySync: () => void;
  readOnly: boolean;
}) {
  const now = useNow(1000);
  const elapsed = now == null ? null : Math.max(0, Math.floor((now - snap.workout.startedAt) / 1000));
  const attention = snap.status === "offline" || snap.status === "error";
  return (
    <>
      {/* Sticky strip: leave, mode / sync state, finish — and the set progress bar along its bottom edge. */}
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] backdrop-blur-md">
        <div className="mx-auto grid h-14 max-w-3xl grid-cols-[auto_minmax(0,1fr)_auto] items-center px-5">
          <Link href="/" aria-label="Leave workout mode (your workout keeps running)" className="-ml-3 inline-flex size-11 items-center justify-center rounded-xs text-ink-2 hover:bg-surface-3 hover:text-ink">
            <ChevronLeft className="size-6" />
          </Link>
          <div className="flex min-w-0 items-center justify-center gap-2.5">
            {attention ? null : <p className="text-label truncate text-signal">Training mode</p>}
            <SyncIndicator snap={snap} onRetry={onRetrySync} />
          </div>
          {!readOnly ? (
            <button
              type="button"
              onClick={onFinish}
              className="inline-flex h-11 items-center rounded-xs border border-chalk px-3.5 text-[13px] font-extrabold uppercase tracking-[0.06em] text-ink transition-[background-color,transform] hover:bg-surface-3 active:scale-[0.98]"
            >
              Finish
            </button>
          ) : (
            <span className="w-11" aria-hidden />
          )}
        </div>
        <ProgressBar value={doneSets} max={totalSets} label="Sets completed" />
      </header>

      {/* Session name, position and the running clock. */}
      <div className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-end justify-between gap-4 px-5 pb-4 pt-3.5">
          <div className="min-w-0">
            <p className="text-display text-[44px] [overflow-wrap:anywhere] sm:text-[52px]">{snap.workout.name}</p>
            <p className="mt-2 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2 tnum">
              {pad2(exerciseIndex + 1)} / {pad2(exerciseCount)} exercises
            </p>
          </div>
          <p className="shrink-0 font-semicondensed text-[30px] font-extrabold leading-none tnum" aria-label={elapsed == null ? undefined : `Elapsed ${formatDuration(elapsed)}`}>
            {elapsed == null ? "–:––" : formatDuration(elapsed)}
          </p>
        </div>
      </div>
    </>
  );
}

function SyncIndicator({ snap, onRetry }: { snap: Snapshot; onRetry: () => void }) {
  const n = snap.outbox.length;
  if (snap.status === "offline") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xs border border-warn/40 bg-warn/8 px-2.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-warn" aria-live="polite">
        <CloudOff className="size-3.5" /> Offline{n ? ` · ${n} queued` : ""}
      </button>
    );
  }
  if (snap.status === "error") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xs border border-bad/40 bg-bad/8 px-2.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-bad" aria-live="assertive" title={snap.lastError ?? undefined}>
        <AlertTriangle className="size-3.5" /> Unable to save. Retry
      </button>
    );
  }
  if (snap.status === "saving" || snap.status === "pending") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-ink-3" aria-live="polite">
        <Loader2 className="size-3.5 animate-spin" /> <span className="sr-only sm:not-sr-only">Saving set…</span>
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-ink-3" aria-live="polite">
      <Check className="size-3.5" /> <span className="sr-only sm:not-sr-only">Saved</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Exercise card                                                       */
/* ------------------------------------------------------------------ */

function ExerciseCard({
  ex,
  label,
  current,
  w,
  readOnly,
  onToggle,
  onChange,
  onSetMenu,
  onInfo,
  onHistory,
  onSubstitute,
  onMenu,
  onAddSet,
  onAddChild,
  onNotes,
}: {
  ex: WorkoutExerciseState;
  label: string | null;
  current?: boolean;
  w: WorkoutState;
  readOnly: boolean;
  onToggle: (ex: WorkoutExerciseState, set: SetState) => void;
  onChange: (set: SetState, patch: Partial<SetState>) => void;
  onSetMenu: (set: SetState) => void;
  onInfo: () => void;
  onHistory: () => void;
  onSubstitute: () => void;
  onMenu: () => void;
  onAddSet: () => void;
  onAddChild: (parent: SetState, kind: "drop" | "rest_pause" | "myo") => void;
  onNotes: (n: string) => void;
}) {
  const units = w.settings.units;
  const rec = ex.recommendation;
  const prevTop = ex.previous?.sets.filter((s) => s.setType !== "warmup").sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
  const nextSet = ex.sets.find((s) => !s.isCompleted);
  const skipped = ex.status === "skipped";
  let mainIndex = 0;
  let warmupIndex = 0;
  const lastWorking = [...ex.sets].reverse().find((s) => !s.parentSetId && s.setType !== "warmup");
  const childKind = ex.technique === "drop_set" ? "drop" : ex.technique === "rest_pause" ? "rest_pause" : ex.technique === "myo_reps" ? "myo" : null;
  const [notesOpen, setNotesOpen] = useState(!!ex.notes);
  const showsReps = ["weight_reps", "bodyweight_reps", "reps"].includes(ex.exercise.trackingType);
  const effortTarget =
    ex.prescription?.targetRir != null && !ex.prescription.durationSec && ex.exercise.trackingType !== "duration"
      ? w.settings.effortScale === "rpe"
        ? `RPE ${10 - ex.prescription.targetRir}`
        : `${ex.prescription.targetRir} RIR`
      : null;
  const muscles = ex.exercise.primaryMuscles.map((m) => m.replace(/_/g, " ")).join(" · ");
  const equipment = EQUIPMENT_LABEL[ex.exercise.equipment] ?? ex.exercise.equipment.replace(/_/g, " ");

  // Session PR markers: sets that beat previous bests.
  const recordSetIds = useMemo(() => {
    const t = ex.exercise.trackingType;
    if (t !== "weight_reps" && t !== "bodyweight_reps") return new Set<string>();
    if (!Object.keys(ex.bests).length) return new Set<string>();
    const done = ex.sets.filter((s) => s.isCompleted).map((s) => ({ ...s, completed: true }));
    return new Set(celebratable(detectRecords(done, ex.bests, { formula: w.settings.oneRmFormula, trackingType: t })).map((r) => r.setId).filter(Boolean) as string[]);
  }, [ex.sets, ex.bests, ex.exercise.trackingType, w.settings.oneRmFormula]);

  return (
    <article
      data-exercise-id={ex.id}
      aria-labelledby={`ex-${ex.id}`}
      className={cn("scroll-mt-20", label && "rounded-xs border bg-surface p-5 shadow-[var(--shadow-raise)]", label && (current ? "border-line-strong" : "border-line"), skipped && "opacity-60")}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-2">
          {label ? <span className={cn("font-semicondensed text-[20px] font-black leading-none", current ? "text-signal" : "text-ink-2")}>{label}</span> : null}
          <p className="text-label text-ink-2">
            {muscles}
            {muscles && equipment ? <span className="text-ink-3"> / </span> : null}
            {equipment}
          </p>
          {label ? <Chip tone={current ? "solid" : "neutral"}>{current ? "Now" : "Then"}</Chip> : null}
        </div>
        <div className="-mr-2.5 flex shrink-0 items-center">
          <IconButton label={`How to do ${ex.exercise.name}`} onClick={onInfo}><BookOpen className="size-5" /></IconButton>
          <IconButton label={`${ex.exercise.name} history`} onClick={onHistory}><HistoryIcon className="size-5" /></IconButton>
          {!readOnly ? <IconButton label="Exercise options" onClick={onMenu}><MoreHorizontal className="size-5" /></IconButton> : null}
        </div>
      </div>
      <h2 id={`ex-${ex.id}`} className={cn("text-display mt-2.5 [overflow-wrap:anywhere]", label ? "text-[44px]" : "text-[52px] sm:text-[64px]")}>
        {ex.exercise.name}
      </h2>
      {ex.originalExercise ? <p className="mt-2 text-xs text-ink-3">Substituted for {ex.originalExercise.name}</p> : null}
      <p className="mt-3.5 font-semicondensed text-[26px] font-black uppercase leading-none tracking-[0.02em] tnum">
        {ex.prescription ? prescriptionLabel(ex.prescription) : `${ex.sets.length} sets`}
        <span className="ml-1.5 text-[13px] font-semibold tracking-normal text-ink-2" style={{ fontStretch: "100%" }}>
          {effortTarget ? `· ${effortTarget} ` : ""}· Rest {restLabel(ex.restSec ?? w.settings.restTimerDefaultSec)}
        </span>
      </p>

      {ex.technique !== "none" ? (
        <div className="mt-5 rounded-xs border border-line bg-surface bar-left px-4.5 py-4">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-signal">{TECHNIQUE_LABEL[ex.technique]}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-2 first-letter:uppercase">{techniqueHint(ex)}</p>
        </div>
      ) : null}
      {ex.programNotes ? <p className="mt-3.5 text-sm leading-relaxed text-ink-2">{ex.programNotes}</p> : null}

      {ex.exercise.trackingType === "weight_reps" ? (
        <>
          <dl className="mt-5 grid grid-cols-2 border-y border-line">
            <div className="border-r border-line py-3.5 pr-3">
              <dt className="text-label text-ink-2">Previous</dt>
              <dd className="mt-1.5 font-condensed text-[40px] font-black leading-[0.9] tnum">{prevTop ? setLine(prevTop.weightKg, prevTop.reps, units) : "—"}</dd>
            </div>
            <div className="py-3.5 pl-4">
              <dt className="text-label text-signal">Target</dt>
              <dd className={cn("mt-1.5 font-black leading-[0.9] tnum", rec?.weightKg ? "font-condensed text-[40px]" : "text-display text-[26px]")}>
                {rec?.weightKg ? `${formatWeightValue(rec.weightKg, units)} × ${rec.reps}` : "Find your load"}
              </dd>
            </div>
          </dl>
          {rec?.reason ? <p className="mt-3.5 text-[13px] leading-relaxed text-ink-2">{rec.reason}</p> : null}
        </>
      ) : null}

      <TempoChip tempo={ex.tempo} pacer className="mt-3.5" />

      {skipped ? (
        <p className="mt-5 rounded-xs border border-dashed border-line-strong p-4 text-sm text-ink-2">Skipped for today. Use the options menu to bring it back.</p>
      ) : (
        <>
          {/* Inside a superset card the table bleeds to the card edges so the figure columns keep their width on a phone. */}
          <div className={cn("mt-6", label && "-mx-5")}>
          <div className="text-label grid grid-cols-[52px_minmax(0,1fr)_minmax(0,1fr)_56px_64px] gap-x-2 pb-2.5 pl-3 text-ink-2">
            <span>Set</span>
            <span className="text-center">{labelFor(ex.exercise.trackingType)}</span>
            <span className="text-center">{showsReps ? "Reps" : ""}</span>
            <span>{showsReps ? (w.settings.effortScale === "rpe" ? "RPE" : "RIR") : ""}</span>
            <span className="text-right">Log</span>
          </div>
          <ol className="border-t border-line" aria-label={`${ex.exercise.name} sets`}>
            {ex.sets.map((s) => {
              if (!s.parentSetId && s.setType !== "warmup") mainIndex++;
              if (s.setType === "warmup") warmupIndex++;
              const showChildCta = !readOnly && childKind && s.id === lastWorking?.id && s.isCompleted && !ex.sets.some((c) => c.parentSetId === s.id);
              return (
                <li key={s.id}>
                  <SetRow
                    set={s}
                    index={mainIndex}
                    warmupIndex={warmupIndex}
                    tracking={ex.exercise.trackingType}
                    units={units}
                    effortScale={w.settings.effortScale}
                    isNext={!readOnly && nextSet?.id === s.id}
                    isRecord={recordSetIds.has(s.id)}
                    onChange={(patch) => onChange(s, patch)}
                    onToggleComplete={() => onToggle(ex, s)}
                    onMenu={() => !readOnly && onSetMenu(s)}
                  />
                  {showChildCta ? (
                    <button
                      type="button"
                      onClick={() => onAddChild(s, childKind!)}
                      className="ml-7 mt-3 flex h-13 w-[calc(100%-1.75rem)] items-center justify-center gap-2 rounded-xs border border-dashed border-signal text-[13px] font-extrabold uppercase tracking-[0.08em] text-signal-soft transition-colors hover:bg-signal/8"
                    >
                      <Plus className="size-4" /> Add {childKind === "drop" ? "drop set" : childKind === "myo" ? "myo-rep mini-set" : "rest-pause set"}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ol>
          </div>
          {!readOnly ? (
            <div className="mt-3.5 flex gap-2">
              <Button variant="secondary" size="lg" icon={<Plus className="size-4" />} onClick={onAddSet} className="flex-1 px-3">
                Add set
              </Button>
              <Button variant="secondary" size="lg" onClick={onSubstitute} aria-label={`Substitute ${ex.exercise.name}`} className="flex-1 px-3">
                Substitute
              </Button>
            </div>
          ) : null}
          {!readOnly && !notesOpen ? (
            <Button variant="quiet" size="md" onClick={() => setNotesOpen(true)} className="-ml-4 mt-1.5">
              Add note
            </Button>
          ) : null}
          {notesOpen ? <NotesField key={ex.id} label={`Notes for ${ex.exercise.name}`} value={ex.notes ?? ""} onSave={onNotes} readOnly={readOnly} /> : null}
        </>
      )}
    </article>
  );
}

function techniqueHint(ex: WorkoutExerciseState) {
  const c = ex.techniqueConfig ?? {};
  switch (ex.technique) {
    case "drop_set":
      return `on the last set, drop the weight about ${c.dropPercent ?? 20}% and keep going${c.drops ? ` (${c.drops} drop${c.drops > 1 ? "s" : ""})` : ""}.`;
    case "myo_reps":
      return `after the last set, rest ${c.intraRestSec ?? 15} s and do ${c.miniSets ?? 3} mini-sets of ${c.miniReps ?? 4}.`;
    case "rest_pause":
      return `rest ${c.intraRestSec ?? 15} s after the last set, then squeeze out more reps.`;
    case "isometric":
      return `hold for ${c.holdSec ?? 30} s each set.`;
    case "amrap":
      return "last set: as many good reps as possible.";
    case "failure":
      return "take the last set to technical failure.";
    case "tempo":
      return `control the tempo ${ex.tempo ?? ""}.`;
    default:
      return "follow the coach's notes.";
  }
}

/** Column heading for the first figure; the unit itself sits beside each value. */
function labelFor(t: string) {
  if (t === "duration") return "Seconds";
  if (t === "distance") return "Metres";
  if (t === "calories") return "Calories";
  if (t === "reps") return "";
  return "Weight";
}

function NotesField({ label, value, onSave, readOnly }: { label: string; value: string; onSave: (v: string) => void; readOnly: boolean }) {
  const [v, setV] = useState(value);
  return (
    <Textarea
      aria-label={label}
      placeholder="How did it feel? Setup notes for next time…"
      value={v}
      readOnly={readOnly}
      maxLength={1000}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      className="mt-3 min-h-20 text-[15px]"
    />
  );
}

function WorkoutNotes({ notes, onSave, readOnly }: { notes: string | null; onSave: (n: string) => void; readOnly: boolean }) {
  const [open, setOpen] = useState(!!notes);
  if (!open)
    return readOnly ? null : (
      <button type="button" onClick={() => setOpen(true)} className="mt-8 h-11 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-3 transition-colors hover:text-ink">
        Add a note to this workout
      </button>
    );
  return (
    <div className="mt-8 border-t border-line pt-5">
      <p className="text-label text-ink-2">Workout notes</p>
      <NotesField label="Workout notes" value={notes ?? ""} onSave={onSave} readOnly={readOnly} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Exercise list                                                       */
/* ------------------------------------------------------------------ */

function ExerciseList({ blocks, active, onPick, onAdd, readOnly }: { blocks: WorkoutExerciseState[][]; active: number; onPick: (i: number) => void; onAdd: () => void; readOnly: boolean }) {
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

/* ------------------------------------------------------------------ */
/* Sheets                                                              */
/* ------------------------------------------------------------------ */

function useFetched<T>(url: string | null) {
  const [state, setState] = useState<{ loading: boolean; data: T | null; error: string | null }>({ loading: !!url, data: null, error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url) return;
    const ctl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((s) => ({ ...s, loading: true, error: null }));
    void apiFetch<T>(url, { signal: ctl.signal }).then((r) => {
      if (ctl.signal.aborted) return;
      setState(r.ok ? { loading: false, data: r.data, error: null } : { loading: false, data: null, error: r.error });
    });
    return () => ctl.abort();
  }, [url, nonce]);
  return { ...state, retry: () => setNonce((n) => n + 1) };
}

function LoadState({ loading, error, retry }: { loading: boolean; error: string | null; retry: () => void }) {
  if (loading)
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-ink-2">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </p>
    );
  if (error)
    return (
      <div className="py-6">
        <p className="text-sm text-bad">{error}</p>
        <Button className="mt-3" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  return null;
}

function InfoSheet({ ex, onClose }: { ex: WorkoutExerciseState; onClose: () => void }) {
  const q = useFetched<ExerciseDetailData>(`/api/exercises/${ex.exercise.id}`);
  return (
    <Sheet open onClose={onClose} title={ex.exercise.name} size="lg">
      {q.data ? <ExerciseDetail ex={q.data} compact /> : <LoadState {...q} />}
      <Link href={`/exercises/${ex.exercise.slug}`} className="mt-6 inline-flex h-11 items-center text-[12px] font-extrabold uppercase tracking-[0.08em] text-signal-soft hover:underline">
        Open full exercise page
      </Link>
    </Sheet>
  );
}

function HistorySheet({ ex, units, onClose }: { ex: WorkoutExerciseState; units: WorkoutState["settings"]["units"]; onClose: () => void }) {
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
                    .map((x) => (x.durationSec && !x.reps ? `${x.durationSec}s` : setLine(x.weightKg, x.reps, units)))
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

type SearchItem = { id: string; name: string; equipment: string; primaryMuscles: string[]; note?: string | null; curated?: boolean };

function SubstituteSheet({ ex, workoutId, onClose, onDone }: { ex: WorkoutExerciseState; workoutId: string; onClose: () => void; onDone: (ex: WorkoutExerciseState, added: boolean) => void }) {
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

function AddExerciseSheet({ workoutId, onClose, onAdded }: { workoutId: string; onClose: () => void; onAdded: (ex: WorkoutExerciseState) => void }) {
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

function SetMenuSheet({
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
                  "h-11 rounded-xs border px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors",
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

function FinishSheet({ snap, doneSets, totalSets, onClose, onFinish, onDiscard }: { snap: Snapshot; doneSets: number; totalSets: number; onClose: () => void; onFinish: () => Promise<boolean>; onDiscard: () => void }) {
  const [pending, setPending] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const remaining = totalSets - doneSets;
  return (
    <Sheet open onClose={onClose} title="Finish workout?" description={remaining > 0 ? `${remaining} planned set${remaining === 1 ? "" : "s"} not logged. They will not count.` : "Every planned set is logged."}>
      {snap.outbox.length ? (
        <p className="mb-4 rounded-xs border border-line bg-surface-2 p-3.5 text-sm text-ink-2">
          {snap.status === "offline" ? `You are offline with ${snap.outbox.length} unsaved change${snap.outbox.length === 1 ? "" : "s"}. Finishing needs a connection.` : "Saving your last changes first."}
        </p>
      ) : null}
      <Button
        variant="primary"
        size="xl"
        className="w-full"
        disabled={pending || doneSets === 0}
        onClick={async () => {
          setPending(true);
          const ok = await onFinish();
          if (!ok) setPending(false);
        }}
      >
        {pending ? "Saving workout…" : "Finish workout"}
      </Button>
      {doneSets === 0 ? <p className="mt-2.5 text-center text-sm text-ink-3">Log at least one set to finish, or discard this workout.</p> : null}
      <div className="mt-4 flex justify-center">
        {confirmDiscard ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-2">Discard this workout?</span>
            <Button variant="danger" size="sm" onClick={onDiscard}>
              Discard
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDiscard(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button variant="quiet" size="sm" onClick={() => setConfirmDiscard(true)}>
            Discard workout
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function PrCelebration({ c, onClose }: { c: Celebration; onClose: () => void }) {
  return (
    <div role="status" className="relative mb-6 rounded-xs border border-line bg-surface px-5 pb-5 pt-5 shadow-[var(--shadow-raise)] animate-[var(--animate-rise)]">
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-signal" />
      <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-signal">New personal record</p>
      <p className="mt-3 text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink">{c.exercise}</p>
      <p className="text-display mt-1.5 text-[64px] tnum">{c.line}</p>
      <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-3.5">
        {c.e1rm ? (
          <div>
            <p className="text-label text-ink-2">Estimated 1RM</p>
            <p className="mt-1.5 font-condensed text-[32px] font-black leading-[0.9] tnum">{c.e1rm}</p>
          </div>
        ) : (
          <span />
        )}
        <p className="text-[13px] font-semibold text-ink-2">{c.label}</p>
      </div>
      <button type="button" onClick={onClose} className="text-label absolute right-2 top-2 h-11 px-3 text-ink-3 transition-colors hover:text-ink">
        Dismiss
      </button>
    </div>
  );
}
