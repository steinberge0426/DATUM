/**
 * Program library reads for the catalogue, the program page and onboarding recommendations.
 * Builds on programs.ts (catalogue + enrollment) without changing it.
 */
import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles, programDays, programEnrollments, programs, programWeeks, type Equipment } from "@/server/db/schema";
import { todayInTz, weekdayName } from "@/domain/dates";
import { orderedTrainingDays, programCells, programProgress, resolveToday, type EnrollmentSchedule } from "@/domain/schedule";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL, relativeDayPhrase } from "@/lib/format";
import { getProgramDetail, getProgramWeekDetail, listPrograms, scoreProgram } from "./programs";
import { getActiveEnrollment, sessionToShow, todayKindFor } from "./today";
import { getSettings } from "./settings";
import { dayNamesForProgram, prescriptionFor } from "./program-content";
import { nowDate } from "@/server/clock";

/** Equipment you can own at home or find in any hotel gym. */
export const MINIMAL_EQUIPMENT: Equipment[] = ["dumbbell", "bodyweight", "bench", "bands", "pullup_bar", "kettlebell"];

export function isMinimalProgram(equipment: Equipment[] | null | undefined) {
  return (equipment ?? []).every((e) => MINIMAL_EQUIPMENT.includes(e));
}

export type LibraryFilters = {
  goal?: string;
  level?: string;
  days?: number;
  equipment?: "minimal" | "full";
  maxWeeks?: number;
};

export type LibraryWeek = { weekNumber: number; name: string | null; isDeload: boolean };

/** "Push — Bench focus" is listed as "Push": the part before the em dash is the day's name. */
export function shortDayName(name: string) {
  return name.split(" — ")[0].trim() || name;
}

/**
 * Catalogue rows with the week list and week-1 day names each card needs. The extra fields
 * sit on the row and on `program` (what ProgramCard receives), from two batched queries.
 */
export async function libraryPrograms(filters: LibraryFilters) {
  const listed = await listPrograms({
    goal: filters.goal,
    difficulty: filters.level,
    daysPerWeek: filters.days,
    maxWeeks: filters.maxWeeks,
    equipment: filters.equipment === "minimal" ? "minimal" : undefined,
  });
  const rows = filters.equipment === "full" ? listed.filter((r) => !isMinimalProgram(r.program.equipment)) : listed;
  const ids = rows.map((r) => r.program.id);
  const [weekRows, dayRows] = ids.length
    ? await Promise.all([
        db
          .select({ programId: programWeeks.programId, weekNumber: programWeeks.weekNumber, name: programWeeks.name, isDeload: programWeeks.isDeload })
          .from(programWeeks)
          .where(inArray(programWeeks.programId, ids))
          .orderBy(asc(programWeeks.weekNumber)),
        db
          .select({ programId: programDays.programId, dayNumber: programDays.dayNumber, name: programDays.name })
          .from(programDays)
          .innerJoin(programWeeks, eq(programWeeks.id, programDays.weekId))
          .where(and(inArray(programDays.programId, ids), eq(programWeeks.weekNumber, 1)))
          .orderBy(asc(programDays.dayNumber)),
      ])
    : [[], []];
  const weeksByProgram = new Map<string, LibraryWeek[]>();
  for (const w of weekRows) {
    const list = weeksByProgram.get(w.programId) ?? [];
    list.push({ weekNumber: w.weekNumber, name: w.name, isDeload: w.isDeload });
    weeksByProgram.set(w.programId, list);
  }
  const dayNamesByProgram = new Map<string, string[]>();
  for (const d of dayRows) {
    const list = dayNamesByProgram.get(d.programId) ?? [];
    list.push(shortDayName(d.name));
    dayNamesByProgram.set(d.programId, list);
  }
  return rows.map((r) => {
    const weeks = weeksByProgram.get(r.program.id) ?? [];
    const dayNames = dayNamesByProgram.get(r.program.id) ?? [];
    return { ...r, program: { ...r.program, weeks, dayNames }, weeks, dayNames };
  });
}

export type LibraryProgram = Awaited<ReturnType<typeof libraryPrograms>>[number];

/** Cell of the home hero's week × day grid. Missed and upcoming slots are both "later". */
export type HeroCell = "done" | "now" | "later";

export type ProgramHero = {
  name: string;
  slug: string;
  currentWeek: number;
  totalWeeks: number;
  done: number;
  total: number;
  /** Week-major: weeks × daysPerWeek, index = (weekNumber - 1) * daysPerWeek + (dayNumber - 1). */
  cells: HeroCell[];
  /** The session the home page shows (today's, the make-up, or the next one); null once nothing is left. */
  nextUp: { dayName: string; dayNumber: number; weekNumber: number; relativeDay: "today" | "tomorrow" | string } | null;
};

/** The active enrollment as the home hero shows it, resolved with the same "today" rule as getToday. */
export async function currentProgramHero(userId: string): Promise<ProgramHero | null> {
  const settings = await getSettings(userId);
  const active = await getActiveEnrollment(userId, settings);
  if (!active) return null;
  const today = todayInTz(settings.timezone, await nowDate());
  const { schedule, completed, program } = active;
  const progress = programProgress(schedule, program.daysPerWeek, today, completed);
  const target = sessionToShow(resolveToday(schedule, program.daysPerWeek, today, completed));
  const cells: HeroCell[] = programCells(program.durationWeeks, program.daysPerWeek, completed, target);
  let nextUp: ProgramHero["nextUp"] = null;
  if (target) {
    const names = await dayNamesForProgram(program.id);
    const name = names.find((n) => n.weekNumber === target.weekNumber && n.dayNumber === target.dayNumber)?.name;
    nextUp = {
      dayName: name ?? `Day ${target.dayNumber}`,
      dayNumber: target.dayNumber,
      weekNumber: target.weekNumber,
      relativeDay: relativeDayPhrase(target.date, today),
    };
  }
  return {
    name: program.name,
    slug: program.slug,
    currentWeek: progress.currentWeek,
    totalWeeks: program.durationWeeks,
    done: progress.completed,
    total: progress.total,
    cells,
    nextUp,
  };
}

/** Day number -> weekday name ("Monday") from the weekdays the lifter chose when enrolling. */
export function weekdayByDay(schedule: Pick<EnrollmentSchedule, "trainingWeekdays" | "weekStartsOn">): Record<number, string> {
  return Object.fromEntries(orderedTrainingDays(schedule).map((iso, i) => [i + 1, weekdayName(iso, true)]));
}

/** The user's current (active) enrollment, without schedule maths. */
export async function currentEnrollment(userId: string) {
  return (
    (
      await db
        .select({ enrollmentId: programEnrollments.id, programId: programs.id, slug: programs.slug, name: programs.name, startDate: programEnrollments.startDate })
        .from(programEnrollments)
        .innerJoin(programs, eq(programs.id, programEnrollments.programId))
        .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.status, "active")))
        .orderBy(desc(programEnrollments.createdAt))
        .limit(1)
    )[0] ?? null
  );
}

export async function programPage(userId: string, slug: string) {
  const detail = await getProgramDetail(slug);
  if (!detail) return null;
  const settings = await getSettings(userId);
  const nowMs = (await nowDate()).getTime();
  const today = todayInTz(settings.timezone, new Date(nowMs));
  const active = await getActiveEnrollment(userId, settings);
  const enrolledHere = active?.program.id === detail.program.id;
  const here = enrolledHere && active ? active : null;
  const progress = here ? programProgress(here.schedule, here.program.daysPerWeek, today, here.completed) : null;
  const resolved = here ? resolveToday(here.schedule, here.program.daysPerWeek, today, here.completed) : null;
  // The same "done today" rule as home (S-34): a slot done on an earlier day is not done today.
  const todayKind = here && resolved ? await todayKindFor(userId, here.enrollment.id, settings, nowMs, resolved) : null;
  return {
    ...detail,
    settings,
    today,
    active: active
      ? {
          enrollmentId: active.enrollment.id,
          programName: active.program.name,
          programSlug: active.program.slug,
          startDate: active.enrollment.startDate,
          trainingWeekdays: active.enrollment.trainingWeekdays,
        }
      : null,
    enrolledHere,
    progress,
    /**
     * Today's own slot (or the make-up offered today) with how today resolved, plus the weekday of
     * every day number. Null unless enrolled in this program; week/day null on a rest day, before
     * the program starts and after it ends. The next session lives in currentProgramHero().nextUp.
     */
    todaySlot:
      here && resolved
        ? {
            weekNumber: resolved.slot?.weekNumber ?? null,
            dayNumber: resolved.slot?.dayNumber ?? null,
            kind: todayKind ?? resolved.kind,
            weekdayByDay: weekdayByDay(here.schedule),
          }
        : null,
    /** The enrollment's current week in programWeek() shape; null unless enrolled in this program. */
    currentWeek: here && progress ? await programWeek(detail.program.id, progress.currentWeek) : null,
  };
}

/**
 * One week's days with exercises and a prescription summary per exercise.
 * Takes a program ID that the caller resolved from a published program (getProgramDetail).
 */
export async function programWeek(publishedProgramId: string, weekNumber: number) {
  const week = await getProgramWeekDetail(publishedProgramId, weekNumber);
  if (!week) return null;
  return {
    week: week.week,
    days: week.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => {
        const working = e.sets.filter((s) => s.setType !== "warmup");
        const rirs = working.map((s) => s.targetRir).filter((x): x is number => x != null);
        const rpes = working.map((s) => s.targetRpe).filter((x): x is number => x != null);
        return {
          ...e,
          prescription: prescriptionFor(e.sets),
          warmupSets: e.sets.length - working.length,
          targetRir: rirs.length ? Math.min(...rirs) : null,
          targetRpe: rpes.length ? Math.max(...rpes) : null,
        };
      }),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Onboarding recommendations                                          */
/* ------------------------------------------------------------------ */

type Answers = {
  goal: string | null;
  experience: string | null;
  daysPerWeek: number | null;
  equipment: Equipment[] | null;
  location: string | null;
};

function reasonsFor(p: typeof programs.$inferSelect, a: Answers): string[] {
  const out: string[] = [];
  if (a.goal && p.goal === a.goal) out.push(`Built for your goal: ${GOAL_LABEL[p.goal]?.toLowerCase()}.`);
  else if (a.goal === "lose_fat" && p.goal === "general_fitness") out.push("Full-body training that supports fat loss.");
  else if (a.goal === "athletic" && p.goal === "get_stronger") out.push("Builds the strength base athletic work depends on.");
  if (a.experience && p.difficulty === a.experience) out.push(`Pitched at your level (${LEVEL_LABEL[p.difficulty]?.toLowerCase()}).`);
  if (a.daysPerWeek) {
    if (p.daysPerWeek === a.daysPerWeek) out.push(`Matches the ${p.daysPerWeek} days a week you have.`);
    else out.push(`${p.daysPerWeek} days a week, ${p.daysPerWeek > a.daysPerWeek ? "more than" : "fewer than"} the ${a.daysPerWeek} you chose.`);
  }
  if (a.equipment?.length) {
    const missing = (p.equipment ?? []).filter((e) => e !== "bodyweight" && !a.equipment!.includes(e));
    if (!missing.length) out.push("Uses only equipment you have.");
    else out.push(`Also needs: ${missing.map((m) => EQUIPMENT_LABEL[m]?.toLowerCase() ?? m).join(", ")}.`);
  }
  out.push(`${p.durationWeeks} weeks from start to finish.`);
  return out;
}

export async function recommendPrograms(userId: string) {
  const profile = (await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1))[0];
  const answers: Answers = {
    goal: profile?.goal ?? null,
    experience: profile?.experience ?? null,
    daysPerWeek: profile?.daysPerWeek ?? null,
    equipment: profile?.equipment ?? null,
    location: profile?.location ?? null,
  };
  const rows = await listPrograms();
  const ranked = rows
    .map(({ program, coach }) => ({
      program,
      coach,
      score: scoreProgram({ ...program, equipment: program.equipment ?? [] }, answers),
      reasons: reasonsFor(program, answers),
    }))
    .sort((a, b) => b.score - a.score || a.program.name.localeCompare(b.program.name));
  return { answers, onboarded: profile?.onboardedAt != null, picks: ranked.slice(0, 3) };
}
