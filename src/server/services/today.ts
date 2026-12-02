/**
 * "What am I supposed to do today?" — assembles the home dashboard.
 */
import "server-only";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { activityEvents, bodyMetrics, programEnrollments, programs, workouts } from "@/server/db/schema";
import { addDays, dateInTz, startOfWeek, todayInTz } from "@/domain/dates";
import {
  buildSchedule,
  programCells,
  programProgress,
  resolveToday,
  weekOverview,
  type ProgramCell,
  weeklyStreak,
  type EnrollmentSchedule,
  type OverviewDay,
} from "@/domain/schedule";
import { HISTORY_DEPTH, incrementFor, percentRecommendation, recommend, type Recommendation } from "@/domain/progression";
import { getSettings, type ResolvedSettings } from "./settings";
import { currentBests, recentExposures } from "./exercise-history";
import { dayNamesForProgram, findDay, loadDays, prescriptionFor, type LoadedDay } from "./program-content";
import { completedSlots, getActiveWorkoutId } from "./workouts";
import { now } from "@/server/clock";

export type ActiveEnrollment = {
  enrollment: typeof programEnrollments.$inferSelect;
  program: typeof programs.$inferSelect;
  schedule: EnrollmentSchedule;
  completed: Set<string>;
};

export async function getActiveEnrollment(userId: string, settings?: ResolvedSettings): Promise<ActiveEnrollment | null> {
  const s = settings ?? (await getSettings(userId));
  const row = (
    await db
      .select({ enrollment: programEnrollments, program: programs })
      .from(programEnrollments)
      .innerJoin(programs, eq(programs.id, programEnrollments.programId))
      .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.status, "active")))
      .orderBy(desc(programEnrollments.createdAt))
      .limit(1)
  )[0];
  if (!row) return null;
  const schedule = buildSchedule({
    startDate: row.enrollment.startDate,
    trainingWeekdays: row.enrollment.trainingWeekdays,
    durationWeeks: row.program.durationWeeks,
    weekStartsOn: s.weekStartsOn,
  });
  return { ...row, schedule, completed: await completedSlots(userId, row.enrollment.id) };
}

/**
 * "Done today" means a session of the program was finished today (the latest one is the one shown).
 * When today's slot was done on an earlier day (ahead of schedule) and nothing was done today,
 * today is a rest day with the next session previewed (S-34). Null when nothing was finished today.
 */
export async function sessionDoneToday(userId: string, enrollmentId: string, settings: ResolvedSettings, nowMs: number): Promise<{ id: string; name: string } | null> {
  const today = todayInTz(settings.timezone, new Date(nowMs));
  const recentDone = await db
    .select({ id: workouts.id, name: workouts.name, completedAt: workouts.completedAt, startedAt: workouts.startedAt })
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        eq(workouts.enrollmentId, enrollmentId),
        eq(workouts.status, "completed"),
        isNull(workouts.deletedAt),
        gte(workouts.completedAt, new Date(nowMs - 2 * 86_400_000)),
      ),
    )
    .orderBy(desc(workouts.completedAt));
  const row = recentDone.find((w) => dateInTz((w.completedAt ?? w.startedAt).getTime(), settings.timezone) === today);
  return row ? { id: row.id, name: row.name } : null;
}

/** The kind the home and the Programs page agree on: `done_today` only when a session was finished today. */
export async function todayKindFor(userId: string, enrollmentId: string, settings: ResolvedSettings, nowMs: number, resolved: ReturnType<typeof resolveToday>) {
  if (resolved.kind !== "done_today") return resolved.kind;
  return (await sessionDoneToday(userId, enrollmentId, settings, nowMs)) ? "done_today" : "rest";
}

export type PlannedExercise = LoadedDay["exercises"][number] & {
  recommendation: Recommendation | null;
  previousTop: { weightKg: number | null; reps: number | null } | null;
  prescription: ReturnType<typeof prescriptionFor>;
};

/**
 * The session the home screen shows for a resolved day: today's slot (or the make-up), and on a
 * rest day, before the program starts or once today is done, the next open session instead.
 * Every screen that needs "the session the lifter is looking at" goes through this so they agree.
 */
export function sessionToShow(resolved: ReturnType<typeof resolveToday>) {
  return resolved.kind === "done_today" || resolved.kind === "rest" || resolved.kind === "not_started" ? resolved.next : resolved.slot;
}

/** The lift the home hero leads with: the first loaded (weight + reps) exercise of the session shown. */
export type HeroLift = {
  name: string;
  slug: string;
  /** The load the engine suggests; null until a load is known (first exposure without an e1RM). */
  recommendation: { weightKg: number; reps: number } | null;
  /** Top working set of the last real exposure (date in the user's calendar). */
  previousTop: { weightKg: number; reps: number; date: string } | null;
};

export type TodayData = {
  settings: ResolvedSettings;
  today: string;
  activeWorkoutId: string | null;
  enrollment: { id: string; programName: string; programSlug: string; durationWeeks: number; daysPerWeek: number } | null;
  kind: ReturnType<typeof resolveToday>["kind"] | "no_program";
  day:
    | (Omit<LoadedDay, "exercises"> & {
        date: string;
        exercises: PlannedExercise[];
        completedWorkoutId: string | null;
        /** Working sets planned for the session (warm-ups excluded). `estimatedMinutes` comes with the day. */
        setCount: number;
      })
    | null;
  /** Follows `day`: on a rest day or once today is done it describes the previewed next session. */
  heroLift: HeroLift | null;
  nextUp: { name: string; date: string; weekNumber: number; dayNumber: number } | null;
  /** Today's finished session, when the plan for today is already done. */
  doneToday: { id: string; name: string } | null;
  week: (OverviewDay & { name: string | null })[];
  progress: ReturnType<typeof programProgress> | null;
  /** The program grid, week-major: the same cells the Programs hero draws (one source, see `programCells`). */
  cells: ProgramCell[];
  snapshot: {
    bodyweightKg: number | null;
    bodyweightDeltaKg: number | null;
    workoutsCompleted: number;
    weeklyDone: number;
    weeklyPlanned: number;
    volume7dKg: number;
    prs30d: number;
    streakWeeks: number;
  };
  activity: (typeof activityEvents.$inferSelect)[];
};

export async function getToday(userId: string): Promise<TodayData> {
  const settings = await getSettings(userId);
  const nowMs = await now();
  const today = todayInTz(settings.timezone, new Date(nowMs));
  const [active, activeWorkoutId] = await Promise.all([getActiveEnrollment(userId, settings), getActiveWorkoutId(userId)]);

  let kind: TodayData["kind"] = "no_program";
  let day: TodayData["day"] = null;
  let heroLift: TodayData["heroLift"] = null;
  let nextUp: TodayData["nextUp"] = null;
  let week: TodayData["week"] = [];
  let progress: TodayData["progress"] = null;
  let doneToday: TodayData["doneToday"] = null;

  // A program finished in the last two weeks still owns the home screen: the lifter is told it
  // is complete and asked to pick the next one, instead of looking like they never enrolled.
  const justFinished = active
    ? null
    : (
        await db
          .select({ enrollment: programEnrollments, program: programs })
          .from(programEnrollments)
          .innerJoin(programs, eq(programs.id, programEnrollments.programId))
          .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.status, "completed"), gte(programEnrollments.completedAt, new Date((await now()) - 14 * 86_400_000))))
          .orderBy(desc(programEnrollments.completedAt))
          .limit(1)
      )[0] ?? null;
  if (justFinished) kind = "program_complete";

  if (active) {
    const { schedule, completed, program, enrollment } = active;
    const resolved = resolveToday(schedule, program.daysPerWeek, today, completed);
    kind = resolved.kind;
    progress = programProgress(schedule, program.daysPerWeek, today, completed);
    const names = await dayNamesForProgram(program.id);
    const nameOf = (w: number, d: number) => names.find((n) => n.weekNumber === w && n.dayNumber === d)?.name ?? null;
    week = weekOverview(schedule, today, completed).map((d) => ({
      ...d,
      name: d.dayNumber != null && d.inProgram ? nameOf(d.weekNumber, d.dayNumber) : null,
    }));
    if (resolved.next) {
      nextUp = { ...resolved.next, name: nameOf(resolved.next.weekNumber, resolved.next.dayNumber) ?? `Day ${resolved.next.dayNumber}` };
    }
    // Show today's slot; on a rest day or once today is done, preview the next session.
    const target = sessionToShow(resolved);
    if (resolved.kind === "done_today" && resolved.slot) {
      doneToday = await sessionDoneToday(userId, enrollment.id, settings, nowMs);
      if (!doneToday) kind = "rest";
    }
    if (target) {
      const dayId = await findDay(program.id, target.weekNumber, target.dayNumber);
      const loaded = dayId ? (await loadDays([dayId])).get(dayId) : null;
      if (loaded) {
        const exIds = loaded.exercises.map((e) => e.exercise.id);
        const [history, bests] = await Promise.all([recentExposures(userId, exIds, HISTORY_DEPTH), currentBests(userId, exIds)]);
        const doneRow = (
          await db
            .select({ id: workouts.id })
            .from(workouts)
            .where(
              and(
                eq(workouts.userId, userId),
                eq(workouts.enrollmentId, enrollment.id),
                eq(workouts.weekNumber, target.weekNumber),
                eq(workouts.dayNumber, target.dayNumber),
                eq(workouts.status, "completed"),
                isNull(workouts.deletedAt),
              ),
            )
            .limit(1)
        )[0];
        day = {
          ...loaded,
          date: target.date,
          completedWorkoutId: doneRow?.id ?? null,
          setCount: loaded.exercises.reduce((a, e) => a + e.sets.filter((s) => s.setType !== "warmup").length, 0),
          exercises: loaded.exercises.map((e) => {
            const prescription = prescriptionFor(e.sets);
            const hist = history.get(e.exercise.id) ?? [];
            const pctRec =
              e.exercise.trackingType === "weight_reps"
                ? percentRecommendation(
                    e.sets,
                    bests.get(e.exercise.id)?.est_1rm ?? null,
                    { units: settings.units, increment: incrementFor(e.exercise, settings.progressionPrefs) },
                    hist,
                  )
                : null;
            const rec =
              pctRec ??
              (e.exercise.trackingType === "weight_reps" && prescription
                ? recommend(
                    prescription,
                    hist,
                    {
                      units: settings.units,
                      increment: incrementFor(e.exercise, settings.progressionPrefs),
                      style: settings.progressionPrefs.style,
                      formula: settings.oneRmFormula,
                      stallExposures: 3,
                      deloadPercent: 10,
                    },
                    bests.get(e.exercise.id)?.est_1rm ?? null,
                  )
                : null);
            const last = hist
              .find((e) => e.sets.some((x) => x.completed))
              ?.sets.filter((x) => x.completed && x.setType !== "warmup")
              .sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0))[0];
            const previousTop = rec?.previous ?? (last ? { weightKg: last.weightKg, reps: last.reps } : null);
            return { ...e, prescription, recommendation: rec, previousTop };
          }),
        };
        const hero = day.exercises.find((e) => e.exercise.trackingType === "weight_reps" && e.recommendation);
        if (hero) {
          const rec = hero.recommendation!;
          // `rec.previous` is the top set of the exposure the engine judged (the latest real one, or
          // on a rotating rep scheme the latest at today's rep target) and carries that session's date.
          const prev = rec.previous;
          heroLift = {
            name: hero.exercise.name,
            slug: hero.exercise.slug,
            recommendation: rec.weightKg != null ? { weightKg: rec.weightKg, reps: rec.reps } : null,
            previousTop: prev && prev.weightKg != null && prev.reps != null ? { weightKg: prev.weightKg, reps: prev.reps, date: dateInTz(prev.date, settings.timezone) } : null,
          };
        }
      }
    }
  }

  // Progress snapshot
  const weekStart = startOfWeek(today, settings.weekStartsOn);
  // Same clock as `today`, so the snapshot windows follow the simulated day in tests.
  const since30 = nowMs - 30 * 86_400_000;
  const since7 = nowMs - 7 * 86_400_000;
  const [allDone, bw, prs, recent] = await Promise.all([
    db
      .select({ startedAt: workouts.startedAt, completedAt: workouts.completedAt, vol: workouts.totalVolumeKg })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt))),
    db
      .select({ date: bodyMetrics.date, weightKg: bodyMetrics.weightKg })
      .from(bodyMetrics)
      .where(and(eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt), sql`${bodyMetrics.weightKg} is not null`))
      .orderBy(desc(bodyMetrics.date))
      .limit(60),
    db
      .select({ n: sql<number>`coalesce(sum(${workouts.prCount}), 0)` })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt), gte(workouts.completedAt, new Date(since30)))),
    db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.userId, userId))
      .orderBy(desc(activityEvents.occurredAt))
      .limit(8),
  ]);

  const dates = allDone.map((w) => dateInTz((w.completedAt ?? w.startedAt).getTime(), settings.timezone));
  const latestBw = bw[0]?.weightKg ?? null;
  const monthAgo = addDays(today, -30);
  const older = bw.find((b) => b.date <= monthAgo) ?? bw[bw.length - 1];
  const weeklyDone = dates.filter((d) => d >= weekStart).length;
  const weeklyPlanned = active
    ? week.filter((d) => d.dayNumber != null && d.inProgram).length || active.program.daysPerWeek
    : 0;

  return {
    settings,
    today,
    activeWorkoutId,
    enrollment: (active ?? justFinished)
      ? {
          id: (active ?? justFinished)!.enrollment.id,
          programName: (active ?? justFinished)!.program.name,
          programSlug: (active ?? justFinished)!.program.slug,
          durationWeeks: (active ?? justFinished)!.program.durationWeeks,
          daysPerWeek: (active ?? justFinished)!.program.daysPerWeek,
        }
      : null,
    kind,
    day,
    heroLift,
    nextUp,
    doneToday,
    week,
    progress,
    cells: active ? programCells(active.program.durationWeeks, active.program.daysPerWeek, active.completed, sessionToShow(resolveToday(active.schedule, active.program.daysPerWeek, today, active.completed))) : [],
    snapshot: {
      bodyweightKg: latestBw,
      bodyweightDeltaKg: latestBw != null && older?.weightKg != null && older !== bw[0] ? latestBw - older.weightKg : null,
      workoutsCompleted: allDone.length,
      weeklyDone,
      weeklyPlanned,
      volume7dKg: allDone.filter((w) => (w.completedAt ?? w.startedAt).getTime() >= since7).reduce((a, w) => a + (w.vol ?? 0), 0),
      prs30d: Number(prs[0]?.n ?? 0),
      streakWeeks: weeklyStreak(dates, today, settings.weekStartsOn),
    },
    activity: recent,
  };
}
