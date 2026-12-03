/**
 * Workout-mode client store.
 *
 * Every edit is applied locally first (optimistic), persisted to localStorage
 * synchronously, and queued in an outbox. The outbox is flushed to /api/sync with
 * retry + backoff; the server applies ops idempotently (upsert by client ID, LWW by
 * timestamp), so retries and duplicate submissions are harmless. A refresh, closed
 * tab or dropped connection never loses a set: the next load replays the outbox.
 */
import { apiFetch } from "@/lib/api-client";
import type { SetState, SyncOp, SyncResult, WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";

export type SyncStatus = "saved" | "saving" | "pending" | "offline" | "error";

export type RestTimer = {
  /** Wall-clock end time; survives reloads because it is not a countdown. */
  endsAt: number;
  durationSec: number;
  pausedRemainingMs: number | null;
  afterExerciseId: string;
  afterSetId: string;
};

export type Snapshot = {
  workout: WorkoutState;
  outbox: SyncOp[];
  status: SyncStatus;
  lastError: string | null;
  lastSavedAt: number | null;
  activeIndex: number; // index into blocks
  rest: RestTimer | null;
};

type Persisted = Pick<Snapshot, "workout" | "outbox" | "rest" | "activeIndex"> & { v: 1; savedAt: number };

const KEY = (id: string) => `datum:workout:${id}`;
const BACKOFF = [1500, 4000, 10_000, 20_000, 30_000];

export function blocksOf(exercises: WorkoutExerciseState[]): WorkoutExerciseState[][] {
  const visible = [...exercises].sort((a, b) => a.position - b.position);
  const out: WorkoutExerciseState[][] = [];
  for (const ex of visible) {
    const last = out[out.length - 1];
    if (ex.groupKey && last && last[0].groupKey === ex.groupKey) last.push(ex);
    else out.push([ex]);
  }
  return out;
}

const SYNC_TIMEOUT_MS = 20_000;

export class WorkoutStore {
  private snap: Snapshot;
  private listeners = new Set<() => void>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private attempt = 0;

  constructor(server: WorkoutState) {
    this.snap = WorkoutStore.hydrate(server);
  }

  /** Merge server snapshot with anything this device has not synced yet. */
  static hydrate(server: WorkoutState): Snapshot {
    let local: Persisted | null = null;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(KEY(server.id));
        if (raw) local = JSON.parse(raw) as Persisted;
      } catch {
        local = null;
      }
    }
    const base: Snapshot = {
      workout: server,
      outbox: [],
      status: "saved",
      lastError: null,
      lastSavedAt: null,
      activeIndex: 0,
      rest: null,
    };
    if (!local || local.workout?.id !== server.id) return base;
    if (server.status !== "in_progress") {
      // Finished elsewhere: local copy is obsolete.
      return base;
    }
    if (local.outbox.length) {
      // Unsynced local edits win; server-only additions (e.g. exercises added on another device) are kept.
      const deleted = new Set(local.outbox.flatMap((o) => (o.type === "set.delete" ? [o.setId] : [])));
      const deletedEx = new Set(local.outbox.flatMap((o) => (o.type === "exercise.delete" ? [o.workoutExerciseId] : [])));
      // Sets with an op still queued are newer than anything the server holds for them,
      // whatever the two clocks say (server-created rows carry a server timestamp).
      const pending = new Set(local.outbox.flatMap((o) => (o.type === "set.upsert" ? [o.set.id] : [])));
      const merged = mergeLocal(server, local.workout, deleted, deletedEx, pending);
      return { ...base, workout: merged, outbox: local.outbox, status: "pending", activeIndex: local.activeIndex ?? 0, rest: local.rest };
    }
    return { ...base, activeIndex: local.activeIndex ?? 0, rest: local.rest };
  }

  /* ---------- subscription ---------- */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<Snapshot>, persist = true) {
    this.snap = { ...this.snap, ...patch };
    if (persist) this.persist();
    for (const l of this.listeners) l();
  }

  private persist() {
    if (typeof window === "undefined") return;
    const p: Persisted = { v: 1, savedAt: Date.now(), workout: this.snap.workout, outbox: this.snap.outbox, rest: this.snap.rest, activeIndex: this.snap.activeIndex };
    try {
      window.localStorage.setItem(KEY(this.snap.workout.id), JSON.stringify(p));
    } catch {
      // Storage full / private mode: we still have the in-memory outbox and keep syncing.
    }
  }

  clearLocal() {
    try {
      window.localStorage.removeItem(KEY(this.snap.workout.id));
    } catch {
      /* ignore */
    }
  }

  /**
   * Pause background work (component hidden/unmounted). The store stays usable: React
   * StrictMode and Next's <Activity> re-mount components, so this must be reversible.
   */
  pause() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }

  /* ---------- navigation ---------- */
  setActiveIndex(i: number) {
    const max = blocksOf(this.snap.workout.exercises).length - 1;
    this.set({ activeIndex: Math.max(0, Math.min(max, i)) });
  }

  /* ---------- edits ---------- */
  private enqueue(op: SyncOp, immediate = false) {
    // Coalesce: only the latest upsert per set needs to reach the server.
    let outbox = this.snap.outbox;
    if (op.type === "set.upsert") outbox = outbox.filter((o) => !(o.type === "set.upsert" && o.set.id === op.set.id));
    if (op.type === "exercise.update") {
      outbox = outbox.map((o) =>
        o.type === "exercise.update" && o.workoutExerciseId === op.workoutExerciseId ? { ...o, patch: { ...o.patch, ...op.patch }, ts: op.ts } : o,
      );
      if (outbox.some((o) => o.type === "exercise.update" && o.workoutExerciseId === op.workoutExerciseId)) {
        this.set({ outbox, status: this.snap.status === "offline" ? "offline" : "pending" });
        this.scheduleFlush(immediate ? 0 : 600);
        return;
      }
    }
    this.set({ outbox: [...outbox, op], status: this.snap.status === "offline" ? "offline" : "pending" });
    this.scheduleFlush(immediate ? 0 : 600);
  }

  private mapExercise(weId: string, fn: (e: WorkoutExerciseState) => WorkoutExerciseState) {
    const exercises = this.snap.workout.exercises.map((e) => (e.id === weId ? fn(e) : e));
    this.set({ workout: { ...this.snap.workout, exercises } });
  }

  getSet(weId: string, setId: string): SetState | undefined {
    return this.snap.workout.exercises.find((e) => e.id === weId)?.sets.find((s) => s.id === setId);
  }

  updateSet(weId: string, setId: string, patch: Partial<SetState>, opts: { immediate?: boolean } = {}) {
    const now = Date.now();
    let updated: SetState | null = null;
    this.mapExercise(weId, (e) => ({
      ...e,
      sets: e.sets.map((s) => {
        if (s.id !== setId) return s;
        updated = { ...s, ...patch, clientUpdatedAt: now };
        if (patch.isCompleted === true && !s.isCompleted) updated.completedAt = now;
        if (patch.isCompleted === false) updated.completedAt = null;
        return updated;
      }),
    }));
    if (updated) {
      this.enqueue({ opId: crypto.randomUUID(), ts: now, type: "set.upsert", workoutId: this.snap.workout.id, workoutExerciseId: weId, set: updated }, opts.immediate);
    }
    return updated as SetState | null;
  }

  addSet(weId: string, init?: Partial<SetState>): SetState {
    const ex = this.snap.workout.exercises.find((e) => e.id === weId)!;
    const last = [...ex.sets].reverse().find((s) => s.setType !== "warmup") ?? ex.sets[ex.sets.length - 1];
    const now = Date.now();
    const set: SetState = {
      id: crypto.randomUUID(),
      position: Math.max(0, ...ex.sets.map((s) => s.position)) + 1,
      setType: "working",
      parentSetId: null,
      weightKg: last?.weightKg ?? null,
      reps: last?.reps ?? null,
      rir: null,
      rpe: null,
      durationSec: last?.durationSec ?? null,
      distanceM: last?.distanceM ?? null,
      calories: null,
      note: null,
      targetRepsMin: last?.targetRepsMin ?? null,
      targetRepsMax: last?.targetRepsMax ?? null,
      targetWeightKg: last?.targetWeightKg ?? null,
      targetRir: last?.targetRir ?? null,
      isCompleted: false,
      completedAt: null,
      clientUpdatedAt: now,
      ...init,
    };
    this.mapExercise(weId, (e) => ({ ...e, sets: insertAfterParent(e.sets, set) }));
    this.enqueue({ opId: crypto.randomUUID(), ts: now, type: "set.upsert", workoutId: this.snap.workout.id, workoutExerciseId: weId, set });
    return set;
  }

  /** Split / drop / rest-pause: a child set that follows its parent. */
  addChildSet(weId: string, parentId: string, kind: "drop" | "rest_pause" | "myo") {
    const parent = this.getSet(weId, parentId);
    if (!parent) return null;
    const ex = this.snap.workout.exercises.find((e) => e.id === weId)!;
    const pct = ex.techniqueConfig?.dropPercent ?? 20;
    const weightKg = parent.weightKg == null ? null : kind === "drop" ? Math.round(parent.weightKg * (1 - pct / 100) * 2) / 2 : parent.weightKg;
    const reps = kind === "drop" ? parent.reps : ex.techniqueConfig?.miniReps ?? Math.max(1, Math.round((parent.reps ?? 6) / 3));
    // Children sit right after the parent (and its existing children).
    return this.addSet(weId, { setType: kind, parentSetId: parentId, weightKg, reps, position: parent.position + 0.5, targetRepsMin: null, targetRepsMax: null });
  }

  removeSet(weId: string, setId: string) {
    const now = Date.now();
    this.mapExercise(weId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId && s.parentSetId !== setId) }));
    this.enqueue({ opId: crypto.randomUUID(), ts: now, type: "set.delete", workoutId: this.snap.workout.id, setId });
  }

  updateExercise(weId: string, patch: { notes?: string | null; status?: WorkoutExerciseState["status"] }) {
    const now = Date.now();
    this.mapExercise(weId, (e) => ({ ...e, ...patch, clientUpdatedAt: now }));
    this.enqueue({ opId: crypto.randomUUID(), ts: now, type: "exercise.update", workoutId: this.snap.workout.id, workoutExerciseId: weId, patch });
  }

  /** Replace or insert an exercise returned by the server (substitute / add exercise). */
  upsertExerciseFromServer(ex: WorkoutExerciseState) {
    const exists = this.snap.workout.exercises.some((e) => e.id === ex.id);
    const exercises = exists ? this.snap.workout.exercises.map((e) => (e.id === ex.id ? ex : e)) : [...this.snap.workout.exercises, ex];
    this.set({ workout: { ...this.snap.workout, exercises } });
  }

  updateWorkoutNotes(notes: string) {
    const now = Date.now();
    this.set({ workout: { ...this.snap.workout, notes } });
    this.enqueue({ opId: crypto.randomUUID(), ts: now, type: "workout.update", workoutId: this.snap.workout.id, patch: { notes } });
  }

  /* ---------- rest timer ---------- */
  startRest(durationSec: number, afterExerciseId: string, afterSetId: string) {
    this.set({ rest: { endsAt: Date.now() + durationSec * 1000, durationSec, pausedRemainingMs: null, afterExerciseId, afterSetId } });
  }
  adjustRest(deltaSec: number) {
    const r = this.snap.rest;
    if (!r) return;
    if (r.pausedRemainingMs != null) {
      this.set({ rest: { ...r, pausedRemainingMs: Math.max(0, r.pausedRemainingMs + deltaSec * 1000), durationSec: Math.max(5, r.durationSec + deltaSec) } });
    } else {
      this.set({ rest: { ...r, endsAt: Math.max(Date.now(), r.endsAt + deltaSec * 1000), durationSec: Math.max(5, r.durationSec + deltaSec) } });
    }
  }
  toggleRestPause() {
    const r = this.snap.rest;
    if (!r) return;
    if (r.pausedRemainingMs != null) this.set({ rest: { ...r, endsAt: Date.now() + r.pausedRemainingMs, pausedRemainingMs: null } });
    else this.set({ rest: { ...r, pausedRemainingMs: Math.max(0, r.endsAt - Date.now()) } });
  }
  endRest() {
    this.set({ rest: null });
  }

  /* ---------- sync ---------- */
  scheduleFlush(delay = 600) {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => void this.flush(), delay);
  }

  /** Push the outbox. Resolves true when everything is acknowledged. */
  async flush(opts: { keepalive?: boolean } = {}): Promise<boolean> {
    if (this.inFlight) {
      this.scheduleFlush(300);
      return false;
    }
    const batch = this.snap.outbox.slice(0, 200);
    if (!batch.length) {
      if (this.snap.status !== "saved") this.set({ status: "saved", lastError: null }, false);
      return true;
    }
    this.inFlight = true;
    this.set({ status: "saving" }, false);
    // A request that never answers (a stalled connection on a phone) must not hold the queue for
    // good: give up after 20 s and retry with the usual backoff. Replaying ops is idempotent.
    const res = await apiFetch<SyncResult>("/api/sync", {
      method: "POST",
      body: { ops: batch },
      keepalive: opts.keepalive,
      signal: opts.keepalive ? undefined : AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    this.inFlight = false;

    if (!res.ok) {
      const offline = res.offline || res.status === 0;
      if (res.status === 401) {
        this.set({ status: "error", lastError: "You were signed out. Sign in again — your sets are safe on this device." }, false);
        return false;
      }
      const delay = BACKOFF[Math.min(this.attempt, BACKOFF.length - 1)];
      this.attempt++;
      this.set({ status: offline ? "offline" : "error", lastError: offline ? null : res.error }, false);
      this.scheduleFlush(delay);
      return false;
    }

    this.attempt = 0;
    const done = new Set([...res.data.applied, ...res.data.rejected.map((r) => r.opId)]);
    const outbox = this.snap.outbox.filter((o) => !done.has(o.opId));
    const hardRejects = res.data.rejected.filter((r) => r.reason !== "discarded");
    // S-38: say why. A value the server refused ("invalid") gets the server's own words and the
    // screen goes back to what is saved; only a missing exercise or set gets the "no longer exists" line.
    const invalid = hardRejects.filter((r) => r.reason === "invalid");
    const lastError = invalid.length
      ? `${invalid[0].message ?? "A value was out of range."} The saved value is back on screen.`
      : hardRejects.length
        ? "Some changes could not be saved because the exercise or set no longer exists."
        : null;
    this.set({
      outbox,
      status: outbox.length ? "pending" : hardRejects.length ? "error" : "saved",
      lastError,
      lastSavedAt: Date.now(),
    });
    if (invalid.length) {
      const refused = new Set(invalid.map((r) => r.opId));
      void this.revertSets(batch.flatMap((o) => (o.type === "set.upsert" && refused.has(o.opId) ? [{ weId: o.workoutExerciseId, setId: o.set.id }] : [])));
    }
    if (outbox.length) this.scheduleFlush(50);
    return outbox.length === 0;
  }

  /** Put refused sets back to the server's copy (or drop them if the server never stored them). */
  private async revertSets(targets: { weId: string; setId: string }[]) {
    if (!targets.length) return;
    const res = await apiFetch<WorkoutState>(`/api/workouts/${this.snap.workout.id}`);
    if (!res.ok) return;
    // A newer edit to the same set may be queued already; it wins over the server's copy.
    const queued = new Set(this.snap.outbox.flatMap((o) => (o.type === "set.upsert" ? [o.set.id] : [])));
    const exercises = this.snap.workout.exercises.map((e) => {
      const mine = targets.filter((t) => t.weId === e.id && !queued.has(t.setId));
      if (!mine.length) return e;
      const serverSets = res.data.exercises.find((x) => x.id === e.id)?.sets ?? [];
      const sets = e.sets.flatMap((s) => {
        if (!mine.some((t) => t.setId === s.id)) return [s];
        const saved = serverSets.find((x) => x.id === s.id);
        return saved ? [saved] : [];
      });
      return { ...e, sets };
    });
    this.set({ workout: { ...this.snap.workout, exercises } });
  }

  /** Flush everything, waiting for in-flight requests. Used before finishing. */
  async flushAll(timeoutMs = 15_000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (!this.snap.outbox.length && !this.inFlight) return true;
      if (this.inFlight) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      const ok = await this.flush();
      if (ok) return true;
      if (this.snap.status === "offline" || this.snap.status === "error") return false;
    }
    return false;
  }
}

/** Positions may be fractional (a drop set at 2.5 sits between sets 2 and 3); the server stores them as-is. */
function insertAfterParent(sets: SetState[], set: SetState): SetState[] {
  if (set.parentSetId) {
    const siblings = sets.filter((s) => s.parentSetId === set.parentSetId);
    const parent = sets.find((s) => s.id === set.parentSetId);
    if (parent) {
      const nextMain = sets.filter((s) => s.position > parent.position && !s.parentSetId).sort((a, b) => a.position - b.position)[0];
      const ceiling = nextMain ? nextMain.position : parent.position + 1;
      const floor = siblings.length ? Math.max(...siblings.map((s) => s.position)) : parent.position;
      set = { ...set, position: floor + (ceiling - floor) / 2 };
    }
  }
  return [...sets, set].sort((a, b) => a.position - b.position);
}

/** Prefer local exercise/set state where it exists; keep anything only the server knows. */
function mergeLocal(server: WorkoutState, local: WorkoutState, deletedSets: Set<string>, deletedExercises: Set<string>, pendingSets: Set<string>): WorkoutState {
  const exercises = server.exercises.filter((se) => !deletedExercises.has(se.id)).map((se) => {
    const le = local.exercises.find((e) => e.id === se.id);
    if (!le) return se;
    const ids = new Set([...se.sets.map((s) => s.id), ...le.sets.map((s) => s.id)].filter((id) => !deletedSets.has(id)));
    const sets = [...ids]
      .map((id) => {
        const a = se.sets.find((s) => s.id === id);
        const b = le.sets.find((s) => s.id === id);
        if (a && b) return pendingSets.has(id) || b.clientUpdatedAt >= a.clientUpdatedAt ? b : a;
        return b ?? a!;
      })
      .sort((x, y) => x.position - y.position);
    return { ...se, notes: le.clientUpdatedAt > se.clientUpdatedAt ? le.notes : se.notes, status: le.clientUpdatedAt > se.clientUpdatedAt ? le.status : se.status, sets };
  });
  const extra = local.exercises.filter((le) => !server.exercises.some((se) => se.id === le.id));
  return { ...server, notes: local.notes ?? server.notes, exercises: [...exercises, ...extra] };
}
