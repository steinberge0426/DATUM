import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutState } from "@/lib/workout-types";

// Minimal browser shims: localStorage + window.
class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function workout(): WorkoutState {
  const now = Date.now();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Upper A",
    status: "in_progress",
    startedAt: now - 60_000,
    completedAt: null,
    notes: null,
    program: null,
    settings: { units: "metric", effortScale: "rir", restTimerDefaultSec: 120, restTimerAutoStart: true, restTimerSound: false, oneRmFormula: "epley" },
    serverVersion: now,
    exercises: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        exercise: { id: "ex", slug: "bench", name: "Bench", equipment: "barbell", trackingType: "weight_reps", primaryMuscles: ["chest"], secondaryMuscles: [], bodyRegion: "upper", thumbnailUrl: null },
        originalExercise: null,
        substitutionReason: null,
        position: 1,
        groupKey: null,
        groupType: "straight",
        restSec: 120,
        tempo: null,
        technique: "none",
        techniqueConfig: null,
        notes: null,
        programNotes: null,
        status: "pending",
        prescription: { sets: 2, repsMin: 8, repsMax: 8, targetRir: 2 },
        recommendation: null,
        previous: null,
        bests: {},
        instructions: [],
        primaryMuscles: ["chest"],
        secondaryMuscles: [],
        clientUpdatedAt: now - 60_000,
        sets: [1, 2].map((n) => ({
          id: `33333333-3333-4333-8333-33333333333${n}`,
          position: n,
          setType: "working" as const,
          parentSetId: null,
          weightKg: 100,
          reps: 8,
          rir: null,
          rpe: null,
          durationSec: null,
          distanceM: null,
          calories: null,
          note: null,
          targetRepsMin: 8,
          targetRepsMax: 8,
          targetWeightKg: 100,
          targetRir: 2,
          isCompleted: false,
          completedAt: null,
          clientUpdatedAt: now - 60_000,
        })),
      },
    ],
  };
}

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("window", { localStorage: storage });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("WorkoutStore (autosave + offline)", () => {
  it("queues a completed set, survives a failed sync, and clears the outbox once the server acknowledges", async () => {
    const { WorkoutStore } = await import("@/features/workout/store");
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const store = new WorkoutStore(workout());
    const weId = "22222222-2222-4222-8222-222222222222";
    const setId = "33333333-3333-4333-8333-333333333331";
    store.updateSet(weId, setId, { isCompleted: true }, { immediate: true });
    expect(store.getSnapshot().outbox).toHaveLength(1);
    // Persisted synchronously, before any network round trip
    expect(JSON.parse(storage.getItem(`datum:workout:${workout().id}`)!).outbox).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(10);
    expect(store.getSnapshot().status).toBe("offline");
    expect(store.getSnapshot().outbox).toHaveLength(1);

    // Connection back: the retry is acknowledged
    const opId = store.getSnapshot().outbox[0].opId;
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ applied: [opId], rejected: [] }), { status: 200 }));
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.getSnapshot().outbox).toHaveLength(0);
    expect(store.getSnapshot().status).toBe("saved");
    const sent = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    expect(sent.ops[0]).toMatchObject({ type: "set.upsert", set: { id: setId, isCompleted: true } });
  });

  it("recovers unsynced edits after a reload, preferring local changes over the server copy", async () => {
    const { WorkoutStore } = await import("@/features/workout/store");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const weId = "22222222-2222-4222-8222-222222222222";
    const setId = "33333333-3333-4333-8333-333333333332";

    const first = new WorkoutStore(workout());
    first.updateSet(weId, setId, { reps: 6, isCompleted: true });
    first.removeSet(weId, "33333333-3333-4333-8333-333333333331");
    first.pause();

    // "Reload": a new store built from a fresh (stale) server snapshot
    const reloaded = new WorkoutStore(workout());
    const snap = reloaded.getSnapshot();
    expect(snap.status).toBe("pending");
    expect(snap.outbox.map((o) => o.type)).toEqual(["set.upsert", "set.delete"]);
    const sets = snap.workout.exercises[0].sets;
    expect(sets.map((s) => s.id)).toEqual([setId]); // deleted set stays deleted
    expect(sets[0]).toMatchObject({ reps: 6, isCompleted: true });
  });

  it("coalesces repeated edits of one set into a single queued write", async () => {
    const { WorkoutStore } = await import("@/features/workout/store");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const store = new WorkoutStore(workout());
    const weId = "22222222-2222-4222-8222-222222222222";
    const setId = "33333333-3333-4333-8333-333333333331";
    store.updateSet(weId, setId, { weightKg: 102.5 });
    store.updateSet(weId, setId, { reps: 7 });
    store.updateSet(weId, setId, { isCompleted: true });
    const ops = store.getSnapshot().outbox;
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ type: "set.upsert", set: { weightKg: 102.5, reps: 7, isCompleted: true } });
  });

  it("keeps the rest timer as an absolute end time across reloads", async () => {
    const { WorkoutStore } = await import("@/features/workout/store");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const a = new WorkoutStore(workout());
    a.startRest(90, "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333331");
    const endsAt = a.getSnapshot().rest!.endsAt;
    const b = new WorkoutStore(workout());
    expect(b.getSnapshot().rest?.endsAt).toBe(endsAt);
  });
});
