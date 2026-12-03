/**
 * Program authoring for the admin area. Every function here assumes the caller already
 * checked `requireAdmin()` (Server Actions) or `route(..., { admin: true })` (APIs).
 *
 * Invariants kept by this module
 * - Week numbers are 1..n per program and `programs.durationWeeks` equals n.
 * - Day numbers are 1..n per week; exercise positions and set numbers are 1..n.
 * - Grouped exercises (supersets etc.) are adjacent and share one groupKey + groupType;
 *   group letters run A, B, C in day order; a lone member falls back to straight sets.
 * - A published (or followed) program stays publishable: an edit that would break the
 *   publish rules is rolled back. A program people follow keeps its schedule shape
 *   (weeks and days per week are frozen).
 * - Row IDs are kept stable on copy/apply so in-progress workouts keep their prescription.
 */
import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import {
  coaches,
  exercises,
  programDayExercises,
  programDays,
  programDaySets,
  programEnrollments,
  programs,
  programWeeks,
  uploads,
  users,
  type TechniqueConfig,
  type TrackingType,
} from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { slugify } from "./exercises";
import { AdminError, isUuid, releaseUploadUrl } from "./admin-common";

export { AdminError, isUuid };
import {
  EQUIPMENT,
  GOALS,
  GROUP_TYPES,
  LEVELS,
  LOCATIONS,
  SET_TYPES,
  TECHNIQUES,
} from "@/features/admin/options";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type ProgramRow = typeof programs.$inferSelect;
type PdeRow = typeof programDayExercises.$inferSelect;
type SetRow = typeof programDaySets.$inferSelect;
type DayRow = typeof programDays.$inferSelect;


/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((v) => (v ? v : null))
    .nullable()
    .optional();

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(80, "Keep the slug under 80 characters.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens.");

const weekdays = z
  .array(z.number().int().min(1).max(7))
  .transform((a) => [...new Set(a)].sort((x, y) => x - y));

export const programMetaSchema = z
  .object({
    name: z.string().trim().min(1, "Give the program a name.").max(80),
    slug: z.union([slugSchema, z.literal("")]).optional(),
    tagline: optText(140),
    description: optText(4000),
    basedOn: optText(160),
    goal: z.enum(GOALS),
    difficulty: z.enum(LEVELS),
    daysPerWeek: z.number().int().min(1, "At least 1 day a week.").max(7, "At most 7 days a week."),
    defaultWeekdays: weekdays,
    equipment: z.array(z.enum(EQUIPMENT)).max(EQUIPMENT.length).transform((a) => [...new Set(a)]),
    location: z.enum(LOCATIONS),
    coachId: z.string().refine(isUuid, "Pick a coach.").nullable().optional(),
    accent: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #E8C547.")
      .transform((v) => v.toUpperCase())
      .nullable()
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.defaultWeekdays.length !== v.daysPerWeek) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultWeekdays"],
        message: `Pick exactly ${v.daysPerWeek} training ${v.daysPerWeek === 1 ? "day" : "days"} (${v.defaultWeekdays.length} selected).`,
      });
    }
  });
export type ProgramMetaInput = z.input<typeof programMetaSchema>;

export const createProgramSchema = z.object({
  meta: programMetaSchema,
  durationWeeks: z.number().int().min(1, "At least 1 week.").max(52, "At most 52 weeks."),
});

const nullableInt = (min: number, max: number) => z.number().int().min(min).max(max).nullable();
const nullableNum = (min: number, max: number) => z.number().min(min).max(max).nullable();

export const weekPatchSchema = z.object({
  name: optText(60),
  notes: optText(1000),
  isDeload: z.boolean().optional(),
});

export const dayPatchSchema = z.object({
  name: z.string().trim().min(1, "Give the day a name.").max(80).optional(),
  focus: optText(120),
  notes: optText(1000),
  estimatedMinutes: nullableInt(5, 300).optional(),
});

export const techniqueConfigSchema = z
  .object({
    drops: z.number().int().min(1).max(6).optional(),
    dropPercent: z.number().min(5).max(60).optional(),
    miniSets: z.number().int().min(1).max(10).optional(),
    miniReps: z.number().int().min(1).max(30).optional(),
    intraRestSec: z.number().int().min(0).max(120).optional(),
    holdSec: z.number().int().min(1).max(300).optional(),
  })
  .strict();

export const exercisePatchSchema = z.object({
  restSec: nullableInt(0, 900).optional(),
  tempo: z
    .string()
    .trim()
    .max(16)
    .regex(/^$|^[0-9xX]{1,2}(-[0-9xX]{1,2}){2,3}$/, "Write tempo as 3-1-1-0 (eccentric-pause-concentric-pause).")
    .transform((v) => (v ? v.toUpperCase() : null))
    .nullable()
    .optional(),
  technique: z.enum(TECHNIQUES).optional(),
  techniqueConfig: techniqueConfigSchema.nullable().optional(),
  notes: optText(500),
  groupType: z.enum(GROUP_TYPES).optional(),
});

export const setPatchSchema = z
  .object({
    setType: z.enum(SET_TYPES).optional(),
    targetRepsMin: nullableInt(0, 100).optional(),
    targetRepsMax: nullableInt(0, 100).optional(),
    targetRir: nullableNum(0, 10).optional(),
    targetRpe: nullableNum(1, 10).optional(),
    targetPercent1rm: nullableNum(1, 120).optional(),
    targetDurationSec: nullableInt(1, 7200).optional(),
    targetDistanceM: nullableNum(1, 100000).optional(),
    restSec: nullableInt(0, 900).optional(),
  })
  .strict();

/* ------------------------------------------------------------------ */
/* Read models                                                         */
/* ------------------------------------------------------------------ */

export type BuilderSet = Omit<SetRow, "dayExerciseId">;
export type BuilderExercise = {
  id: string;
  position: number;
  groupKey: string | null;
  groupType: PdeRow["groupType"];
  restSec: number | null;
  tempo: string | null;
  technique: PdeRow["technique"];
  techniqueConfig: TechniqueConfig | null;
  notes: string | null;
  exercise: { id: string; name: string; slug: string; trackingType: TrackingType; equipment: string; isAvailable: boolean };
  sets: BuilderSet[];
};
export type BuilderDay = {
  id: string;
  dayNumber: number;
  name: string;
  focus: string | null;
  notes: string | null;
  estimatedMinutes: number | null;
  exercises: BuilderExercise[];
};
export type BuilderWeekSummary = {
  id: string;
  weekNumber: number;
  name: string | null;
  notes: string | null;
  isDeload: boolean;
  dayCount: number;
  exerciseCount: number;
};
export type ValidationIssue = { weekNumber?: number; dayNumber?: number; message: string };

export type BuilderProgram = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  basedOn: string | null;
  goal: ProgramRow["goal"];
  difficulty: ProgramRow["difficulty"];
  durationWeeks: number;
  daysPerWeek: number;
  defaultWeekdays: number[];
  equipment: ProgramRow["equipment"];
  location: ProgramRow["location"];
  coachId: string | null;
  imageUrl: string | null;
  accent: string | null;
  status: ProgramRow["status"];
  publishedAt: number | null;
  updatedAt: number;
};

export type BuilderData = {
  program: BuilderProgram;
  coaches: { id: string; name: string }[];
  weeks: BuilderWeekSummary[];
  week: (BuilderWeekSummary & { days: BuilderDay[] }) | null;
  followers: number;
  structureLocked: boolean;
  issues: ValidationIssue[];
};

function toBuilderProgram(p: ProgramRow): BuilderProgram {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    basedOn: p.basedOn,
    goal: p.goal,
    difficulty: p.difficulty,
    durationWeeks: p.durationWeeks,
    daysPerWeek: p.daysPerWeek,
    defaultWeekdays: p.defaultWeekdays ?? [],
    equipment: p.equipment ?? [],
    location: p.location,
    coachId: p.coachId,
    imageUrl: p.imageUrl,
    accent: p.accent,
    status: p.status,
    publishedAt: p.publishedAt ? p.publishedAt.getTime() : null,
    updatedAt: p.updatedAt.getTime(),
  };
}

/** Enrollments that depend on the program's schedule shape. */
async function followerCount(q: Tx | typeof db, programId: string) {
  const [{ n }] = await q
    .select({ n: count() })
    .from(programEnrollments)
    .where(and(eq(programEnrollments.programId, programId), inArray(programEnrollments.status, ["active", "paused"])));
  return n;
}

export async function adminOverview() {
  const statusRows = await db
    .select({ status: programs.status, n: count() })
    .from(programs)
    .where(isNull(programs.deletedAt))
    .groupBy(programs.status);
  const exRows = await db
    .select({ published: exercises.isPublished, n: count() })
    .from(exercises)
    .where(and(isNull(exercises.ownerUserId), isNull(exercises.deletedAt)))
    .groupBy(exercises.isPublished);
  const [{ n: userCount }] = await db.select({ n: count() }).from(users).where(isNull(users.deletedAt));
  const [{ n: activeEnrollments }] = await db
    .select({ n: count() })
    .from(programEnrollments)
    .where(eq(programEnrollments.status, "active"));
  const recent = await db
    .select({ id: programs.id, name: programs.name, status: programs.status, updatedAt: programs.updatedAt })
    .from(programs)
    .where(isNull(programs.deletedAt))
    .orderBy(desc(programs.updatedAt))
    .limit(5);
  const byStatus = (s: ProgramRow["status"]) => statusRows.find((r) => r.status === s)?.n ?? 0;
  return {
    programs: { published: byStatus("published"), draft: byStatus("draft"), archived: byStatus("archived") },
    exercises: {
      published: exRows.find((r) => r.published)?.n ?? 0,
      unpublished: exRows.find((r) => !r.published)?.n ?? 0,
    },
    users: userCount,
    activeEnrollments,
    recent: recent.map((r) => ({ ...r, updatedAt: r.updatedAt.getTime() })),
  };
}

export async function listAdminPrograms() {
  const rows = await db
    .select({ program: programs, coachName: coaches.name })
    .from(programs)
    .leftJoin(coaches, eq(coaches.id, programs.coachId))
    .where(isNull(programs.deletedAt))
    .orderBy(desc(programs.updatedAt));
  const ids = rows.map((r) => r.program.id);
  const enr = ids.length
    ? await db
        .select({ programId: programEnrollments.programId, n: count() })
        .from(programEnrollments)
        .where(and(inArray(programEnrollments.programId, ids), eq(programEnrollments.status, "active")))
        .groupBy(programEnrollments.programId)
    : [];
  return rows.map(({ program: p, coachName }) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    goal: p.goal,
    difficulty: p.difficulty,
    status: p.status,
    durationWeeks: p.durationWeeks,
    daysPerWeek: p.daysPerWeek,
    accent: p.accent,
    coachName,
    activeEnrollments: enr.find((e) => e.programId === p.id)?.n ?? 0,
    updatedAt: p.updatedAt.getTime(),
  }));
}

export async function listCoaches() {
  return db.select({ id: coaches.id, name: coaches.name }).from(coaches).orderBy(asc(coaches.name));
}

async function loadDayDetails(q: Tx | typeof db, dayRows: DayRow[]): Promise<BuilderDay[]> {
  if (!dayRows.length) return [];
  const pdes = await q
    .select({ pde: programDayExercises, ex: exercises })
    .from(programDayExercises)
    .innerJoin(exercises, eq(exercises.id, programDayExercises.exerciseId))
    .where(inArray(programDayExercises.dayId, dayRows.map((d) => d.id)))
    .orderBy(asc(programDayExercises.position));
  const sets = pdes.length
    ? await q
        .select()
        .from(programDaySets)
        .where(inArray(programDaySets.dayExerciseId, pdes.map((p) => p.pde.id)))
        .orderBy(asc(programDaySets.setNumber))
    : [];
  return [...dayRows]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((d) => ({
      id: d.id,
      dayNumber: d.dayNumber,
      name: d.name,
      focus: d.focus,
      notes: d.notes,
      estimatedMinutes: d.estimatedMinutes,
      exercises: pdes
        .filter((p) => p.pde.dayId === d.id)
        .map(({ pde, ex }) => ({
          id: pde.id,
          position: pde.position,
          groupKey: pde.groupKey,
          groupType: pde.groupType,
          restSec: pde.restSec,
          tempo: pde.tempo,
          technique: pde.technique,
          techniqueConfig: pde.techniqueConfig ?? null,
          notes: pde.notes,
          exercise: {
            id: ex.id,
            name: ex.name,
            slug: ex.slug,
            trackingType: ex.trackingType,
            equipment: ex.equipment,
            isAvailable: ex.deletedAt == null && ex.isPublished && ex.ownerUserId == null,
          },
          sets: sets
            .filter((s) => s.dayExerciseId === pde.id)
            .map((s) => ({
              id: s.id,
              setNumber: s.setNumber,
              setType: s.setType,
              targetRepsMin: s.targetRepsMin,
              targetRepsMax: s.targetRepsMax,
              targetRir: s.targetRir,
              targetRpe: s.targetRpe,
              targetPercent1rm: s.targetPercent1rm,
              targetDurationSec: s.targetDurationSec,
              targetDistanceM: s.targetDistanceM,
              restSec: s.restSec,
            })),
        })),
    }));
}

async function weekSummaries(q: Tx | typeof db, programId: string): Promise<BuilderWeekSummary[]> {
  const weeks = await q.select().from(programWeeks).where(eq(programWeeks.programId, programId)).orderBy(asc(programWeeks.weekNumber));
  const dayCounts = await q
    .select({ weekId: programDays.weekId, n: count() })
    .from(programDays)
    .where(eq(programDays.programId, programId))
    .groupBy(programDays.weekId);
  const exCounts = await q
    .select({ weekId: programDays.weekId, n: count() })
    .from(programDayExercises)
    .innerJoin(programDays, eq(programDays.id, programDayExercises.dayId))
    .where(eq(programDays.programId, programId))
    .groupBy(programDays.weekId);
  return weeks.map((w) => ({
    id: w.id,
    weekNumber: w.weekNumber,
    name: w.name,
    notes: w.notes,
    isDeload: w.isDeload,
    dayCount: dayCounts.find((d) => d.weekId === w.id)?.n ?? 0,
    exerciseCount: exCounts.find((d) => d.weekId === w.id)?.n ?? 0,
  }));
}

export async function getBuilder(programId: string, weekNumber?: number): Promise<BuilderData | null> {
  if (!isUuid(programId)) return null;
  const p = (await db.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0];
  if (!p) return null;
  const weeks = await weekSummaries(db, p.id);
  const current = weeks.find((w) => w.weekNumber === weekNumber) ?? weeks[0] ?? null;
  let week: BuilderData["week"] = null;
  if (current) {
    const dayRows = await db.select().from(programDays).where(eq(programDays.weekId, current.id));
    week = { ...current, days: await loadDayDetails(db, dayRows) };
  }
  const followers = await followerCount(db, p.id);
  return {
    program: toBuilderProgram(p),
    coaches: await listCoaches(),
    weeks,
    week,
    followers,
    structureLocked: followers > 0,
    issues: await validateProgram(db, p),
  };
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

/** The publish rules. Also enforced after every edit to a published program. */
export async function validateProgram(q: Tx | typeof db, p: ProgramRow): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const weeks = await q.select().from(programWeeks).where(eq(programWeeks.programId, p.id)).orderBy(asc(programWeeks.weekNumber));
  if (!weeks.length) issues.push({ message: "Add at least one week." });
  if ((p.defaultWeekdays ?? []).length !== p.daysPerWeek) {
    issues.push({ message: `Default training days: pick exactly ${p.daysPerWeek} weekdays.` });
  }
  if (weeks.length !== p.durationWeeks) {
    issues.push({ message: `The program is set to ${p.durationWeeks} weeks but has ${weeks.length}.` });
  }
  const days = await q.select().from(programDays).where(eq(programDays.programId, p.id));
  const pdes = days.length
    ? await q
        .select({ id: programDayExercises.id, dayId: programDayExercises.dayId, ex: exercises })
        .from(programDayExercises)
        .innerJoin(exercises, eq(exercises.id, programDayExercises.exerciseId))
        .where(inArray(programDayExercises.dayId, days.map((d) => d.id)))
    : [];
  const working = pdes.length
    ? await q
        .select({ pdeId: programDaySets.dayExerciseId, n: count() })
        .from(programDaySets)
        .where(and(inArray(programDaySets.dayExerciseId, pdes.map((x) => x.id)), ne(programDaySets.setType, "warmup")))
        .groupBy(programDaySets.dayExerciseId)
    : [];
  weeks.forEach((w, i) => {
    if (w.weekNumber !== i + 1) issues.push({ weekNumber: w.weekNumber, message: `Week numbers have a gap at week ${i + 1}.` });
    const wd = days.filter((d) => d.weekId === w.id).sort((a, b) => a.dayNumber - b.dayNumber);
    if (wd.length !== p.daysPerWeek) {
      issues.push({
        weekNumber: w.weekNumber,
        message: `Week ${w.weekNumber} has ${wd.length} training ${wd.length === 1 ? "day" : "days"}; the program trains ${p.daysPerWeek} days a week.`,
      });
    }
    for (const d of wd) {
      const exs = pdes.filter((x) => x.dayId === d.id);
      const label = `Week ${w.weekNumber}, day ${d.dayNumber} (${d.name})`;
      if (!exs.length) issues.push({ weekNumber: w.weekNumber, dayNumber: d.dayNumber, message: `${label} has no exercises.` });
      for (const x of exs) {
        if (!(working.find((s) => s.pdeId === x.id)?.n ?? 0)) {
          issues.push({ weekNumber: w.weekNumber, dayNumber: d.dayNumber, message: `${label}: ${x.ex.name} has no working sets.` });
        }
        if (x.ex.deletedAt || !x.ex.isPublished || x.ex.ownerUserId) {
          issues.push({ weekNumber: w.weekNumber, dayNumber: d.dayNumber, message: `${label}: ${x.ex.name} is not published in the exercise library.` });
        }
      }
    }
  });
  return issues;
}

/* ------------------------------------------------------------------ */
/* Mutation scaffolding                                                */
/* ------------------------------------------------------------------ */

type EditCtx = { program: ProgramRow; followers: number; locked: boolean };

/**
 * Runs an edit inside a transaction. Touches `updatedAt`, keeps `durationWeeks` in sync
 * and, for published programs, rolls the edit back if it breaks the publish rules.
 */
async function edit<T>(programId: string, fn: (tx: Tx, ctx: EditCtx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const program = (await tx.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0];
    if (!program) throw new AdminError("Program not found.", "not_found");
    const followers = await followerCount(tx, programId);
    const guarded = program.status === "published" || followers > 0;
    const before = guarded ? (await validateProgram(tx, program)).length : 0;
    const result = await fn(tx, { program, followers, locked: followers > 0 });
    const [{ n: weekCount }] = await tx.select({ n: count() }).from(programWeeks).where(eq(programWeeks.programId, programId));
    await tx
      .update(programs)
      .set({ updatedAt: new Date(), durationWeeks: Math.max(weekCount, 1) })
      .where(eq(programs.id, programId));
    const fresh = (await tx.select().from(programs).where(eq(programs.id, programId)).limit(1))[0];
    if (fresh.status === "published" || followers > 0) {
      // Reject edits that make things worse; edits that repair existing gaps go through.
      const issues = await validateProgram(tx, fresh);
      if (issues.length > before) {
        throw new AdminError(
          followers > 0
            ? `People follow this program, so it has to stay complete. ${issues[0].message}`
            : `This program is published, so it has to stay complete. ${issues[0].message} Unpublish it to make this change.`,
          "conflict",
        );
      }
    }
    return result;
  });
}

function assertUnlocked(ctx: EditCtx, what: string) {
  if (ctx.locked) {
    throw new AdminError(
      `${ctx.followers} ${ctx.followers === 1 ? "person is" : "people are"} following this program, so ${what} would break their schedule. Edit exercises and sets instead, or archive it and publish a new version.`,
      "locked",
    );
  }
}

async function weekById(id: string) {
  if (!isUuid(id)) throw new AdminError("Week not found.", "not_found");
  const w = (await db.select().from(programWeeks).where(eq(programWeeks.id, id)).limit(1))[0];
  if (!w) throw new AdminError("Week not found.", "not_found");
  return w;
}
async function dayById(id: string) {
  if (!isUuid(id)) throw new AdminError("Day not found.", "not_found");
  const d = (await db.select().from(programDays).where(eq(programDays.id, id)).limit(1))[0];
  if (!d) throw new AdminError("Day not found.", "not_found");
  return d;
}
async function pdeById(id: string) {
  if (!isUuid(id)) throw new AdminError("Exercise not found in this day.", "not_found");
  const r = (
    await db
      .select({ pde: programDayExercises, programId: programDays.programId })
      .from(programDayExercises)
      .innerJoin(programDays, eq(programDays.id, programDayExercises.dayId))
      .where(eq(programDayExercises.id, id))
      .limit(1)
  )[0];
  if (!r) throw new AdminError("Exercise not found in this day.", "not_found");
  return r;
}
async function setById(id: string) {
  if (!isUuid(id)) throw new AdminError("Set not found.", "not_found");
  const r = (
    await db
      .select({ set: programDaySets, programId: programDays.programId, dayId: programDays.id })
      .from(programDaySets)
      .innerJoin(programDayExercises, eq(programDayExercises.id, programDaySets.dayExerciseId))
      .innerJoin(programDays, eq(programDays.id, programDayExercises.dayId))
      .where(eq(programDaySets.id, id))
      .limit(1)
  )[0];
  if (!r) throw new AdminError("Set not found.", "not_found");
  return r;
}

/** Shift numbers > `after` by `delta` without tripping the unique index (via a negative range). */
async function shiftWeeks(tx: Tx, programId: string, after: number, delta: number) {
  await tx
    .update(programWeeks)
    .set({ weekNumber: sql`-(${programWeeks.weekNumber} + ${delta})` })
    .where(and(eq(programWeeks.programId, programId), gt(programWeeks.weekNumber, after)));
  await tx
    .update(programWeeks)
    .set({ weekNumber: sql`-${programWeeks.weekNumber}` })
    .where(and(eq(programWeeks.programId, programId), lt(programWeeks.weekNumber, 0)));
}
async function shiftDays(tx: Tx, weekId: string, after: number, delta: number) {
  await tx
    .update(programDays)
    .set({ dayNumber: sql`-(${programDays.dayNumber} + ${delta})` })
    .where(and(eq(programDays.weekId, weekId), gt(programDays.dayNumber, after)));
  await tx
    .update(programDays)
    .set({ dayNumber: sql`-${programDays.dayNumber}` })
    .where(and(eq(programDays.weekId, weekId), lt(programDays.dayNumber, 0)));
}

async function deleteDaysCascade(tx: Tx, dayIds: string[]) {
  if (!dayIds.length) return;
  const pdeIds = (await tx.select({ id: programDayExercises.id }).from(programDayExercises).where(inArray(programDayExercises.dayId, dayIds))).map((r) => r.id);
  await deletePdesCascade(tx, pdeIds);
  await tx.delete(programDays).where(inArray(programDays.id, dayIds));
}
async function deletePdesCascade(tx: Tx, pdeIds: string[]) {
  for (const ids of chunk(pdeIds, 400)) {
    await tx.delete(programDaySets).where(inArray(programDaySets.dayExerciseId, ids));
    await tx.delete(programDayExercises).where(inArray(programDayExercises.id, ids));
  }
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Positions 1..n and normalised groups for one day. */
async function normalizeDay(tx: Tx, dayId: string) {
  const rows = await tx
    .select()
    .from(programDayExercises)
    .where(eq(programDayExercises.dayId, dayId))
    .orderBy(asc(programDayExercises.position), asc(programDayExercises.createdAt));
  const blocks: PdeRow[][] = [];
  for (const r of rows) {
    const last = blocks[blocks.length - 1];
    if (r.groupKey && last && last[0].groupKey === r.groupKey) last.push(r);
    else blocks.push([r]);
  }
  let letter = 0;
  let pos = 0;
  for (const b of blocks) {
    const grouped = b.length > 1;
    const key = grouped ? String.fromCharCode(65 + (letter++ % 26)) : null;
    const wanted = b[0].groupType === "straight" ? "superset" : b[0].groupType;
    // A giant set needs three or more exercises.
    const type = grouped ? (wanted === "giant_set" && b.length < 3 ? "superset" : wanted) : "straight";
    for (const r of b) {
      pos += 1;
      if (r.position !== pos || r.groupKey !== key || r.groupType !== type) {
        await tx.update(programDayExercises).set({ position: pos, groupKey: key, groupType: type }).where(eq(programDayExercises.id, r.id));
      }
    }
  }
}

async function renumberSets(tx: Tx, pdeId: string) {
  const rows = await tx.select().from(programDaySets).where(eq(programDaySets.dayExerciseId, pdeId)).orderBy(asc(programDaySets.setNumber));
  let n = 0;
  for (const r of rows) {
    n += 1;
    if (r.setNumber !== n) await tx.update(programDaySets).set({ setNumber: n }).where(eq(programDaySets.id, r.id));
  }
}

function defaultSets(tracking: TrackingType): Omit<typeof programDaySets.$inferInsert, "id" | "dayExerciseId" | "setNumber">[] {
  const base = { setType: "working" as const, targetRir: 2 };
  if (tracking === "duration") return Array.from({ length: 3 }, () => ({ setType: "working" as const, targetDurationSec: 30 }));
  if (tracking === "distance") return Array.from({ length: 3 }, () => ({ setType: "working" as const, targetDistanceM: 40 }));
  if (tracking === "calories") return Array.from({ length: 3 }, () => ({ setType: "working" as const, targetDurationSec: 30 }));
  return Array.from({ length: 3 }, () => ({ ...base, targetRepsMin: 8, targetRepsMax: 12 }));
}

/* ------------------------------------------------------------------ */
/* Program-level edits                                                 */
/* ------------------------------------------------------------------ */

async function assertSlugFree(q: Tx | typeof db, slug: string, exceptId?: string) {
  // The unique index also covers soft-deleted rows; deleted programs release their slug on delete.
  const clash = await q
    .select({ id: programs.id })
    .from(programs)
    .where(and(eq(programs.slug, slug), exceptId ? ne(programs.id, exceptId) : undefined))
    .limit(1);
  if (clash.length) throw new AdminError("Another program already uses this slug.", "conflict");
}

async function assertCoach(q: Tx | typeof db, coachId: string | null | undefined) {
  if (!coachId) return null;
  const c = await q.select({ id: coaches.id }).from(coaches).where(eq(coaches.id, coachId)).limit(1);
  if (!c.length) throw new AdminError("That coach no longer exists.", "invalid");
  return coachId;
}

export async function createProgram(userId: string, raw: z.input<typeof createProgramSchema>) {
  const input = createProgramSchema.parse(raw);
  const m = input.meta;
  const slug = m.slug || slugify(m.name);
  const id = newId();
  await db.transaction(async (tx) => {
    await assertSlugFree(tx, slug);
    await tx.insert(programs).values({
      id,
      slug,
      name: m.name,
      tagline: m.tagline ?? null,
      description: m.description ?? null,
      basedOn: m.basedOn ?? null,
      goal: m.goal,
      difficulty: m.difficulty,
      durationWeeks: input.durationWeeks,
      daysPerWeek: m.daysPerWeek,
      defaultWeekdays: m.defaultWeekdays,
      equipment: m.equipment,
      location: m.location,
      coachId: await assertCoach(tx, m.coachId),
      accent: m.accent ?? null,
      status: "draft",
      createdBy: userId,
    });
    const weekRows: (typeof programWeeks.$inferInsert)[] = [];
    const dayRows: (typeof programDays.$inferInsert)[] = [];
    for (let w = 1; w <= input.durationWeeks; w++) {
      const weekId = newId();
      weekRows.push({ id: weekId, programId: id, weekNumber: w });
      for (let d = 1; d <= m.daysPerWeek; d++) dayRows.push({ id: newId(), programId: id, weekId, dayNumber: d, name: `Day ${d}` });
    }
    for (const c of chunk(weekRows, 200)) await tx.insert(programWeeks).values(c);
    for (const c of chunk(dayRows, 200)) await tx.insert(programDays).values(c);
  });
  return { id, slug };
}

export async function updateProgramMeta(programId: string, raw: ProgramMetaInput) {
  const m = programMetaSchema.parse(raw);
  return edit(programId, async (tx, ctx) => {
    const slug = m.slug || ctx.program.slug;
    if (slug !== ctx.program.slug) await assertSlugFree(tx, slug, programId);
    if (m.daysPerWeek !== ctx.program.daysPerWeek) assertUnlocked(ctx, "changing the days per week");
    await tx
      .update(programs)
      .set({
        slug,
        name: m.name,
        tagline: m.tagline ?? null,
        description: m.description ?? null,
        basedOn: m.basedOn ?? null,
        goal: m.goal,
        difficulty: m.difficulty,
        daysPerWeek: m.daysPerWeek,
        defaultWeekdays: m.defaultWeekdays,
        equipment: m.equipment,
        location: m.location,
        coachId: await assertCoach(tx, m.coachId),
        accent: m.accent ?? null,
      })
      .where(eq(programs.id, programId));
    return { slug };
  });
}

export async function setProgramImage(programId: string, uploadId: string | null) {
  let url: string | null = null;
  if (uploadId) {
    if (!isUuid(uploadId)) throw new AdminError("Upload not found.", "not_found");
    const up = (await db.select().from(uploads).where(and(eq(uploads.id, uploadId), isNull(uploads.deletedAt))).limit(1))[0];
    if (!up || up.purpose !== "program_image" || !up.mime.startsWith("image/")) throw new AdminError("Upload an image (JPEG, PNG, WebP or GIF).", "invalid");
    url = `/api/uploads/${up.id}`;
  }
  const previous = await edit(programId, async (tx, ctx) => {
    await tx.update(programs).set({ imageUrl: url }).where(eq(programs.id, programId));
    return ctx.program.imageUrl;
  });
  if (previous && previous !== url) await releaseUploadUrl(previous);
  return { imageUrl: url };
}

export type StatusResult = { ok: true; status: ProgramRow["status"] } | { ok: false; issues: ValidationIssue[] };

export async function setProgramStatus(programId: string, status: ProgramRow["status"]): Promise<StatusResult> {
  if (!isUuid(programId)) throw new AdminError("Program not found.", "not_found");
  return db.transaction(async (tx) => {
    const p = (await tx.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0];
    if (!p) throw new AdminError("Program not found.", "not_found");
    if (status === "published") {
      const issues = await validateProgram(tx, p);
      if (issues.length) return { ok: false as const, issues };
    }
    if (status === "draft" && p.status !== "draft") {
      const followers = await followerCount(tx, programId);
      if (followers > 0) {
        throw new AdminError(
          `${followers} ${followers === 1 ? "person is" : "people are"} following this program. Archive it instead: it leaves the catalogue and their schedules keep working.`,
          "locked",
        );
      }
    }
    await tx
      .update(programs)
      .set({ status, updatedAt: new Date(), publishedAt: status === "published" ? (p.publishedAt ?? new Date()) : p.publishedAt })
      .where(eq(programs.id, programId));
    return { ok: true as const, status };
  });
}

export async function softDeleteProgram(programId: string) {
  if (!isUuid(programId)) throw new AdminError("Program not found.", "not_found");
  await db.transaction(async (tx) => {
    const p = (await tx.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0];
    if (!p) throw new AdminError("Program not found.", "not_found");
    const followers = await followerCount(tx, programId);
    if (followers > 0) {
      throw new AdminError(`${followers} ${followers === 1 ? "person is" : "people are"} following this program. Archive it instead of deleting it.`, "locked");
    }
    // Release the slug: the unique index also covers deleted rows.
    await tx
      .update(programs)
      .set({ deletedAt: new Date(), updatedAt: new Date(), status: "archived", slug: `${p.slug.slice(0, 60)}--deleted-${p.id.slice(0, 8)}` })
      .where(eq(programs.id, programId));
  });
}

/** Deep copy of a whole program as a new draft. */
export async function duplicateProgram(userId: string, programId: string) {
  if (!isUuid(programId)) throw new AdminError("Program not found.", "not_found");
  const p = (await db.select().from(programs).where(and(eq(programs.id, programId), isNull(programs.deletedAt))).limit(1))[0];
  if (!p) throw new AdminError("Program not found.", "not_found");
  const id = newId();
  let slug = `${p.slug.slice(0, 70)}-copy`;
  const taken = new Set((await db.select({ slug: programs.slug }).from(programs).where(sql`${programs.slug} like ${slug + "%"}`)).map((r) => r.slug));
  for (let i = 2; taken.has(slug); i++) slug = `${p.slug.slice(0, 70)}-copy-${i}`;
  await db.transaction(async (tx) => {
    await tx.insert(programs).values({
      ...p,
      id,
      slug,
      name: `${p.name} (copy)`.slice(0, 80),
      status: "draft",
      publishedAt: null,
      createdBy: userId,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });
    const weeks = await tx.select().from(programWeeks).where(eq(programWeeks.programId, programId));
    for (const w of weeks) {
      const weekId = newId();
      await tx.insert(programWeeks).values({ id: weekId, programId: id, weekNumber: w.weekNumber, name: w.name, notes: w.notes, isDeload: w.isDeload });
      await copyWeekDays(tx, w.id, weekId, id);
    }
  });
  return { id, slug };
}

/* ------------------------------------------------------------------ */
/* Weeks                                                               */
/* ------------------------------------------------------------------ */

async function dayContent(q: Tx | typeof db, dayId: string) {
  const pdes = await q.select().from(programDayExercises).where(eq(programDayExercises.dayId, dayId)).orderBy(asc(programDayExercises.position));
  const sets = pdes.length
    ? await q.select().from(programDaySets).where(inArray(programDaySets.dayExerciseId, pdes.map((p) => p.id))).orderBy(asc(programDaySets.setNumber))
    : [];
  return { pdes, sets };
}

/** Insert copies of every day in `fromWeekId` into the (empty) `toWeekId`. */
async function copyWeekDays(tx: Tx, fromWeekId: string, toWeekId: string, programId: string) {
  const days = await tx.select().from(programDays).where(eq(programDays.weekId, fromWeekId)).orderBy(asc(programDays.dayNumber));
  for (const d of days) {
    const dayId = newId();
    await tx.insert(programDays).values({
      id: dayId,
      programId,
      weekId: toWeekId,
      dayNumber: d.dayNumber,
      name: d.name,
      focus: d.focus,
      notes: d.notes,
      estimatedMinutes: d.estimatedMinutes,
    });
    await syncDayContent(tx, await dayContent(tx, d.id), dayId);
  }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Make `targetDayId` contain the same exercises and sets as `src`. Rows are matched by
 * position / set number and updated in place, so IDs referenced by workouts survive.
 */
async function syncDayContent(tx: Tx, src: { pdes: PdeRow[]; sets: SetRow[] }, targetDayId: string) {
  const existing = await dayContent(tx, targetDayId);
  const leftoverPdes = existing.pdes.slice(src.pdes.length).map((p) => p.id);
  await deletePdesCascade(tx, leftoverPdes);
  const newPdes: (typeof programDayExercises.$inferInsert)[] = [];
  const newSets: (typeof programDaySets.$inferInsert)[] = [];
  for (let i = 0; i < src.pdes.length; i++) {
    const s = src.pdes[i];
    const fields = {
      exerciseId: s.exerciseId,
      position: s.position,
      groupKey: s.groupKey,
      groupType: s.groupType,
      restSec: s.restSec,
      tempo: s.tempo,
      technique: s.technique,
      techniqueConfig: s.techniqueConfig,
      notes: s.notes,
    };
    const t = existing.pdes[i];
    const srcSets = src.sets.filter((x) => x.dayExerciseId === s.id);
    if (!t) {
      const pdeId = newId();
      newPdes.push({ id: pdeId, dayId: targetDayId, ...fields });
      for (const x of srcSets) newSets.push({ ...setFields(x), id: newId(), dayExerciseId: pdeId });
      continue;
    }
    const changed = (Object.keys(fields) as (keyof typeof fields)[]).some((k) => !sameJson(fields[k], t[k]));
    if (changed) await tx.update(programDayExercises).set(fields).where(eq(programDayExercises.id, t.id));
    const tSets = existing.sets.filter((x) => x.dayExerciseId === t.id);
    const extra = tSets.slice(srcSets.length).map((x) => x.id);
    for (const ids of chunk(extra, 400)) await tx.delete(programDaySets).where(inArray(programDaySets.id, ids));
    for (let j = 0; j < srcSets.length; j++) {
      const sf = setFields(srcSets[j]);
      const ts = tSets[j];
      if (!ts) newSets.push({ ...sf, id: newId(), dayExerciseId: t.id });
      else if ((Object.keys(sf) as (keyof typeof sf)[]).some((k) => !sameJson(sf[k], ts[k]))) {
        await tx.update(programDaySets).set(sf).where(eq(programDaySets.id, ts.id));
      }
    }
  }
  for (const c of chunk(newPdes, 200)) await tx.insert(programDayExercises).values(c);
  for (const c of chunk(newSets, 200)) await tx.insert(programDaySets).values(c);
}

function setFields(x: SetRow) {
  return {
    setNumber: x.setNumber,
    setType: x.setType,
    targetRepsMin: x.targetRepsMin,
    targetRepsMax: x.targetRepsMax,
    targetRir: x.targetRir,
    targetRpe: x.targetRpe,
    targetPercent1rm: x.targetPercent1rm,
    targetDurationSec: x.targetDurationSec,
    targetDistanceM: x.targetDistanceM,
    restSec: x.restSec,
  };
}

/** Append an empty week with `daysPerWeek` blank days. */
export async function addWeek(programId: string) {
  return edit(programId, async (tx, ctx) => {
    assertUnlocked(ctx, "adding a week");
    const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${programWeeks.weekNumber}), 0)` }).from(programWeeks).where(eq(programWeeks.programId, programId));
    if (max >= 52) throw new AdminError("A program can have at most 52 weeks.");
    const weekId = newId();
    await tx.insert(programWeeks).values({ id: weekId, programId, weekNumber: max + 1 });
    await tx.insert(programDays).values(
      Array.from({ length: ctx.program.daysPerWeek }, (_, i) => ({ id: newId(), programId, weekId, dayNumber: i + 1, name: `Day ${i + 1}` })),
    );
    return { weekNumber: max + 1 };
  });
}

/** Deep copy (days, exercises, sets) inserted right after the source week. */
export async function duplicateWeek(weekId: string) {
  const src = await weekById(weekId);
  return edit(src.programId, async (tx, ctx) => {
    assertUnlocked(ctx, "adding a week");
    const [{ n }] = await tx.select({ n: count() }).from(programWeeks).where(eq(programWeeks.programId, src.programId));
    if (n >= 52) throw new AdminError("A program can have at most 52 weeks.");
    await shiftWeeks(tx, src.programId, src.weekNumber, 1);
    const newWeekId = newId();
    await tx.insert(programWeeks).values({
      id: newWeekId,
      programId: src.programId,
      weekNumber: src.weekNumber + 1,
      name: src.name,
      notes: src.notes,
      isDeload: src.isDeload,
    });
    await copyWeekDays(tx, src.id, newWeekId, src.programId);
    return { weekNumber: src.weekNumber + 1 };
  });
}

export async function deleteWeek(weekId: string) {
  const w = await weekById(weekId);
  return edit(w.programId, async (tx, ctx) => {
    assertUnlocked(ctx, "removing a week");
    const [{ n }] = await tx.select({ n: count() }).from(programWeeks).where(eq(programWeeks.programId, w.programId));
    if (n <= 1) throw new AdminError("A program needs at least one week.");
    const dayIds = (await tx.select({ id: programDays.id }).from(programDays).where(eq(programDays.weekId, w.id))).map((d) => d.id);
    await deleteDaysCascade(tx, dayIds);
    await tx.delete(programWeeks).where(eq(programWeeks.id, w.id));
    await shiftWeeks(tx, w.programId, w.weekNumber, -1);
    return { weekNumber: Math.min(w.weekNumber, n - 1) };
  });
}

export async function updateWeek(weekId: string, raw: z.input<typeof weekPatchSchema>) {
  const patch = weekPatchSchema.parse(raw);
  const w = await weekById(weekId);
  return edit(w.programId, async (tx) => {
    const set: Partial<typeof programWeeks.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.isDeload !== undefined) set.isDeload = patch.isDeload;
    if (Object.keys(set).length) await tx.update(programWeeks).set(set).where(eq(programWeeks.id, w.id));
  });
}

export const applyStructureSchema = z
  .object({
    fromWeek: z.number().int().min(1).max(52),
    toWeek: z.number().int().min(1).max(52),
    skipDeload: z.boolean(),
  })
  .refine((v) => v.toWeek >= v.fromWeek, { message: "The last week must come after the first.", path: ["toWeek"] });

/**
 * Copy this week's days, exercises and sets onto weeks `fromWeek..toWeek` (the source
 * week itself is skipped). Week names, notes and deload flags are left alone.
 */
export async function applyWeekStructure(weekId: string, raw: z.input<typeof applyStructureSchema>) {
  const opts = applyStructureSchema.parse(raw);
  const src = await weekById(weekId);
  return edit(src.programId, async (tx, ctx) => {
    const targets = (
      await tx
        .select()
        .from(programWeeks)
        .where(eq(programWeeks.programId, src.programId))
        .orderBy(asc(programWeeks.weekNumber))
    ).filter((w) => w.id !== src.id && w.weekNumber >= opts.fromWeek && w.weekNumber <= opts.toWeek && !(opts.skipDeload && w.isDeload));
    if (!targets.length) throw new AdminError("No weeks in that range to copy to.");
    const srcDays = await tx.select().from(programDays).where(eq(programDays.weekId, src.id)).orderBy(asc(programDays.dayNumber));
    const contents = new Map<string, Awaited<ReturnType<typeof dayContent>>>();
    for (const d of srcDays) contents.set(d.id, await dayContent(tx, d.id));
    let updated = 0;
    for (const t of targets) {
      const tDays = await tx.select().from(programDays).where(eq(programDays.weekId, t.id)).orderBy(asc(programDays.dayNumber));
      if (tDays.length !== srcDays.length) assertUnlocked(ctx, "changing the number of training days in a week");
      await deleteDaysCascade(tx, tDays.slice(srcDays.length).map((d) => d.id));
      for (let i = 0; i < srcDays.length; i++) {
        const s = srcDays[i];
        const fields = { name: s.name, focus: s.focus, notes: s.notes, estimatedMinutes: s.estimatedMinutes };
        let dayId = tDays[i]?.id;
        if (dayId) await tx.update(programDays).set(fields).where(eq(programDays.id, dayId));
        else {
          dayId = newId();
          await tx.insert(programDays).values({ id: dayId, programId: src.programId, weekId: t.id, dayNumber: i + 1, ...fields });
        }
        await syncDayContent(tx, contents.get(s.id)!, dayId);
      }
      updated += 1;
    }
    return { updated };
  });
}

/* ------------------------------------------------------------------ */
/* Days                                                                */
/* ------------------------------------------------------------------ */

export async function addDay(weekId: string) {
  const w = await weekById(weekId);
  return edit(w.programId, async (tx, ctx) => {
    assertUnlocked(ctx, "adding a training day");
    const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${programDays.dayNumber}), 0)` }).from(programDays).where(eq(programDays.weekId, w.id));
    if (max >= 7) throw new AdminError("A week can have at most 7 training days.");
    await tx.insert(programDays).values({ id: newId(), programId: w.programId, weekId: w.id, dayNumber: max + 1, name: `Day ${max + 1}` });
  });
}

export async function updateDay(dayId: string, raw: z.input<typeof dayPatchSchema>) {
  const patch = dayPatchSchema.parse(raw);
  const d = await dayById(dayId);
  return edit(d.programId, async (tx) => {
    const set: Partial<typeof programDays.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.focus !== undefined) set.focus = patch.focus;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.estimatedMinutes !== undefined) set.estimatedMinutes = patch.estimatedMinutes;
    if (Object.keys(set).length) await tx.update(programDays).set(set).where(eq(programDays.id, d.id));
  });
}

export async function deleteDay(dayId: string) {
  const d = await dayById(dayId);
  return edit(d.programId, async (tx, ctx) => {
    assertUnlocked(ctx, "removing a training day");
    await deleteDaysCascade(tx, [d.id]);
    await shiftDays(tx, d.weekId, d.dayNumber, -1);
  });
}

export async function moveDay(dayId: string, dir: -1 | 1) {
  const d = await dayById(dayId);
  return edit(d.programId, async (tx) => {
    const other = (
      await tx
        .select()
        .from(programDays)
        .where(and(eq(programDays.weekId, d.weekId), eq(programDays.dayNumber, d.dayNumber + dir)))
        .limit(1)
    )[0];
    if (!other) return;
    await tx.update(programDays).set({ dayNumber: -1 }).where(eq(programDays.id, d.id));
    await tx.update(programDays).set({ dayNumber: d.dayNumber }).where(eq(programDays.id, other.id));
    await tx.update(programDays).set({ dayNumber: other.dayNumber }).where(eq(programDays.id, d.id));
  });
}

/** Copy one day (name, focus, notes, exercises, sets) onto the same day number in every other week. */
export async function copyDayToAllWeeks(dayId: string, skipDeload: boolean) {
  const d = await dayById(dayId);
  return edit(d.programId, async (tx, ctx) => {
    const weeks = await tx.select().from(programWeeks).where(eq(programWeeks.programId, d.programId)).orderBy(asc(programWeeks.weekNumber));
    const src = await dayContent(tx, d.id);
    const fields = { name: d.name, focus: d.focus, notes: d.notes, estimatedMinutes: d.estimatedMinutes };
    let copied = 0;
    let skipped = 0;
    for (const w of weeks) {
      if (w.id === d.weekId || (skipDeload && w.isDeload)) continue;
      const tDays = await tx.select().from(programDays).where(eq(programDays.weekId, w.id));
      let target = tDays.find((x) => x.dayNumber === d.dayNumber)?.id;
      if (target) await tx.update(programDays).set(fields).where(eq(programDays.id, target));
      else if (tDays.length === d.dayNumber - 1 && !ctx.locked) {
        target = newId();
        await tx.insert(programDays).values({ id: target, programId: d.programId, weekId: w.id, dayNumber: d.dayNumber, ...fields });
      } else {
        skipped += 1;
        continue;
      }
      await syncDayContent(tx, src, target);
      copied += 1;
    }
    return { copied, skipped };
  });
}

/* ------------------------------------------------------------------ */
/* Exercises in a day                                                  */
/* ------------------------------------------------------------------ */

async function libraryExercise(q: Tx | typeof db, exerciseId: string) {
  if (!isUuid(exerciseId)) throw new AdminError("Exercise not found.", "not_found");
  const ex = (
    await q
      .select()
      .from(exercises)
      .where(and(eq(exercises.id, exerciseId), isNull(exercises.ownerUserId), isNull(exercises.deletedAt), eq(exercises.isPublished, true)))
      .limit(1)
  )[0];
  if (!ex) throw new AdminError("Only published library exercises can be used in programs.", "invalid");
  return ex;
}

export async function addDayExercise(dayId: string, exerciseId: string) {
  const d = await dayById(dayId);
  return edit(d.programId, async (tx) => {
    const ex = await libraryExercise(tx, exerciseId);
    const [{ max, n }] = await tx
      .select({ max: sql<number>`coalesce(max(${programDayExercises.position}), 0)`, n: count() })
      .from(programDayExercises)
      .where(eq(programDayExercises.dayId, d.id));
    if (n >= 30) throw new AdminError("A day can have at most 30 exercises.");
    const pdeId = newId();
    await tx.insert(programDayExercises).values({
      id: pdeId,
      dayId: d.id,
      exerciseId: ex.id,
      position: max + 1,
      groupType: "straight",
      restSec: ex.bodyRegion === "lower" && ex.movementPattern && ["squat", "hinge"].includes(ex.movementPattern) ? 150 : 90,
      technique: "none",
    });
    await tx.insert(programDaySets).values(defaultSets(ex.trackingType).map((s, i) => ({ ...s, id: newId(), dayExerciseId: pdeId, setNumber: i + 1 })));
    return { id: pdeId };
  });
}

/** Swap the movement but keep the prescription. */
export async function replaceDayExercise(pdeId: string, exerciseId: string) {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    const ex = await libraryExercise(tx, exerciseId);
    await tx.update(programDayExercises).set({ exerciseId: ex.id }).where(eq(programDayExercises.id, pde.id));
  });
}

export async function updateDayExercise(pdeId: string, raw: z.input<typeof exercisePatchSchema>) {
  const patch = exercisePatchSchema.parse(raw);
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    const set: Partial<typeof programDayExercises.$inferInsert> = {};
    if (patch.restSec !== undefined) set.restSec = patch.restSec;
    if (patch.tempo !== undefined) set.tempo = patch.tempo;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.technique !== undefined) {
      set.technique = patch.technique;
      if (patch.technique === "none") set.techniqueConfig = null;
    }
    if (patch.techniqueConfig !== undefined && (patch.technique ?? pde.technique) !== "none") {
      const cfg = patch.techniqueConfig;
      set.techniqueConfig = cfg && Object.keys(cfg).length ? cfg : null;
    }
    if (Object.keys(set).length) await tx.update(programDayExercises).set(set).where(eq(programDayExercises.id, pde.id));
    if (patch.groupType && pde.groupKey) {
      // The type belongs to the whole block.
      await tx
        .update(programDayExercises)
        .set({ groupType: patch.groupType === "straight" ? "superset" : patch.groupType })
        .where(and(eq(programDayExercises.dayId, pde.dayId), eq(programDayExercises.groupKey, pde.groupKey)));
    }
  });
}

export async function removeDayExercise(pdeId: string) {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    await deletePdesCascade(tx, [pde.id]);
    await normalizeDay(tx, pde.dayId);
  });
}

export async function moveDayExercise(pdeId: string, dir: -1 | 1) {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    await normalizeDay(tx, pde.dayId);
    const rows = await tx.select().from(programDayExercises).where(eq(programDayExercises.dayId, pde.dayId)).orderBy(asc(programDayExercises.position));
    const i = rows.findIndex((r) => r.id === pde.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= rows.length) return;
    const me = rows[i];
    const other = rows[j];
    const order = rows.map((r) => r.id);
    if (me.groupKey && other.groupKey === me.groupKey) {
      // Reorder inside the block.
      [order[i], order[j]] = [order[j], order[i]];
    } else {
      // Leave the current block (if any) and hop over the whole neighbouring block.
      if (me.groupKey) await tx.update(programDayExercises).set({ groupKey: null, groupType: "straight" }).where(eq(programDayExercises.id, me.id));
      const block = other.groupKey ? rows.filter((r) => r.groupKey === other.groupKey).map((r) => r.id) : [other.id];
      order.splice(i, 1);
      const anchor = dir === 1 ? order.indexOf(block[block.length - 1]) + 1 : order.indexOf(block[0]);
      order.splice(anchor, 0, me.id);
    }
    for (let k = 0; k < order.length; k++) {
      const row = rows.find((r) => r.id === order[k])!;
      if (row.position !== k + 1) await tx.update(programDayExercises).set({ position: k + 1 }).where(eq(programDayExercises.id, row.id));
    }
    await normalizeDay(tx, pde.dayId);
  });
}

/** Join this exercise and the next one into a block (superset by default). */
export async function linkWithNext(pdeId: string) {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    await normalizeDay(tx, pde.dayId);
    const rows = await tx.select().from(programDayExercises).where(eq(programDayExercises.dayId, pde.dayId)).orderBy(asc(programDayExercises.position));
    const i = rows.findIndex((r) => r.id === pde.id);
    const next = rows[i + 1];
    if (i < 0 || !next) throw new AdminError("There is no next exercise to group with.");
    const me = rows[i];
    const key = me.groupKey ?? next.groupKey ?? "Z";
    const type = me.groupKey ? me.groupType : next.groupKey ? next.groupType : "superset";
    const members = rows.filter((r) => r.id === me.id || r.id === next.id || (r.groupKey && (r.groupKey === me.groupKey || r.groupKey === next.groupKey)));
    const size = members.length;
    const finalType = type === "superset" && size >= 3 ? "giant_set" : type;
    await tx
      .update(programDayExercises)
      .set({ groupKey: `${key}~`, groupType: finalType })
      .where(inArray(programDayExercises.id, members.map((m) => m.id)));
    await normalizeDay(tx, pde.dayId);
  });
}

/** Split the block between this exercise and the next one. */
export async function unlinkFromNext(pdeId: string) {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    await normalizeDay(tx, pde.dayId);
    const rows = await tx.select().from(programDayExercises).where(eq(programDayExercises.dayId, pde.dayId)).orderBy(asc(programDayExercises.position));
    const i = rows.findIndex((r) => r.id === pde.id);
    const me = rows[i];
    if (!me?.groupKey) return;
    const after = rows.slice(i + 1).filter((r) => r.groupKey === me.groupKey);
    if (!after.length) return;
    await tx
      .update(programDayExercises)
      .set({ groupKey: `${me.groupKey}~split` })
      .where(inArray(programDayExercises.id, after.map((r) => r.id)));
    await normalizeDay(tx, pde.dayId);
  });
}

/* ------------------------------------------------------------------ */
/* Sets                                                                */
/* ------------------------------------------------------------------ */

/** "copy" duplicates the last set; "warmup" inserts a warm-up before the first working set. */
export async function addSet(pdeId: string, kind: "copy" | "warmup") {
  const { pde, programId } = await pdeById(pdeId);
  return edit(programId, async (tx) => {
    const sets = await tx.select().from(programDaySets).where(eq(programDaySets.dayExerciseId, pde.id)).orderBy(asc(programDaySets.setNumber));
    if (sets.length >= 20) throw new AdminError("An exercise can have at most 20 sets.");
    if (kind === "copy") {
      const last = [...sets].reverse().find((s) => s.setType !== "warmup") ?? sets[sets.length - 1];
      const base = last ? setFields(last) : { setType: "working" as const, targetRepsMin: 8, targetRepsMax: 12, targetRir: 2 };
      await tx.insert(programDaySets).values({ ...base, id: newId(), dayExerciseId: pde.id, setNumber: sets.length + 1 });
      return;
    }
    const firstWorking = sets.find((s) => s.setType !== "warmup");
    const insertAt = firstWorking ? firstWorking.setNumber : sets.length + 1;
    await tx
      .update(programDaySets)
      .set({ setNumber: sql`-(${programDaySets.setNumber} + 1)` })
      .where(and(eq(programDaySets.dayExerciseId, pde.id), sql`${programDaySets.setNumber} >= ${insertAt}`));
    await tx
      .update(programDaySets)
      .set({ setNumber: sql`-${programDaySets.setNumber}` })
      .where(and(eq(programDaySets.dayExerciseId, pde.id), lt(programDaySets.setNumber, 0)));
    const reps = firstWorking?.targetRepsMin ?? firstWorking?.targetRepsMax ?? null;
    await tx.insert(programDaySets).values({
      id: newId(),
      dayExerciseId: pde.id,
      setNumber: insertAt,
      setType: "warmup",
      targetRepsMin: reps != null ? Math.max(reps, 5) : null,
      targetRepsMax: reps != null ? Math.max(reps, 5) : null,
      targetDurationSec: firstWorking?.targetDurationSec ?? null,
      targetDistanceM: firstWorking?.targetDistanceM ?? null,
      restSec: 60,
    });
  });
}

export async function updateSet(setId: string, raw: z.input<typeof setPatchSchema>) {
  const patch = setPatchSchema.parse(raw);
  const { set: row, programId } = await setById(setId);
  const min = patch.targetRepsMin !== undefined ? patch.targetRepsMin : row.targetRepsMin;
  const max = patch.targetRepsMax !== undefined ? patch.targetRepsMax : row.targetRepsMax;
  if (min != null && max != null && min > max) {
    // Typing a single number into "min" is the common case: widen max to match.
    if (patch.targetRepsMin !== undefined && patch.targetRepsMax === undefined) patch.targetRepsMax = min;
    else throw new AdminError("The rep range minimum is above the maximum.");
  }
  return edit(programId, async (tx) => {
    if (Object.keys(patch).length) await tx.update(programDaySets).set(patch).where(eq(programDaySets.id, row.id));
  });
}

export async function removeSet(setId: string) {
  const { set: row, programId } = await setById(setId);
  return edit(programId, async (tx) => {
    await tx.delete(programDaySets).where(eq(programDaySets.id, row.id));
    await renumberSets(tx, row.dayExerciseId);
  });
}

/** Apply one set's targets to every set of the same type in this exercise. */
export async function applySetToSameType(setId: string) {
  const { set: row, programId } = await setById(setId);
  return edit(programId, async (tx) => {
    const f = setFields(row);
    await tx
      .update(programDaySets)
      .set({
        targetRepsMin: f.targetRepsMin,
        targetRepsMax: f.targetRepsMax,
        targetRir: f.targetRir,
        targetRpe: f.targetRpe,
        targetPercent1rm: f.targetPercent1rm,
        targetDurationSec: f.targetDurationSec,
        targetDistanceM: f.targetDistanceM,
        restSec: f.restSec,
      })
      .where(and(eq(programDaySets.dayExerciseId, row.dayExerciseId), eq(programDaySets.setType, row.setType)));
  });
}
