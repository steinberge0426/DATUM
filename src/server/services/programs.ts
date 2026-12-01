/** Program catalogue + enrollment. Catalogue reads only return published programs. */
import "server-only";
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { activityEvents, coaches, programDays, programEnrollments, programWeeks, programs } from "@/server/db/schema";
import { todayInTz } from "@/domain/dates";
import { buildSchedule } from "@/domain/schedule";
import { newId } from "@/server/auth/tokens";
import { getSettings } from "./settings";
import { loadDays } from "./program-content";
import { nowDate } from "@/server/clock";

export type ProgramFilters = {
  goal?: string;
  difficulty?: string;
  daysPerWeek?: number;
  equipment?: string;
  maxWeeks?: number;
  q?: string;
};

export async function listPrograms(filters: ProgramFilters = {}) {
  const rows = await db
    .select({ program: programs, coach: coaches })
    .from(programs)
    .leftJoin(coaches, eq(coaches.id, programs.coachId))
    .where(and(eq(programs.status, "published"), isNull(programs.deletedAt)))
    .orderBy(asc(programs.name));
  return rows.filter(({ program: p }) => {
    if (filters.goal && p.goal !== filters.goal) return false;
    if (filters.difficulty && p.difficulty !== filters.difficulty) return false;
    if (filters.daysPerWeek && p.daysPerWeek !== filters.daysPerWeek) return false;
    if (filters.maxWeeks && p.durationWeeks > filters.maxWeeks) return false;
    if (filters.equipment === "minimal" && !(p.equipment ?? []).every((e) => ["dumbbell", "bodyweight", "bench", "bands", "pullup_bar", "kettlebell"].includes(e))) return false;
    if (filters.equipment && filters.equipment !== "minimal" && !(p.equipment ?? []).includes(filters.equipment as never)) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      if (!`${p.name} ${p.tagline ?? ""} ${p.description ?? ""}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

export async function getProgramDetail(slug: string, opts: { includeDrafts?: boolean } = {}) {
  const row = (
    await db
      .select({ program: programs, coach: coaches })
      .from(programs)
      .leftJoin(coaches, eq(coaches.id, programs.coachId))
      .where(and(eq(programs.slug, slug), isNull(programs.deletedAt), opts.includeDrafts ? undefined : eq(programs.status, "published")))
      .limit(1)
  )[0];
  if (!row) return null;
  const weeks = await db.select().from(programWeeks).where(eq(programWeeks.programId, row.program.id)).orderBy(asc(programWeeks.weekNumber));
  const days = await db
    .select()
    .from(programDays)
    .where(eq(programDays.programId, row.program.id))
    .orderBy(asc(programDays.dayNumber));
  return { ...row, weeks: weeks.map((w) => ({ ...w, days: days.filter((d) => d.weekId === w.id) })) };
}

export async function getProgramWeekDetail(programId: string, weekNumber: number) {
  const week = (await db.select().from(programWeeks).where(and(eq(programWeeks.programId, programId), eq(programWeeks.weekNumber, weekNumber))).limit(1))[0];
  if (!week) return null;
  const days = await db.select({ id: programDays.id }).from(programDays).where(eq(programDays.weekId, week.id));
  const loaded = await loadDays(days.map((d) => d.id));
  return { week, days: [...loaded.values()].sort((a, b) => a.dayNumber - b.dayNumber) };
}

export async function enroll(
  userId: string,
  programId: string,
  input: { trainingWeekdays?: number[]; startDate?: string } = {},
) {
  const program = (
    await db
      .select()
      .from(programs)
      .where(and(eq(programs.id, programId), eq(programs.status, "published"), isNull(programs.deletedAt)))
      .limit(1)
  )[0];
  if (!program) throw new Error("Program not found.");
  const settings = await getSettings(userId);
  const startDate = input.startDate ?? todayInTz(settings.timezone, await nowDate());
  let weekdays = (input.trainingWeekdays ?? program.defaultWeekdays).filter((d) => d >= 1 && d <= 7);
  weekdays = [...new Set(weekdays)];
  if (weekdays.length !== program.daysPerWeek) weekdays = program.defaultWeekdays;

  const id = newId();
  await db.transaction(async (tx) => {
    await tx
      .update(programEnrollments)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.status, "active"), ne(programEnrollments.programId, programId)));
    await tx
      .update(programEnrollments)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(and(eq(programEnrollments.userId, userId), eq(programEnrollments.status, "active"), eq(programEnrollments.programId, programId)));
    await tx.insert(programEnrollments).values({
      id,
      userId,
      programId,
      startDate,
      weekOneStart: buildSchedule({ startDate, trainingWeekdays: weekdays, durationWeeks: program.durationWeeks, weekStartsOn: settings.weekStartsOn }).weekOneStart,
      trainingWeekdays: weekdays,
      status: "active",
    });
    await tx.insert(activityEvents).values({
      id: newId(),
      userId,
      kind: "program_started",
      title: `Started ${program.name}`,
      detail: `${program.durationWeeks} weeks · ${program.daysPerWeek} days a week`,
      href: `/programs/${program.slug}`,
      occurredAt: new Date(),
    });
  });
  return id;
}

/** Abandon a running enrollment. Returns false when there is no such running enrollment of this user's. */
export async function leaveProgram(userId: string, enrollmentId: string): Promise<boolean> {
  // Only a running enrollment can be abandoned; a finished one keeps its "completed" record.
  const rows = await db
    .update(programEnrollments)
    .set({ status: "abandoned", updatedAt: new Date() })
    .where(and(eq(programEnrollments.id, enrollmentId), eq(programEnrollments.userId, userId), inArray(programEnrollments.status, ["active", "paused"])))
    .returning({ id: programEnrollments.id });
  return rows.length > 0;
}

export async function userEnrollments(userId: string) {
  return db
    .select({ enrollment: programEnrollments, program: programs })
    .from(programEnrollments)
    .innerJoin(programs, eq(programs.id, programEnrollments.programId))
    .where(and(eq(programEnrollments.userId, userId), inArray(programEnrollments.status, ["active", "completed", "abandoned"])))
    .orderBy(asc(programEnrollments.createdAt));
}

/** Simple recommendation used by onboarding. */
export function scoreProgram(
  p: { goal: string; difficulty: string; daysPerWeek: number; equipment: string[]; location: string },
  answers: { goal?: string | null; experience?: string | null; daysPerWeek?: number | null; equipment?: string[] | null; location?: string | null },
) {
  let score = 0;
  if (answers.goal && p.goal === answers.goal) score += 5;
  if (answers.goal === "lose_fat" && p.goal === "general_fitness") score += 2;
  if (answers.goal === "athletic" && p.goal === "get_stronger") score += 1;
  const order = ["beginner", "intermediate", "advanced"];
  if (answers.experience) {
    const diff = Math.abs(order.indexOf(p.difficulty) - order.indexOf(answers.experience));
    score += diff === 0 ? 4 : diff === 1 ? 1 : -3;
  }
  if (answers.daysPerWeek) score += Math.max(0, 4 - Math.abs(p.daysPerWeek - answers.daysPerWeek) * 2);
  if (answers.equipment?.length) {
    const missing = p.equipment.filter((e) => e !== "bodyweight" && !answers.equipment!.includes(e)).length;
    score -= missing * 3;
  }
  if (answers.location && answers.location !== "commercial_gym" && p.location === "commercial_gym") score -= 2;
  return score;
}
