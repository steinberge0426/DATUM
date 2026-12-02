/**
 * Progress analytics: strength, volume, consistency, body, and personal records.
 * Buckets use the same rules as the home dashboard (local date of completion, the
 * user's week start) so numbers agree across screens. Every query is scoped by userId.
 */
import "server-only";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { exercises, personalRecords, workoutSets, workouts } from "@/server/db/schema";
import { addDays, dateInTz, formatDateLabel, parseISODate, startOfWeek, todayInTz, type ISODate } from "@/domain/dates";
import { programProgress, weeklyStreak } from "@/domain/schedule";
import { MUSCLE_FAMILY } from "@/domain/summary";
import { RECORD_LABELS, type RecordKind } from "@/domain/records";
import { recentMonths, recentWeekStarts, sumByMonth, sumByWeek } from "@/domain/trends";
import { getSettings, type ResolvedSettings } from "./settings";
import { getActiveEnrollment } from "./today";
import { exerciseLog, headlineRecords } from "./history";
import { now, nowDate } from "@/server/clock";

const completedBy = (userId: string) => and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt));

/* ------------------------------------------------------------------ */
/* Strength                                                            */
/* ------------------------------------------------------------------ */

export type TrainedLift = {
  id: string;
  slug: string;
  name: string;
  sessions: number;
  maxKg: number;
  lastAt: number;
  barbell: boolean;
};

/** Loaded lifts the user has logged: barbell lifts first, heaviest first. */
export async function trainedLifts(userId: string): Promise<TrainedLift[]> {
  const rows = await db
    .select({
      id: exercises.id,
      slug: exercises.slug,
      name: exercises.name,
      equipment: exercises.equipment,
      sessions: sql<number>`count(distinct ${workoutSets.workoutId})`,
      maxKg: sql<number>`max(${workoutSets.weightKg})`,
      lastAt: sql<number>`max(${workouts.startedAt})`,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(
      and(
        eq(workoutSets.userId, userId),
        eq(workoutSets.isCompleted, true),
        isNull(workoutSets.deletedAt),
        sql`${workoutSets.weightKg} > 0`,
        sql`${workoutSets.reps} > 0`,
        sql`${workoutSets.setType} <> 'warmup'`,
        inArray(exercises.trackingType, ["weight_reps", "bodyweight_reps"]),
        // Deleted custom exercises have no page to link to; their sets stay in history.
        isNull(exercises.deletedAt),
        completedBy(userId),
      ),
    )
    .groupBy(exercises.id, exercises.slug, exercises.name, exercises.equipment);
  // The barbell lifts lead the picker (the numbers a lifter tracks), heaviest first; accessories follow.
  return rows
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      sessions: Number(r.sessions),
      maxKg: Number(r.maxKg),
      lastAt: Number(r.lastAt),
      barbell: r.equipment === "barbell",
    }))
    .sort((a, b) => Number(b.barbell) - Number(a.barbell) || b.maxKg - a.maxKg || b.sessions - a.sessions || b.lastAt - a.lastAt || a.name.localeCompare(b.name));
}

export async function strengthSeries(userId: string, exerciseId: string, settings: ResolvedSettings) {
  const all = await exerciseLog(userId, exerciseId, settings.oneRmFormula);
  const sessions = all.filter((s) => s.bestE1rmKg != null);
  const chronological = [...sessions].reverse();
  // One row per workout that trained the lift (newest first), including sessions with no e1RM
  // (bodyweight or unloaded sets). `at` is the local calendar date of the workout.
  const rows = all.map((s) => ({
    at: dateInTz(s.at, settings.timezone),
    e1rmKg: s.bestE1rmKg,
    topKg: s.topWeightKg,
    topReps: s.topReps,
  }));
  const e1rm = chronological.map((s) => ({ x: s.at, y: s.bestE1rmKg! }));
  const top = chronological.filter((s) => s.topWeightKg != null).map((s) => ({ x: s.at, y: s.topWeightKg! }));
  const current = sessions[0] ?? null;
  const best = sessions.reduce<number | null>((m, s) => (m == null || s.bestE1rmKg! > m ? s.bestE1rmKg! : m), null);
  // Change vs the best e1RM from sessions more than ~4 weeks before the latest one.
  const ref = current ? sessions.find((s) => s.at <= current.at - 28 * 86_400_000) : null;
  return {
    e1rm,
    top,
    currentE1rmKg: current?.bestE1rmKg ?? null,
    currentTop: current ? { weightKg: current.topWeightKg, reps: current.topReps, at: current.at } : null,
    bestE1rmKg: best,
    changeKg: current && ref ? current.bestE1rmKg! - ref.bestE1rmKg! : null,
    sessions: sessions.length,
    rows,
  };
}

/* ------------------------------------------------------------------ */
/* Volume, consistency, program                                        */
/* ------------------------------------------------------------------ */

const shortDate = (d: ISODate) => formatDateLabel(d, { month: "short", day: "numeric" });
const monthLabel = (m: string, opts: Intl.DateTimeFormatOptions) => formatDateLabel(`${m}-01`, opts);

export async function progressOverview(userId: string) {
  const settings = await getSettings(userId);
  const tz = settings.timezone;
  const wso = settings.weekStartsOn;
  const today = todayInTz(tz, await nowDate());
  const weeks = recentWeekStarts(today, wso, 12);
  const months = recentMonths(today, 6);
  const thisWeek = weeks[weeks.length - 1];
  const lastWeek = weeks[weeks.length - 2];

  const [done, active] = await Promise.all([
    db
      .select({
        startedAt: workouts.startedAt,
        completedAt: workouts.completedAt,
        vol: workouts.totalVolumeKg,
        sets: workouts.totalSets,
      })
      .from(workouts)
      .where(completedBy(userId)),
    getActiveEnrollment(userId, settings),
  ]);

  const dated = done.map((w) => ({
    date: dateInTz((w.completedAt ?? w.startedAt).getTime(), tz),
    vol: w.vol ?? 0,
    sets: w.sets ?? 0,
  }));

  const weeklyVolume = sumByWeek(
    dated.map((d) => ({ date: d.date, value: d.vol })),
    weeks,
    wso,
  );
  const weeklyCount = sumByWeek(
    dated.map((d) => ({ date: d.date, value: 1 })),
    weeks,
    wso,
  );
  const monthlyVolume = sumByMonth(
    dated.map((d) => ({ date: d.date, value: d.vol })),
    months,
  );
  const monthlyCount = sumByMonth(
    dated.map((d) => ({ date: d.date, value: 1 })),
    months,
  );
  const monthlySets = sumByMonth(
    dated.map((d) => ({ date: d.date, value: d.sets })),
    months,
  );

  // Working sets per muscle family, this week vs last.
  const since = parseISODate(addDays(lastWeek, -2));
  const setRows = await db
    .select({
      startedAt: workouts.startedAt,
      completedAt: workouts.completedAt,
      primary: exercises.primaryMuscles,
      secondary: exercises.secondaryMuscles,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSets.userId, userId), eq(workoutSets.isCompleted, true), isNull(workoutSets.deletedAt), sql`${workoutSets.setType} <> 'warmup'`, gte(workouts.startedAt, since), completedBy(userId)));
  const famThis = new Map<string, number>();
  const famLast = new Map<string, number>();
  let setsThis = 0;
  let setsLast = 0;
  for (const r of setRows) {
    const wk = startOfWeek(dateInTz((r.completedAt ?? r.startedAt).getTime(), tz), wso);
    const target = wk === thisWeek ? famThis : wk === lastWeek ? famLast : null;
    if (!target) continue;
    if (target === famThis) setsThis++;
    else setsLast++;
    // "Fractional" counting (Pelland et al.): a set counts 1 for the muscles it targets and
    // 0.5 for muscles it trains indirectly — the method that best predicts growth.
    const primaryFams = new Set((r.primary ?? []).map((m) => MUSCLE_FAMILY[m] ?? m));
    for (const fam of primaryFams) target.set(fam, (target.get(fam) ?? 0) + 1);
    for (const fam of new Set((r.secondary ?? []).map((m) => MUSCLE_FAMILY[m] ?? m))) {
      if (!primaryFams.has(fam)) target.set(fam, (target.get(fam) ?? 0) + 0.5);
    }
  }
  const families = [...new Set([...famThis.keys(), ...famLast.keys()])].sort((a, b) => (famThis.get(b) ?? 0) - (famThis.get(a) ?? 0) || (famLast.get(b) ?? 0) - (famLast.get(a) ?? 0) || a.localeCompare(b));

  const program = active
    ? (() => {
        const p = programProgress(active.schedule, active.program.daysPerWeek, today, active.completed);
        return {
          name: active.program.name,
          slug: active.program.slug,
          percent: p.percent,
          completed: p.completed,
          total: p.total,
          currentWeek: p.currentWeek,
          durationWeeks: active.program.durationWeeks,
          missed: p.weeks.reduce((a, w) => a + w.missed, 0),
        };
      })()
    : null;

  const dates = dated.map((d) => d.date);
  const trainedWeeks = weeklyCount.filter((n) => n > 0).length;
  return {
    settings,
    today,
    totalWorkouts: done.length,
    /** The 12-week range the weekly series covers: first week start through today. */
    window: { from: weeks[0], to: today },
    weeklyVolume: weeks.map((w, i) => ({
      key: w,
      label: shortDate(w),
      sub: `Week of ${shortDate(w)}`,
      value: weeklyVolume[i],
      workouts: weeklyCount[i],
    })),
    weeklyCount: weeks.map((w, i) => ({
      key: w,
      label: shortDate(w),
      sub: `Week of ${shortDate(w)}`,
      value: weeklyCount[i],
    })),
    monthly: months.map((m, i) => ({
      key: m,
      label: monthLabel(m, { month: "short" }),
      longLabel: monthLabel(m, { month: "long", year: "numeric" }),
      volumeKg: monthlyVolume[i],
      workouts: monthlyCount[i],
      sets: monthlySets[i],
    })),
    muscleSets: {
      thisWeek: families.map((f) => ({
        key: f,
        label: f,
        value: famThis.get(f) ?? 0,
      })),
      lastWeek: families.map((f) => ({
        key: f,
        label: f,
        value: famLast.get(f) ?? 0,
      })),
      totalThis: setsThis,
      totalLast: setsLast,
    },
    consistency: {
      streakWeeks: weeklyStreak(dates, today, wso),
      thisWeek: weeklyCount[weeklyCount.length - 1],
      avgPerWeek: weeklyCount.reduce((a, b) => a + b, 0) / weeks.length,
      trainedWeeks,
      weeks: weeks.length,
    },
    program,
  };
}

/* ------------------------------------------------------------------ */
/* Personal records                                                    */
/* ------------------------------------------------------------------ */

export type BestRecord = {
  value: number;
  weightKg: number | null;
  reps: number | null;
  achievedAt: number;
  workoutId: string | null;
};

export type ExerciseRecords = {
  exercise: {
    id: string;
    slug: string;
    name: string;
    trackingType: string;
    deleted: boolean;
  };
  est1rm: BestRecord | null;
  maxWeight: BestRecord | null;
  maxReps: BestRecord | null;
  bestSet: BestRecord | null;
  lastAchievedAt: number;
};

function bestOf(rows: (typeof personalRecords.$inferSelect)[], kind: RecordKind): BestRecord | null {
  let best: typeof personalRecords.$inferSelect | null = null;
  for (const r of rows) {
    if (r.kind !== kind) continue;
    if (!best || r.value > best.value || (r.value === best.value && r.achievedAt < best.achievedAt)) best = r;
  }
  return best
    ? {
        value: best.value,
        weightKg: best.weightKg,
        reps: best.reps,
        achievedAt: best.achievedAt.getTime(),
        workoutId: best.workoutId,
      }
    : null;
}

/** Current bests per exercise plus the timeline of improvements, newest first. */
export async function recordsOverview(userId: string, opts: { exerciseId?: string; timelineLimit?: number } = {}) {
  const rows = await db
    .select({
      pr: personalRecords,
      ex: {
        id: exercises.id,
        slug: exercises.slug,
        name: exercises.name,
        trackingType: exercises.trackingType,
        deletedAt: exercises.deletedAt,
      },
    })
    .from(personalRecords)
    .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId))
    .where(and(eq(personalRecords.userId, userId), opts.exerciseId ? eq(personalRecords.exerciseId, opts.exerciseId) : undefined))
    .orderBy(desc(personalRecords.achievedAt));

  const byExercise = new Map<
    string,
    {
      ex: ExerciseRecords["exercise"];
      rows: (typeof personalRecords.$inferSelect)[];
    }
  >();
  for (const r of rows) {
    const g = byExercise.get(r.ex.id) ?? {
      ex: {
        id: r.ex.id,
        slug: r.ex.slug,
        name: r.ex.name,
        trackingType: r.ex.trackingType,
        deleted: r.ex.deletedAt != null,
      },
      rows: [],
    };
    g.rows.push(r.pr);
    byExercise.set(r.ex.id, g);
  }
  const perExercise: ExerciseRecords[] = [...byExercise.values()]
    .map(({ ex, rows: rs }) => ({
      exercise: ex,
      est1rm: bestOf(rs, "est_1rm"),
      maxWeight: bestOf(rs, "max_weight"),
      maxReps: bestOf(rs, "max_reps"),
      bestSet: bestOf(rs, "best_set_volume"),
      lastAchievedAt: Math.max(...rs.map((r) => r.achievedAt.getTime())),
    }))
    .sort((a, b) => b.lastAchievedAt - a.lastAchievedAt);

  const exById = new Map([...byExercise.values()].map((g) => [g.ex.id, g.ex]));
  const timeline = headlineRecords(rows.map((r) => r.pr))
    .sort((a, b) => b.achievedAt.getTime() - a.achievedAt.getTime())
    .slice(0, opts.timelineLimit ?? 30)
    .map((r) => ({
      id: r.id,
      exercise: exById.get(r.exerciseId)!,
      kind: r.kind,
      label: RECORD_LABELS[r.kind],
      value: r.value,
      previousValue: r.previousValue,
      weightKg: r.weightKg,
      reps: r.reps,
      achievedAt: r.achievedAt.getTime(),
      workoutId: r.workoutId,
    }));

  const since90 = (await now()) - 90 * 86_400_000;
  const allHeadline = headlineRecords(rows.map((r) => r.pr));
  return {
    perExercise,
    timeline,
    totalPrs: allHeadline.length,
    prs90d: allHeadline.filter((r) => r.achievedAt.getTime() >= since90).length,
  };
}

export type RecordsOverview = Awaited<ReturnType<typeof recordsOverview>>;
