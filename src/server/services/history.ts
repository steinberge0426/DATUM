/**
 * Training history: completed workouts, calendar, program enrollments and per-exercise
 * logs. Every query is scoped by userId.
 *
 * Exercise joins deliberately do not filter on visibility or deletedAt: a custom exercise
 * the user deleted later must still show its name in past workouts.
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { exercises, personalRecords, programEnrollments, programs, workoutExercises, workoutSets, workouts } from "@/server/db/schema";
import { addDays, dateInTz, parseISODate, type ISODate } from "@/domain/dates";
import { estimateOneRm, type OneRmFormula } from "@/domain/one-rm";
import { RECORD_LABELS, type RecordKind } from "@/domain/records";

const completedBy = (userId: string) => and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt));

/** When a workout "happened" for calendar purposes. */
const doneAt = (w: { completedAt: Date | null; startedAt: Date }) => (w.completedAt ?? w.startedAt).getTime();

/* ------------------------------------------------------------------ */
/* Workout list + calendar                                             */
/* ------------------------------------------------------------------ */

export type WorkoutListItem = {
  id: string;
  name: string;
  at: number;
  date: ISODate;
  durationSec: number | null;
  volumeKg: number;
  sets: number;
  prCount: number;
  muscleGroups: string[];
  programName: string | null;
  weekNumber: number | null;
  dayNumber: number | null;
};

async function enrollmentIdsForProgram(userId: string, programId: string) {
  const rows = await db
    .select({ id: programEnrollments.id })
    .from(programEnrollments)
    .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.programId, programId)));
  return rows.map((r) => r.id);
}

export async function listWorkouts(userId: string, opts: { timezone: string; programId?: string | null; limit: number }): Promise<{ items: WorkoutListItem[]; hasMore: boolean }> {
  let enrollmentFilter: string[] | null = null;
  if (opts.programId) {
    enrollmentFilter = await enrollmentIdsForProgram(userId, opts.programId);
    if (!enrollmentFilter.length) return { items: [], hasMore: false };
  }
  const rows = await db
    .select({ w: workouts, programName: programs.name })
    .from(workouts)
    .leftJoin(programEnrollments, and(eq(programEnrollments.id, workouts.enrollmentId), eq(programEnrollments.userId, userId)))
    .leftJoin(programs, eq(programs.id, programEnrollments.programId))
    .where(and(completedBy(userId), enrollmentFilter ? inArray(workouts.enrollmentId, enrollmentFilter) : undefined))
    .orderBy(desc(sql`coalesce(${workouts.completedAt}, ${workouts.startedAt})`))
    .limit(opts.limit + 1);
  const items = rows.slice(0, opts.limit).map(({ w, programName }) => ({
    id: w.id,
    name: w.name,
    at: doneAt(w),
    date: dateInTz(doneAt(w), opts.timezone),
    durationSec: w.durationSec,
    volumeKg: w.totalVolumeKg ?? 0,
    sets: w.totalSets ?? 0,
    prCount: w.prCount ?? 0,
    muscleGroups: (w.muscleGroups as string[] | null) ?? [],
    programName,
    weekNumber: w.weekNumber,
    dayNumber: w.dayNumber,
  }));
  return { items, hasMore: rows.length > opts.limit };
}

export type CalendarDay = {
  date: ISODate;
  workouts: { id: string; name: string }[];
};

/** Completed workouts in a calendar month (YYYY-MM), keyed by local date. */
/** Finished workouts per local month ("2026-11" → 16) for the month headings of the journal. */
export async function workoutCountsByMonth(userId: string, opts: { timezone: string; programId?: string | null }): Promise<Map<string, number>> {
  let enrollmentFilter: string[] | null = null;
  if (opts.programId) {
    enrollmentFilter = await enrollmentIdsForProgram(userId, opts.programId);
    if (!enrollmentFilter.length) return new Map();
  }
  const rows = await db
    .select({
      startedAt: workouts.startedAt,
      completedAt: workouts.completedAt,
    })
    .from(workouts)
    .where(and(completedBy(userId), enrollmentFilter ? inArray(workouts.enrollmentId, enrollmentFilter) : undefined));
  const counts = new Map<string, number>();
  for (const w of rows) {
    const month = dateInTz(doneAt(w), opts.timezone).slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

export async function workoutsInMonth(userId: string, month: string, opts: { timezone: string; programId?: string | null }): Promise<Map<ISODate, { id: string; name: string }[]>> {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  // Pad by two days either side: a workout's local date can differ from its UTC date.
  const from = parseISODate(addDays(first, -2));
  const to = parseISODate(addDays(next, 2));
  let enrollmentFilter: string[] | null = null;
  if (opts.programId) {
    enrollmentFilter = await enrollmentIdsForProgram(userId, opts.programId);
    if (!enrollmentFilter.length) return new Map();
  }
  const rows = await db
    .select({
      id: workouts.id,
      name: workouts.name,
      startedAt: workouts.startedAt,
      completedAt: workouts.completedAt,
    })
    .from(workouts)
    .where(and(completedBy(userId), gte(workouts.startedAt, from), lt(workouts.startedAt, to), enrollmentFilter ? inArray(workouts.enrollmentId, enrollmentFilter) : undefined))
    .orderBy(asc(workouts.startedAt));
  const out = new Map<ISODate, { id: string; name: string }[]>();
  for (const r of rows) {
    const d = dateInTz(doneAt(r), opts.timezone);
    if (!d.startsWith(month)) continue;
    const list = out.get(d) ?? [];
    list.push({ id: r.id, name: r.name });
    out.set(d, list);
  }
  return out;
}

/** Programs the user has followed, for the history filter. */
export async function programFilterOptions(userId: string) {
  const rows = await db
    .selectDistinct({ id: programs.id, name: programs.name })
    .from(programEnrollments)
    .innerJoin(programs, eq(programs.id, programEnrollments.programId))
    .where(eq(programEnrollments.userId, userId))
    .orderBy(asc(programs.name));
  return rows;
}

export type EnrollmentHistoryItem = {
  id: string;
  programName: string;
  programSlug: string;
  status: "active" | "completed" | "paused" | "abandoned";
  startDate: ISODate;
  completedAt: number | null;
  sessionsDone: number;
  sessionsTotal: number;
  percent: number;
};

/** Every enrollment (including paused) with completion, newest first. */
export async function enrollmentHistory(userId: string): Promise<EnrollmentHistoryItem[]> {
  const rows = await db
    .select({ e: programEnrollments, p: programs })
    .from(programEnrollments)
    .innerJoin(programs, eq(programs.id, programEnrollments.programId))
    .where(eq(programEnrollments.userId, userId))
    .orderBy(desc(programEnrollments.createdAt));
  if (!rows.length) return [];
  const counts = await db
    .select({
      enrollmentId: workouts.enrollmentId,
      n: sql<number>`count(distinct ${workouts.weekNumber} || ':' || ${workouts.dayNumber})`,
    })
    .from(workouts)
    .where(
      and(
        completedBy(userId),
        inArray(
          workouts.enrollmentId,
          rows.map((r) => r.e.id),
        ),
        isNotNull(workouts.weekNumber),
        isNotNull(workouts.dayNumber),
      ),
    )
    .groupBy(workouts.enrollmentId);
  const byId = new Map(counts.map((c) => [c.enrollmentId, Number(c.n)]));
  return rows.map(({ e, p }) => {
    const total = p.durationWeeks * p.daysPerWeek;
    const done = Math.min(byId.get(e.id) ?? 0, total);
    return {
      id: e.id,
      programName: p.name,
      programSlug: p.slug,
      status: e.status,
      startDate: e.startDate,
      completedAt: e.completedAt?.getTime() ?? null,
      sessionsDone: done,
      sessionsTotal: total,
      percent: total ? Math.round((done / total) * 100) : 0,
    };
  });
}

/* ------------------------------------------------------------------ */
/* One workout                                                         */
/* ------------------------------------------------------------------ */

export type DetailSet = {
  id: string;
  position: number;
  setType: string;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  rpe: number | null;
  durationSec: number | null;
  distanceM: number | null;
  calories: number | null;
  note: string | null;
  isPr: boolean;
};

export type DetailExercise = {
  id: string;
  exercise: {
    id: string;
    slug: string;
    name: string;
    trackingType: string;
    deleted: boolean;
  };
  originalExercise: { name: string; slug: string } | null;
  substitutionReason: string | null;
  groupKey: string | null;
  notes: string | null;
  status: string;
  sets: DetailSet[];
  skippedSets: number;
  volumeKg: number;
};

export type HeadlineRecord = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  exerciseSlug: string;
  exerciseDeleted: boolean;
  kind: RecordKind;
  label: string;
  value: number;
  previousValue: number | null;
  weightKg: number | null;
  reps: number | null;
  setId: string | null;
  achievedAt: number;
  workoutId: string | null;
};

const HEADLINE: RecordKind[] = ["est_1rm", "max_weight", "max_reps"];

/**
 * The records worth showing as "PRs": improvements over a previous best (not first-time
 * baselines), headline kinds only, at most one per exercise per workout. Same rule as the
 * workout summary, so counts match `workouts.prCount`.
 */
export function headlineRecords<
  T extends {
    workoutId: string | null;
    exerciseId: string;
    kind: RecordKind;
    previousValue: number | null;
  },
>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    if (r.previousValue == null || !HEADLINE.includes(r.kind)) continue;
    const key = `${r.workoutId}:${r.exerciseId}`;
    const cur = best.get(key);
    if (!cur || HEADLINE.indexOf(r.kind) < HEADLINE.indexOf(cur.kind)) best.set(key, r);
  }
  return [...best.values()];
}

export async function workoutDetail(userId: string, workoutId: string) {
  const w = (
    await db
      .select({
        w: workouts,
        programName: programs.name,
        programSlug: programs.slug,
      })
      .from(workouts)
      .leftJoin(programEnrollments, and(eq(programEnrollments.id, workouts.enrollmentId), eq(programEnrollments.userId, userId)))
      .leftJoin(programs, eq(programs.id, programEnrollments.programId))
      .where(and(eq(workouts.id, workoutId), completedBy(userId)))
      .limit(1)
  )[0];
  if (!w) return null;

  const [wes, sets, prRows] = await Promise.all([
    db
      .select({ we: workoutExercises, ex: exercises })
      .from(workoutExercises)
      .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
      .where(and(eq(workoutExercises.workoutId, workoutId), eq(workoutExercises.userId, userId), isNull(workoutExercises.deletedAt)))
      .orderBy(asc(workoutExercises.position)),
    db
      .select()
      .from(workoutSets)
      .where(and(eq(workoutSets.workoutId, workoutId), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)))
      .orderBy(asc(workoutSets.position)),
    db
      .select({
        pr: personalRecords,
        name: exercises.name,
        slug: exercises.slug,
        deletedAt: exercises.deletedAt,
      })
      .from(personalRecords)
      .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId))
      .where(and(eq(personalRecords.workoutId, workoutId), eq(personalRecords.userId, userId))),
  ]);

  const originalIds = [...new Set(wes.map((r) => r.we.originalExerciseId).filter((x): x is string => !!x))];
  const originals = originalIds.length
    ? await db
        .select({
          id: exercises.id,
          name: exercises.name,
          slug: exercises.slug,
        })
        .from(exercises)
        .where(inArray(exercises.id, originalIds))
    : [];
  const originalById = new Map(originals.map((o) => [o.id, o]));

  const records: HeadlineRecord[] = headlineRecords(
    prRows.map((r) => ({
      ...r.pr,
      name: r.name,
      slug: r.slug,
      exDeletedAt: r.deletedAt,
    })),
  ).map((r) => ({
    id: r.id,
    exerciseId: r.exerciseId,
    exerciseName: r.name,
    exerciseSlug: r.slug,
    exerciseDeleted: r.exDeletedAt != null,
    kind: r.kind,
    label: RECORD_LABELS[r.kind],
    value: r.value,
    previousValue: r.previousValue,
    weightKg: r.weightKg,
    reps: r.reps,
    setId: r.setId,
    achievedAt: r.achievedAt.getTime(),
    workoutId: r.workoutId,
  }));
  const prSetIds = new Set(records.map((r) => r.setId).filter(Boolean));

  const exercisesOut: DetailExercise[] = wes.map(({ we, ex }) => {
    const mine = sets.filter((s) => s.workoutExerciseId === we.id);
    const done = mine.filter((s) => s.isCompleted);
    const original = we.originalExerciseId ? originalById.get(we.originalExerciseId) : null;
    return {
      id: we.id,
      exercise: {
        id: ex.id,
        slug: ex.slug,
        name: ex.name,
        trackingType: ex.trackingType,
        deleted: ex.deletedAt != null,
      },
      originalExercise: original ? { name: original.name, slug: original.slug } : null,
      substitutionReason: we.substitutionReason,
      groupKey: we.groupKey,
      notes: we.notes,
      status: we.status,
      skippedSets: mine.length - done.length,
      volumeKg: done.reduce((a, s) => a + (s.setType === "warmup" ? 0 : (s.weightKg ?? 0) * (s.reps ?? 0)), 0),
      sets: done.map((s) => ({
        id: s.id,
        position: s.position,
        setType: s.setType,
        weightKg: s.weightKg,
        reps: s.reps,
        rir: s.rir,
        rpe: s.rpe,
        durationSec: s.durationSec,
        distanceM: s.distanceM,
        calories: s.calories,
        note: s.note,
        isPr: prSetIds.has(s.id),
      })),
    };
  });

  return {
    workout: {
      id: w.w.id,
      name: w.w.name,
      startedAt: w.w.startedAt.getTime(),
      completedAt: w.w.completedAt?.getTime() ?? null,
      durationSec: w.w.durationSec,
      volumeKg: w.w.totalVolumeKg ?? 0,
      sets: w.w.totalSets ?? 0,
      reps: w.w.totalReps ?? 0,
      prCount: w.w.prCount ?? 0,
      muscleGroups: (w.w.muscleGroups as string[] | null) ?? [],
      notes: w.w.notes,
      weekNumber: w.w.weekNumber,
      dayNumber: w.w.dayNumber,
      programName: w.programName,
      programSlug: w.programSlug,
    },
    exercises: exercisesOut,
    records,
  };
}

export type WorkoutDetail = NonNullable<Awaited<ReturnType<typeof workoutDetail>>>;

/* ------------------------------------------------------------------ */
/* Per-exercise log                                                    */
/* ------------------------------------------------------------------ */

export type ExerciseLogSession = {
  workoutId: string;
  workoutName: string;
  at: number;
  sets: {
    setType: string;
    weightKg: number | null;
    reps: number | null;
    rir: number | null;
    durationSec: number | null;
    distanceM: number | null;
    calories: number | null;
  }[];
  bestE1rmKg: number | null;
  topWeightKg: number | null;
  topReps: number | null;
  volumeKg: number;
  maxReps: number | null;
  bestDurationSec: number | null;
  totalDistanceM: number | null;
  totalCalories: number | null;
};

/**
 * Every completed session of one exercise (newest first). e1RM is recomputed with the
 * user's chosen formula so charts stay consistent if they change it.
 */
export async function exerciseLog(userId: string, exerciseId: string, formula: OneRmFormula, limit = 200): Promise<ExerciseLogSession[]> {
  const rows = await db
    .select({
      workoutId: workouts.id,
      workoutName: workouts.name,
      startedAt: workouts.startedAt,
      completedAt: workouts.completedAt,
      s: workoutSets,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .where(and(eq(workoutSets.userId, userId), eq(workoutSets.exerciseId, exerciseId), eq(workoutSets.isCompleted, true), isNull(workoutSets.deletedAt), completedBy(userId)))
    .orderBy(desc(workouts.startedAt), asc(workoutSets.position));
  const map = new Map<string, ExerciseLogSession>();
  for (const r of rows) {
    let sess = map.get(r.workoutId);
    if (!sess) {
      if (map.size >= limit) continue;
      sess = {
        workoutId: r.workoutId,
        workoutName: r.workoutName,
        at: doneAt(r),
        sets: [],
        bestE1rmKg: null,
        topWeightKg: null,
        topReps: null,
        volumeKg: 0,
        maxReps: null,
        bestDurationSec: null,
        totalDistanceM: null,
        totalCalories: null,
      };
      map.set(r.workoutId, sess);
    }
    const s = r.s;
    sess.sets.push({
      setType: s.setType,
      weightKg: s.weightKg,
      reps: s.reps,
      rir: s.rir,
      durationSec: s.durationSec,
      distanceM: s.distanceM,
      calories: s.calories,
    });
    if (s.setType === "warmup") continue;
    sess.volumeKg += (s.weightKg ?? 0) * (s.reps ?? 0);
    if (s.reps != null && (sess.maxReps == null || s.reps > sess.maxReps)) sess.maxReps = s.reps;
    if (s.durationSec != null && (sess.bestDurationSec == null || s.durationSec > sess.bestDurationSec)) sess.bestDurationSec = s.durationSec;
    if (s.distanceM != null) sess.totalDistanceM = (sess.totalDistanceM ?? 0) + s.distanceM;
    if (s.calories != null) sess.totalCalories = (sess.totalCalories ?? 0) + s.calories;
    const e1rm = estimateOneRm(s.weightKg, s.reps, formula);
    if (e1rm != null && (sess.bestE1rmKg == null || e1rm > sess.bestE1rmKg)) sess.bestE1rmKg = e1rm;
    if (s.weightKg != null && s.weightKg > 0) {
      if (sess.topWeightKg == null || s.weightKg > sess.topWeightKg || (s.weightKg === sess.topWeightKg && (s.reps ?? 0) > (sess.topReps ?? 0))) {
        sess.topWeightKg = s.weightKg;
        sess.topReps = s.reps;
      }
    }
  }
  return [...map.values()];
}
