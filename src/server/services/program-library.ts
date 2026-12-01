/**
 * Program library reads for the catalogue, the program page and onboarding recommendations.
 * Builds on programs.ts (catalogue + enrollment) without changing it.
 */
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles, programEnrollments, programs, type Equipment } from "@/server/db/schema";
import { todayInTz } from "@/domain/dates";
import { programProgress } from "@/domain/schedule";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { getProgramDetail, getProgramWeekDetail, listPrograms, scoreProgram } from "./programs";
import { getActiveEnrollment } from "./today";
import { getSettings } from "./settings";
import { prescriptionFor } from "./program-content";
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

export async function libraryPrograms(filters: LibraryFilters) {
  const rows = await listPrograms({
    goal: filters.goal,
    difficulty: filters.level,
    daysPerWeek: filters.days,
    maxWeeks: filters.maxWeeks,
    equipment: filters.equipment === "minimal" ? "minimal" : undefined,
  });
  return filters.equipment === "full" ? rows.filter((r) => !isMinimalProgram(r.program.equipment)) : rows;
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
  const today = todayInTz(settings.timezone, await nowDate());
  const active = await getActiveEnrollment(userId, settings);
  const enrolledHere = active?.program.id === detail.program.id;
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
    progress: enrolledHere && active ? programProgress(active.schedule, active.program.daysPerWeek, today, active.completed) : null,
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
