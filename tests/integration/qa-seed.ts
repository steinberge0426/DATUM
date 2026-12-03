/**
 * QA helper: seeds the real exercise library and expands one of the authored program
 * templates (scripts/seed-data) into the test database, mirroring scripts/seed.ts.
 * Kept separate from seed.ts because that script's expander is a closure inside main().
 */
import { EXERCISES, SUBSTITUTIONS } from "../../scripts/seed-data/exercises";
import { PROGRAMS, type ProgramTemplate } from "../../scripts/seed-data/programs";
import { QA_TEMPLATES } from "./qa-templates";
import type { SyncOp, SetState } from "@/lib/workout-types";

const id = () => crypto.randomUUID();

/** The catalogue plus two retired templates the progression tests pin (tests/integration/qa-templates.ts). */
export const TEMPLATES: ProgramTemplate[] = [...PROGRAMS, ...QA_TEMPLATES];

/** Inserts every library exercise (published) plus curated substitutions. Returns slug -> id. */
export async function seedLibrary(): Promise<Map<string, string>> {
  const { db } = await import("@/server/db");
  const S = await import("@/server/db/schema");
  const exId = new Map<string, string>();
  for (const e of EXERCISES) {
    const eid = id();
    exId.set(e.slug, eid);
    await db.insert(S.exercises).values({
      id: eid,
      slug: e.slug,
      name: e.name,
      description: e.description,
      primaryMuscles: e.primary,
      secondaryMuscles: e.secondary ?? [],
      equipment: e.equipment,
      movementPattern: e.pattern,
      bodyRegion: e.region,
      difficulty: e.difficulty,
      trackingType: e.tracking ?? "weight_reps",
      isPublished: true,
    });
  }
  for (const [a, b, note] of SUBSTITUTIONS) {
    const ea = exId.get(a);
    const eb = exId.get(b);
    if (!ea || !eb) throw new Error(`Unknown substitution ${a} -> ${b}`);
    await db.insert(S.exerciseSubstitutions).values({ id: id(), exerciseId: ea, substituteId: eb, note, rank: 0 });
  }
  return exId;
}

/** Expands a program template exactly like scripts/seed.ts (same set rows). Returns the program id. */
export async function seedProgram(slug: string, exId: Map<string, string>): Promise<string> {
  const p = TEMPLATES.find((t) => t.slug === slug);
  if (!p) throw new Error(`Unknown program template ${slug}`);
  const { db } = await import("@/server/db");
  const S = await import("@/server/db/schema");
  const pid = id();
  await db.insert(S.programs).values({
    id: pid,
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    goal: p.goal,
    difficulty: p.difficulty,
    durationWeeks: p.durationWeeks,
    daysPerWeek: p.days.length,
    defaultWeekdays: p.defaultWeekdays,
    equipment: p.equipment,
    location: p.location,
    accent: p.accent,
    status: "published",
    publishedAt: new Date(),
  });
  for (let w = 1; w <= p.durationWeeks; w++) {
    const wk = p.weekName(w);
    const weekId = id();
    await db.insert(S.programWeeks).values({ id: weekId, programId: pid, weekNumber: w, name: wk.name, notes: wk.notes, isDeload: !!wk.deload });
    const weekDays = p.daysForWeek?.(w) ?? p.days;
    for (let d = 0; d < weekDays.length; d++) {
      const day = weekDays[d];
      const dayId = id();
      await db.insert(S.programDays).values({ id: dayId, programId: pid, weekId, dayNumber: d + 1, name: day.name, focus: day.focus, notes: day.notes });
      let pos = 0;
      for (const item of day.items) {
        const ex = EXERCISES.find((e) => e.slug === item.slug);
        if (!ex) throw new Error(`Unknown exercise ${item.slug}`);
        const tracking = ex.tracking ?? "weight_reps";
        const custom = item.custom?.(w);
        const sch = custom
          ? { sets: custom.sets.length, reps: custom.sets[0].reps, rir: custom.sets[0].rir ?? 2, rest: custom.rest, warmups: custom.warmups ?? 0, top: false }
          : item.fixed
            ? { ...item.fixed, rir: item.fixed.rir ?? 2, rest: item.fixed.rest ?? 60, warmups: 0, top: false }
            : p.scheme(item.role, w);
        const pdeId = id();
        pos += 1;
        await db.insert(S.programDayExercises).values({
          id: pdeId,
          dayId,
          exerciseId: exId.get(item.slug)!,
          position: pos,
          groupKey: item.group ?? null,
          groupType: item.groupType ?? "straight",
          restSec: sch.rest,
          tempo: item.tempo ?? null,
          technique: item.technique ?? "none",
          techniqueConfig: item.techniqueConfig ?? null,
          notes: item.notes ?? null,
        });
        const rows: (typeof S.programDaySets.$inferInsert)[] = [];
        let n = 0;
        if (tracking === "weight_reps") {
          for (let i = 0; i < (sch.warmups ?? 0); i++) {
            rows.push({ id: id(), dayExerciseId: pdeId, setNumber: ++n, setType: "warmup", targetRepsMin: i === 0 ? 8 : 5, targetRepsMax: i === 0 ? 8 : 5, restSec: 60 });
          }
        }
        if (custom) {
          for (const cs of custom.sets) {
            rows.push({ id: id(), dayExerciseId: pdeId, setNumber: ++n, restSec: custom.rest, setType: cs.type, targetRepsMin: cs.reps[0], targetRepsMax: cs.reps[1], targetRir: cs.rir ?? null, targetPercent1rm: cs.pct ?? null });
          }
        }
        for (let i = 0; i < (custom ? 0 : sch.sets); i++) {
          const isTop = sch.top && i === 0;
          const isBackoff = sch.top && i > 0;
          const base = { id: id(), dayExerciseId: pdeId, setNumber: ++n, restSec: sch.rest, targetRir: sch.rir };
          if (tracking === "duration") rows.push({ ...base, setType: "working", targetDurationSec: item.fixed?.durationSec ?? 45 });
          else if (tracking === "calories") rows.push({ ...base, setType: "working", targetDurationSec: 30 });
          else if (tracking === "distance") rows.push({ ...base, setType: "working", targetDistanceM: item.fixed?.distanceM ?? 40 });
          else
            rows.push({
              ...base,
              setType: isTop ? "top" : isBackoff ? "backoff" : item.fixed?.setType ?? "working",
              targetRepsMin: isBackoff ? sch.reps[0] + 2 : sch.reps[0],
              targetRepsMax: isBackoff ? sch.reps[1] + 2 : sch.reps[1],
            });
        }
        await db.insert(S.programDaySets).values(rows);
      }
    }
  }
  return pid;
}

/* ------------------------------------------------------------------ */
/* Hand-built programs                                                 */
/* ------------------------------------------------------------------ */

/** `reps: null` with `durationSec` describes timed work (plank), like the seeded programs. */
export type SetSpec = { type?: "warmup" | "working" | "top" | "backoff" | "amrap"; reps: [number, number] | null; rir?: number | null; pct?: number | null; durationSec?: number };
export type ExerciseSpec = { exerciseId: string; sets: SetSpec[]; restSec?: number; technique?: "none" | "amrap" | "drop_set" | "myo_reps" };
export type DaySpec = { name: string; exercises: ExerciseSpec[] };

/** Insert a published program. `week(w)` returns that week's days (same shape every week unless it differs). */
export async function makeProgram(input: {
  slug: string;
  name?: string;
  durationWeeks: number;
  defaultWeekdays: number[];
  week: (w: number) => DaySpec[];
}): Promise<{ programId: string; pde: Map<string, string> }> {
  const { db } = await import("@/server/db");
  const S = await import("@/server/db/schema");
  const programId = id();
  const pde = new Map<string, string>();
  await db.insert(S.programs).values({
    id: programId,
    slug: input.slug,
    name: input.name ?? input.slug,
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: input.durationWeeks,
    daysPerWeek: input.week(1).length,
    defaultWeekdays: input.defaultWeekdays,
    equipment: ["barbell"],
    status: "published",
    publishedAt: new Date(),
  });
  for (let w = 1; w <= input.durationWeeks; w++) {
    const weekId = id();
    await db.insert(S.programWeeks).values({ id: weekId, programId, weekNumber: w });
    const days = input.week(w);
    for (let d = 0; d < days.length; d++) {
      const dayId = id();
      await db.insert(S.programDays).values({ id: dayId, programId, weekId, dayNumber: d + 1, name: days[d].name });
      let pos = 0;
      for (const ex of days[d].exercises) {
        const pdeId = id();
        pde.set(`${w}:${d + 1}:${ex.exerciseId}`, pdeId);
        await db.insert(S.programDayExercises).values({ id: pdeId, dayId, exerciseId: ex.exerciseId, position: ++pos, restSec: ex.restSec ?? 120, technique: ex.technique ?? "none" });
        await db.insert(S.programDaySets).values(
          ex.sets.map((s, i) => ({
            id: id(),
            dayExerciseId: pdeId,
            setNumber: i + 1,
            setType: s.type ?? ("working" as const),
            targetRepsMin: s.reps?.[0] ?? null,
            targetRepsMax: s.reps?.[1] ?? null,
            targetRir: s.type === "warmup" ? null : s.rir === undefined ? 2 : s.rir,
            targetPercent1rm: s.pct ?? null,
            targetDurationSec: s.durationSec ?? null,
          })),
        );
      }
    }
  }
  return { programId, pde };
}

/** n working sets of a fixed or ranged prescription. */
export const sets = (n: number, reps: [number, number], rir = 2): SetSpec[] => Array.from({ length: n }, () => ({ reps, rir }));

/* ------------------------------------------------------------------ */
/* Users and sessions                                                  */
/* ------------------------------------------------------------------ */

export async function newUser(email: string, units: "metric" | "imperial" = "metric") {
  const { registerUser } = await import("@/server/services/auth-service");
  const { saveOnboarding } = await import("@/server/services/profile");
  const u = await registerUser({ email, password: "correct horse battery", name: email.split("@")[0], timezone: "UTC" });
  await saveOnboarding(u.id, { goal: "get_stronger", experience: "intermediate", daysPerWeek: 3, equipment: ["barbell", "dumbbell"], location: "commercial_gym", units, bodyweight: null, heightCm: null });
  return u;
}

/** Start a program slot at 17:00 on `date`, accept every set (with overrides), finish at 17:45. */
export async function runSession(
  userId: string,
  enrollmentId: string,
  week: number,
  day: number,
  date: string,
  plan: (slug: string) => LogPlan = () => ({ startKg: 60 }),
) {
  const W = await import("@/server/services/workouts");
  const workoutId = crypto.randomUUID();
  const started = await W.startWorkout(userId, { workoutId, kind: "program", enrollmentId, weekNumber: week, dayNumber: day }, { now: at(date, "17:00") });
  if (started !== workoutId) throw new Error(`another workout is live: ${started}`);
  const state = (await W.getWorkoutState(userId, workoutId))!;
  const ops = acceptAll(workoutId, state.exercises, at(date, "17:00"), plan);
  const res = await W.applyOps(userId, ops);
  if (res.rejected.length) throw new Error(`ops rejected: ${JSON.stringify(res.rejected)}`);
  const summary = await W.finishWorkout(userId, workoutId, { now: at(date, "17:45") });
  return { workoutId, state, summary, ops };
}

/* ------------------------------------------------------------------ */
/* Data integrity sweep                                                */
/* ------------------------------------------------------------------ */

/**
 * Whole-database invariants, run at the end of every QA suite: no orphans, consistent
 * ownership, no live rows under deleted parents, no record pointing at deleted data.
 * Returns a list of violations (empty when clean) so the assertion message names them.
 */
export async function integrityViolations(): Promise<string[]> {
  const { db } = await import("@/server/db");
  const S = await import("@/server/db/schema");
  const { eq, isNull, sql, and, isNotNull } = await import("drizzle-orm");
  const out: string[] = [];
  const count = async (label: string, q: Promise<unknown[]>) => {
    const rows = await q;
    if (rows.length) out.push(`${label}: ${rows.length}`);
  };
  await count(
    "workout_exercises without a workout",
    db.select({ id: S.workoutExercises.id }).from(S.workoutExercises).leftJoin(S.workouts, eq(S.workouts.id, S.workoutExercises.workoutId)).where(isNull(S.workouts.id)),
  );
  await count(
    "workout_sets without a workout_exercise",
    db.select({ id: S.workoutSets.id }).from(S.workoutSets).leftJoin(S.workoutExercises, eq(S.workoutExercises.id, S.workoutSets.workoutExerciseId)).where(isNull(S.workoutExercises.id)),
  );
  await count(
    "sets whose owner / exercise disagree with their workout or workout_exercise",
    db
      .select({ id: S.workoutSets.id })
      .from(S.workoutSets)
      .innerJoin(S.workoutExercises, eq(S.workoutExercises.id, S.workoutSets.workoutExerciseId))
      .innerJoin(S.workouts, eq(S.workouts.id, S.workoutSets.workoutId))
      .where(
        sql`${S.workoutSets.userId} <> ${S.workoutExercises.userId} or ${S.workoutSets.userId} <> ${S.workouts.userId} or ${S.workoutSets.exerciseId} <> ${S.workoutExercises.exerciseId} or ${S.workoutSets.workoutId} <> ${S.workoutExercises.workoutId}`,
      ),
  );
  await count(
    "workout_exercises whose owner differs from the workout",
    db.select({ id: S.workoutExercises.id }).from(S.workoutExercises).innerJoin(S.workouts, eq(S.workouts.id, S.workoutExercises.workoutId)).where(sql`${S.workoutExercises.userId} <> ${S.workouts.userId}`),
  );
  await count(
    "live sets under a deleted workout_exercise",
    db
      .select({ id: S.workoutSets.id })
      .from(S.workoutSets)
      .innerJoin(S.workoutExercises, eq(S.workoutExercises.id, S.workoutSets.workoutExerciseId))
      .where(and(isNull(S.workoutSets.deletedAt), isNotNull(S.workoutExercises.deletedAt))),
  );
  const parent = S.workoutSets;
  await count(
    "live child sets whose parent set is deleted",
    db
      .select({ id: sql<string>`c.id` })
      .from(sql`${S.workoutSets} as c`)
      .innerJoin(parent, sql`${parent.id} = c.parent_set_id`)
      .where(sql`c.deleted_at is null and ${parent.deletedAt} is not null`),
  );
  await count(
    "personal_records pointing at a deleted or missing workout",
    db
      .select({ id: S.personalRecords.id })
      .from(S.personalRecords)
      .leftJoin(S.workouts, eq(S.workouts.id, S.personalRecords.workoutId))
      .where(and(isNotNull(S.personalRecords.workoutId), sql`(${S.workouts.id} is null or ${S.workouts.deletedAt} is not null or ${S.workouts.status} <> 'completed')`)),
  );
  await count(
    "personal_records pointing at a deleted or missing set",
    db
      .select({ id: S.personalRecords.id })
      .from(S.personalRecords)
      .leftJoin(S.workoutSets, eq(S.workoutSets.id, S.personalRecords.setId))
      .where(and(isNotNull(S.personalRecords.setId), sql`(${S.workoutSets.id} is null or ${S.workoutSets.deletedAt} is not null or ${S.workoutSets.userId} <> ${S.personalRecords.userId})`)),
  );
  await count(
    "personal_records whose exercise disagrees with the set they cite",
    db
      .select({ id: S.personalRecords.id })
      .from(S.personalRecords)
      .innerJoin(S.workoutSets, eq(S.workoutSets.id, S.personalRecords.setId))
      .where(sql`${S.workoutSets.exerciseId} <> ${S.personalRecords.exerciseId}`),
  );
  await count(
    "duplicate personal_records per (workout, exercise, kind)",
    db
      .select({ n: sql<number>`count(*)` })
      .from(S.personalRecords)
      .where(isNotNull(S.personalRecords.workoutId))
      .groupBy(S.personalRecords.workoutId, S.personalRecords.exerciseId, S.personalRecords.kind)
      .having(sql`count(*) > 1`),
  );
  await count(
    "users with more than one live workout",
    db
      .select({ n: sql<number>`count(*)` })
      .from(S.workouts)
      .where(and(eq(S.workouts.status, "in_progress"), isNull(S.workouts.deletedAt)))
      .groupBy(S.workouts.userId)
      .having(sql`count(*) > 1`),
  );
  await count(
    "completed workouts whose stored totals disagree with their live sets",
    db
      .select({ id: S.workouts.id })
      .from(S.workouts)
      .where(
        and(
          eq(S.workouts.status, "completed"),
          isNull(S.workouts.deletedAt),
          sql`abs(coalesce(${S.workouts.totalVolumeKg}, 0) - (select coalesce(sum(case when s.set_type <> 'warmup' and s.is_completed = 1 then coalesce(s.weight_kg, 0) * coalesce(s.reps, 0) else 0 end), 0) from workout_sets s where s.workout_id = ${S.workouts.id} and s.deleted_at is null)) > 0.001`,
        ),
      ),
  );
  await count(
    "completed workouts with completed_at before started_at or missing",
    db.select({ id: S.workouts.id }).from(S.workouts).where(and(eq(S.workouts.status, "completed"), sql`(${S.workouts.completedAt} is null or ${S.workouts.completedAt} < ${S.workouts.startedAt})`)),
  );
  await count(
    "completed sets without a completion time",
    db.select({ id: S.workoutSets.id }).from(S.workoutSets).where(and(eq(S.workoutSets.isCompleted, true), isNull(S.workoutSets.completedAt))),
  );
  return out;
}

/* ------------------------------------------------------------------ */
/* Simulated clock + logging helpers                                   */
/* ------------------------------------------------------------------ */

/** Point the server clock at a simulated instant (ISO date + HH:MM, UTC). */
export function setClock(date: string, hhmm = "08:00") {
  process.env.DATUM_TEST_NOW = `${date}T${hhmm}:00Z`;
}
export function clearClock() {
  delete process.env.DATUM_TEST_NOW;
}
export const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00Z`);

export type LogPlan = {
  /** Load to use when the server has no recommendation (first exposure), kg. */
  startKg?: number;
  /** Override reps for every working set (default: the pre-filled target). */
  reps?: number | ((set: SetState, index: number) => number);
  rir?: number | null;
  weightKg?: number | ((set: SetState) => number | null);
  /** Measured work: the seconds held, metres carried or calories burned per set (defaults: the target, else 45 s / 40 m / 12 cal). */
  durationSec?: number;
  distanceM?: number;
  calories?: number;
};

/**
 * Build set.upsert ops that "accept the recommendation": every pre-filled set is completed
 * with its suggested load and reps (or the plan's overrides), spaced two minutes apart.
 *
 * Non-weight work is sent the way the workout screen sends it (src/features/workout/set-row.tsx):
 * timed sets carry seconds only, carries metres only, machine work calories only. None of them
 * has a weight or a reps field on screen, so none is invented here unless the plan says so.
 */
export function acceptAll(
  workoutId: string,
  exercises: { id: string; exercise: { trackingType: string; slug: string }; sets: SetState[] }[],
  startTs: number,
  plan: (slug: string) => LogPlan = () => ({}),
): Extract<SyncOp, { type: "set.upsert" }>[] {
  const ops: Extract<SyncOp, { type: "set.upsert" }>[] = [];
  let t = startTs;
  for (const ex of exercises) {
    const p = plan(ex.exercise.slug);
    let working = 0;
    for (const s of ex.sets) {
      t += 120_000;
      const tracking = ex.exercise.trackingType;
      const measured = tracking === "duration" || tracking === "distance" || tracking === "calories";
      let weightKg = s.weightKg;
      if (typeof p.weightKg === "function") weightKg = p.weightKg(s);
      else if (p.weightKg != null) weightKg = p.weightKg;
      else if (weightKg == null && p.startKg != null && !measured && tracking !== "reps") weightKg = s.setType === "warmup" ? Math.round(p.startKg * 0.6 * 2) / 2 : p.startKg;
      let reps = s.reps ?? s.targetRepsMax ?? s.targetRepsMin ?? null;
      if (s.setType !== "warmup" && p.reps != null) reps = typeof p.reps === "function" ? p.reps(s, working) : p.reps;
      if (s.setType !== "warmup") working++;
      let rir: number | null = s.setType === "warmup" ? null : p.rir === undefined ? s.targetRir ?? 2 : p.rir;
      if (tracking === "bodyweight_reps") {
        // "BW" on screen: no added load unless the lifter types one.
        reps = reps ?? 10;
      }
      if (tracking === "reps") reps = reps ?? 10;
      let durationSec = s.durationSec;
      let distanceM = s.distanceM;
      let calories = s.calories;
      if (measured) {
        // The screen shows one field (sec / m / cal) and no effort for these.
        rir = null;
        if (p.reps == null) reps = s.reps;
        if (tracking === "duration") durationSec = p.durationSec ?? durationSec ?? 45;
        if (tracking === "distance") distanceM = p.distanceM ?? distanceM ?? 40;
        if (tracking === "calories") calories = p.calories ?? calories ?? 12;
      }
      ops.push({
        opId: id(),
        ts: t,
        type: "set.upsert",
        workoutId,
        workoutExerciseId: ex.id,
        set: { ...s, weightKg, reps, rir, durationSec, distanceM, calories, isCompleted: true, completedAt: t, clientUpdatedAt: t },
      });
    }
  }
  return ops;
}
