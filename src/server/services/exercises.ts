/** Exercise library: global exercises plus the user's own custom exercises. */
import "server-only";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { exerciseMedia, exercises, exerciseSubstitutions, type Equipment, type MuscleGroup, type TrackingType } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { todayInTz, weekdayName } from "@/domain/dates";
import { orderedTrainingDays, programProgress } from "@/domain/schedule";
import { nowDate } from "@/server/clock";
import { prescriptionFor, toExerciseSummary, thumbnails } from "./program-content";
import { getProgramWeekDetail } from "./programs";
import { getSettings } from "./settings";
import { getActiveEnrollment } from "./today";

/** Exercises visible to a user: published global ones + their own. */
export function visibleTo(userId: string) {
  return and(
    isNull(exercises.deletedAt),
    or(and(isNull(exercises.ownerUserId), eq(exercises.isPublished, true)), eq(exercises.ownerUserId, userId)),
  );
}

export type ExerciseFilters = { q?: string; muscle?: string; equipment?: string; pattern?: string; mine?: boolean };

/** Token-based search: "bench" matches Bench Press, Incline Bench Press, Smith Machine Bench Press… */
export function matchesQuery(name: string, q: string): number {
  const n = name.toLowerCase();
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  let score = 0;
  for (const t of tokens) {
    const idx = n.indexOf(t);
    if (idx < 0) {
      // allow simple plural / abbreviations
      const alt = t.replace(/s$/, "").replace(/^db$/, "dumbbell").replace(/^bb$/, "barbell").replace(/^ohp$/, "overhead press");
      if (!n.includes(alt)) return 0;
      score += 1;
    } else {
      score += idx === 0 ? 4 : n[idx - 1] === " " ? 3 : 1;
    }
  }
  return score;
}

export async function searchExercises(userId: string, filters: ExerciseFilters = {}, limit = 200) {
  const rows = await db
    .select()
    .from(exercises)
    .where(
      and(
        visibleTo(userId),
        filters.equipment ? eq(exercises.equipment, filters.equipment as Equipment) : undefined,
        filters.pattern ? eq(exercises.movementPattern, filters.pattern as never) : undefined,
        filters.mine ? eq(exercises.ownerUserId, userId) : undefined,
        filters.muscle
          ? sql`(exists (select 1 from json_each(${exercises.primaryMuscles}) where value = ${filters.muscle}) or exists (select 1 from json_each(${exercises.secondaryMuscles}) where value = ${filters.muscle}))`
          : undefined,
      ),
    )
    .orderBy(asc(exercises.name));
  const q = filters.q?.trim() ?? "";
  const scored = q ? rows.map((r) => ({ r, s: matchesQuery(r.name, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name)).map((x) => x.r) : rows;
  const page = scored.slice(0, limit);
  const thumbs = await thumbnails(page.map((r) => r.id));
  return page.map((r) => ({ ...toExerciseSummary(r, thumbs.get(r.id)), difficulty: r.difficulty, isCustom: r.ownerUserId != null, movementPattern: r.movementPattern }));
}

export async function getExercise(userId: string, slugOrId: string) {
  const row = (
    await db
      .select()
      .from(exercises)
      .where(and(visibleTo(userId), or(eq(exercises.slug, slugOrId), eq(exercises.id, slugOrId))))
      .orderBy(sql`${exercises.ownerUserId} is null`) // the user's own exercise wins on a slug clash
      .limit(1)
  )[0];
  if (!row) return null;
  const media = await db.select().from(exerciseMedia).where(eq(exerciseMedia.exerciseId, row.id)).orderBy(asc(exerciseMedia.position));
  return { ...row, media, isCustom: row.ownerUserId != null };
}

/** Curated substitutes first, then same movement pattern sharing a primary muscle. */
export async function substitutesFor(userId: string, exerciseId: string, limit = 8) {
  const base = (await db.select().from(exercises).where(and(eq(exercises.id, exerciseId), visibleTo(userId))).limit(1))[0];
  if (!base) return [];
  const curated = await db
    .select({ ex: exercises, note: exerciseSubstitutions.note, rank: exerciseSubstitutions.rank })
    .from(exerciseSubstitutions)
    .innerJoin(exercises, eq(exercises.id, exerciseSubstitutions.substituteId))
    .where(and(eq(exerciseSubstitutions.exerciseId, exerciseId), visibleTo(userId)))
    .orderBy(asc(exerciseSubstitutions.rank));
  const seen = new Set([exerciseId, ...curated.map((c) => c.ex.id)]);
  const similar = base.movementPattern
    ? (
        await db
          .select()
          .from(exercises)
          .where(and(visibleTo(userId), eq(exercises.movementPattern, base.movementPattern)))
      ).filter((e) => !seen.has(e.id) && (e.primaryMuscles ?? []).some((m) => (base.primaryMuscles ?? []).includes(m)))
    : [];
  const all = [
    ...curated.map((c) => ({ ex: c.ex, note: c.note, curated: true })),
    ...similar.map((ex) => ({ ex, note: "Same movement pattern", curated: false })),
  ].slice(0, limit);
  const thumbs = await thumbnails(all.map((a) => a.ex.id));
  return all.map((a) => ({ ...toExerciseSummary(a.ex, thumbs.get(a.ex.id)), note: a.note, curated: a.curated }));
}

export type CustomExerciseInput = {
  name: string;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  equipment: Equipment;
  trackingType: TrackingType;
  movementPattern?: string | null;
  bodyRegion: "upper" | "lower" | "core" | "full";
  instructions?: string[];
  notes?: string | null;
  mediaUrl?: string | null;
  /** MIME type of the uploaded media (upload URLs carry no file extension). */
  mediaMime?: string | null;
};

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "exercise";
}

export async function createCustomExercise(userId: string, input: CustomExerciseInput) {
  const id = newId();
  let slug = slugify(input.name);
  const clash = await db.select({ id: exercises.id }).from(exercises).where(and(eq(exercises.slug, slug), or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId))));
  if (clash.length) slug = `${slug}-${id.slice(0, 6)}`;
  await db.insert(exercises).values({
    id,
    slug,
    name: input.name.trim(),
    primaryMuscles: input.primaryMuscles,
    secondaryMuscles: input.secondaryMuscles ?? [],
    equipment: input.equipment,
    trackingType: input.trackingType,
    movementPattern: (input.movementPattern as never) ?? null,
    bodyRegion: input.bodyRegion,
    instructions: input.instructions ?? [],
    notes: input.notes ?? null,
    ownerUserId: userId,
    difficulty: "beginner",
    isPublished: true,
  });
  if (input.mediaUrl) {
    await db.insert(exerciseMedia).values({ id: newId(), exerciseId: id, kind: mediaKind(input.mediaMime, input.mediaUrl), url: input.mediaUrl, position: 0 });
  }
  return { id, slug };
}

function mediaKind(mime: string | null | undefined, url: string): "video" | "gif" | "image" {
  if (mime) return mime.startsWith("video/") ? "video" : mime === "image/gif" ? "gif" : "image";
  return /\.(mp4|webm)$/i.test(url) ? "video" : /\.gif$/i.test(url) ? "gif" : "image";
}

export async function exercisesByIds(userId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(exercises).where(and(visibleTo(userId), inArray(exercises.id, ids)));
}

export type ExerciseInProgram = {
  programName: string;
  programSlug: string;
  weekNumber: number;
  /** One row per time the exercise appears this week; empty when it is not on this week's plan. */
  rows: {
    dayName: string;
    dayNumber: number;
    /** "Monday": the weekday the lifter trains that day number on; null if the enrollment has no such day. */
    weekday: string | null;
    prescription: { sets: number; repsMin: number; repsMax: number; durationSec: number | null } | null;
    restSec: number | null;
  }[];
};

/** Where the exercise sits in the active enrollment's current week. Null without an active enrollment. */
export async function exerciseInProgram(userId: string, exerciseId: string): Promise<ExerciseInProgram | null> {
  const settings = await getSettings(userId);
  const active = await getActiveEnrollment(userId, settings);
  if (!active) return null;
  const today = todayInTz(settings.timezone, await nowDate());
  const { currentWeek } = programProgress(active.schedule, active.program.daysPerWeek, today, active.completed);
  const week = await getProgramWeekDetail(active.program.id, currentWeek);
  const weekdays = orderedTrainingDays(active.schedule);
  const rows: ExerciseInProgram["rows"] = [];
  for (const d of week?.days ?? []) {
    for (const e of d.exercises) {
      if (e.exercise.id !== exerciseId) continue;
      const p = prescriptionFor(e.sets);
      const iso = weekdays[d.dayNumber - 1];
      rows.push({
        dayName: d.name,
        dayNumber: d.dayNumber,
        weekday: iso != null ? weekdayName(iso, true) : null,
        prescription: p ? { sets: p.sets, repsMin: p.repsMin, repsMax: p.repsMax, durationSec: p.durationSec } : null,
        restSec: e.restSec,
      });
    }
  }
  return { programName: active.program.name, programSlug: active.program.slug, weekNumber: currentWeek, rows };
}
