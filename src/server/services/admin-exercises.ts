/**
 * Exercise library authoring (global exercises, `ownerUserId` null). Callers must have
 * checked `requireAdmin()` or `route(..., { admin: true })` first.
 */
import "server-only";
import { and, asc, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { exerciseMedia, exercises, exerciseSubstitutions, programDayExercises, programDays, programs, uploads } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { matchesQuery, slugify } from "./exercises";
import { AdminError, isUuid, releaseUploadUrl } from "./admin-common";
import { BODY_REGIONS, EQUIPMENT, LEVELS, MUSCLES, PATTERNS, TRACKING_TYPES } from "@/features/admin/options";

const lines = (maxItems: number) =>
  z
    .array(z.string().trim().max(400, "Keep each line under 400 characters."))
    .transform((a) => a.filter(Boolean))
    .refine((a) => a.length <= maxItems, `At most ${maxItems} lines.`);

export const exerciseInputSchema = z
  .object({
    name: z.string().trim().min(1, "Give the exercise a name.").max(80),
    slug: z
      .union([
        z
          .string()
          .trim()
          .toLowerCase()
          .max(80)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens."),
        z.literal(""),
      ])
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000)
      .transform((v) => v || null)
      .nullable()
      .optional(),
    notes: z
      .string()
      .trim()
      .max(1000)
      .transform((v) => v || null)
      .nullable()
      .optional(),
    instructions: lines(20),
    formCues: lines(12),
    commonMistakes: lines(12),
    primaryMuscles: z.array(z.enum(MUSCLES)).min(1, "Pick at least one primary muscle.").max(6),
    secondaryMuscles: z.array(z.enum(MUSCLES)).max(10),
    equipment: z.enum(EQUIPMENT),
    movementPattern: z.enum(PATTERNS).nullable(),
    bodyRegion: z.enum(BODY_REGIONS),
    difficulty: z.enum(LEVELS),
    trackingType: z.enum(TRACKING_TYPES),
    isPublished: z.boolean(),
  })
  .transform((v) => ({ ...v, secondaryMuscles: [...new Set(v.secondaryMuscles)].filter((m) => !v.primaryMuscles.includes(m)), primaryMuscles: [...new Set(v.primaryMuscles)] }));
export type ExerciseInput = z.input<typeof exerciseInputSchema>;

const globalEx = () => and(isNull(exercises.ownerUserId), isNull(exercises.deletedAt));

export type AdminExerciseListItem = {
  id: string;
  slug: string;
  name: string;
  equipment: string;
  primaryMuscles: string[];
  trackingType: string;
  isPublished: boolean;
  mediaCount: number;
  programUses: number;
  updatedAt: number;
};

export async function listAdminExercises(filters: { q?: string; status?: "published" | "unpublished" } = {}): Promise<AdminExerciseListItem[]> {
  const rows = await db
    .select()
    .from(exercises)
    .where(
      and(
        globalEx(),
        filters.status === "published" ? eq(exercises.isPublished, true) : filters.status === "unpublished" ? eq(exercises.isPublished, false) : undefined,
      ),
    )
    .orderBy(asc(exercises.name));
  const q = filters.q?.trim() ?? "";
  const list = q
    ? rows
        .map((r) => ({ r, s: matchesQuery(`${r.name} ${r.slug.replace(/-/g, " ")}`, q) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name))
        .map((x) => x.r)
    : rows;
  const ids = list.map((r) => r.id);
  const media = ids.length
    ? await db.select({ id: exerciseMedia.exerciseId, n: count() }).from(exerciseMedia).where(inArray(exerciseMedia.exerciseId, ids)).groupBy(exerciseMedia.exerciseId)
    : [];
  const uses = ids.length
    ? await db
        .select({ id: programDayExercises.exerciseId, n: count() })
        .from(programDayExercises)
        .where(inArray(programDayExercises.exerciseId, ids))
        .groupBy(programDayExercises.exerciseId)
    : [];
  return list.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    equipment: r.equipment,
    primaryMuscles: r.primaryMuscles ?? [],
    trackingType: r.trackingType,
    isPublished: r.isPublished,
    mediaCount: media.find((m) => m.id === r.id)?.n ?? 0,
    programUses: uses.find((u) => u.id === r.id)?.n ?? 0,
    updatedAt: r.updatedAt.getTime(),
  }));
}

export type LibraryHit = { id: string; name: string; slug: string; equipment: string; trackingType: string; primaryMuscles: string[] };

/** Published global exercises for pickers (program builder, substitutions). */
export async function searchLibrary(q: string, opts: { limit?: number; excludeIds?: string[]; includeUnpublished?: boolean } = {}): Promise<LibraryHit[]> {
  const rows = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      slug: exercises.slug,
      equipment: exercises.equipment,
      trackingType: exercises.trackingType,
      primaryMuscles: exercises.primaryMuscles,
    })
    .from(exercises)
    .where(and(globalEx(), opts.includeUnpublished ? undefined : eq(exercises.isPublished, true)))
    .orderBy(asc(exercises.name));
  const exclude = new Set(opts.excludeIds ?? []);
  const term = q.trim();
  const scored = rows
    .filter((r) => !exclude.has(r.id))
    .map((r) => ({ r, s: term ? matchesQuery(r.name, term) : 1 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name));
  return scored.slice(0, opts.limit ?? 25).map(({ r }) => ({ ...r, primaryMuscles: r.primaryMuscles ?? [] }));
}

export async function getAdminExercise(id: string) {
  if (!isUuid(id)) return null;
  const ex = (await db.select().from(exercises).where(and(eq(exercises.id, id), globalEx())).limit(1))[0];
  if (!ex) return null;
  const media = await db.select().from(exerciseMedia).where(eq(exerciseMedia.exerciseId, id)).orderBy(asc(exerciseMedia.position), asc(exerciseMedia.createdAt));
  const subs = await db
    .select({ sub: exerciseSubstitutions, name: exercises.name, slug: exercises.slug, equipment: exercises.equipment, isPublished: exercises.isPublished })
    .from(exerciseSubstitutions)
    .innerJoin(exercises, eq(exercises.id, exerciseSubstitutions.substituteId))
    .where(and(eq(exerciseSubstitutions.exerciseId, id), isNull(exercises.deletedAt)))
    .orderBy(asc(exerciseSubstitutions.rank), asc(exercises.name));
  const [{ n: programUses }] = await db
    .select({ n: sql<number>`count(distinct ${programs.id})` })
    .from(programDayExercises)
    .innerJoin(programDays, eq(programDays.id, programDayExercises.dayId))
    .innerJoin(programs, eq(programs.id, programDays.programId))
    .where(and(eq(programDayExercises.exerciseId, id), isNull(programs.deletedAt)));
  return {
    exercise: {
      id: ex.id,
      slug: ex.slug,
      name: ex.name,
      description: ex.description,
      notes: ex.notes,
      instructions: ex.instructions ?? [],
      formCues: ex.formCues ?? [],
      commonMistakes: ex.commonMistakes ?? [],
      primaryMuscles: ex.primaryMuscles ?? [],
      secondaryMuscles: ex.secondaryMuscles ?? [],
      equipment: ex.equipment,
      movementPattern: ex.movementPattern,
      bodyRegion: ex.bodyRegion,
      difficulty: ex.difficulty,
      trackingType: ex.trackingType,
      isPublished: ex.isPublished,
      updatedAt: ex.updatedAt.getTime(),
    },
    media: media.map((m) => ({ id: m.id, kind: m.kind, url: m.url, posterUrl: m.posterUrl, alt: m.alt, position: m.position })),
    substitutions: subs.map((s) => ({ id: s.sub.id, substituteId: s.sub.substituteId, name: s.name, slug: s.slug, equipment: s.equipment, isPublished: s.isPublished, note: s.sub.note, rank: s.sub.rank })),
    programUses: Number(programUses),
  };
}
export type AdminExerciseDetail = NonNullable<Awaited<ReturnType<typeof getAdminExercise>>>;

async function assertSlugFree(slug: string, exceptId?: string) {
  // The (slug, owner) unique index does not apply to NULL owners, so check here.
  const clash = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(eq(exercises.slug, slug), globalEx(), exceptId ? ne(exercises.id, exceptId) : undefined))
    .limit(1);
  if (clash.length) throw new AdminError("Another library exercise already uses this slug.", "conflict");
}

export async function createLibraryExercise(raw: ExerciseInput) {
  const v = exerciseInputSchema.parse(raw);
  const slug = v.slug || slugify(v.name);
  await assertSlugFree(slug);
  const id = newId();
  await db.insert(exercises).values({
    id,
    slug,
    name: v.name,
    description: v.description ?? null,
    notes: v.notes ?? null,
    instructions: v.instructions,
    formCues: v.formCues,
    commonMistakes: v.commonMistakes,
    primaryMuscles: v.primaryMuscles,
    secondaryMuscles: v.secondaryMuscles,
    equipment: v.equipment,
    movementPattern: v.movementPattern,
    bodyRegion: v.bodyRegion,
    difficulty: v.difficulty,
    trackingType: v.trackingType,
    isPublished: v.isPublished,
    ownerUserId: null,
  });
  return { id, slug };
}

async function requireGlobal(id: string) {
  if (!isUuid(id)) throw new AdminError("Exercise not found.", "not_found");
  const ex = (await db.select().from(exercises).where(and(eq(exercises.id, id), globalEx())).limit(1))[0];
  if (!ex) throw new AdminError("Exercise not found.", "not_found");
  return ex;
}

/** Published or followed programs that would lose a valid exercise if this one were unpublished. */
async function publishedProgramsUsing(id: string) {
  return db
    .selectDistinct({ name: programs.name })
    .from(programDayExercises)
    .innerJoin(programDays, eq(programDays.id, programDayExercises.dayId))
    .innerJoin(programs, eq(programs.id, programDays.programId))
    .where(
      and(
        eq(programDayExercises.exerciseId, id),
        isNull(programs.deletedAt),
        or(
          eq(programs.status, "published"),
          sql`exists (select 1 from program_enrollments pe where pe.program_id = ${programs.id} and pe.status in ('active', 'paused'))`,
        ),
      ),
    );
}

export async function updateLibraryExercise(id: string, raw: ExerciseInput) {
  const v = exerciseInputSchema.parse(raw);
  const ex = await requireGlobal(id);
  const slug = v.slug || ex.slug;
  if (slug !== ex.slug) await assertSlugFree(slug, id);
  if (ex.isPublished && !v.isPublished) {
    const used = await publishedProgramsUsing(id);
    if (used.length) {
      throw new AdminError(`Published or followed programs use this exercise (${used.map((u) => u.name).join(", ")}). Replace it there before unpublishing.`, "conflict");
    }
  }
  if (ex.trackingType !== v.trackingType) {
    const [{ n }] = await db.select({ n: count() }).from(programDayExercises).where(eq(programDayExercises.exerciseId, id));
    if (n > 0) {
      throw new AdminError("Programs prescribe this exercise with its current tracking type. Create a new exercise for a different way of tracking it.", "conflict");
    }
  }
  await db
    .update(exercises)
    .set({
      slug,
      name: v.name,
      description: v.description ?? null,
      notes: v.notes ?? null,
      instructions: v.instructions,
      formCues: v.formCues,
      commonMistakes: v.commonMistakes,
      primaryMuscles: v.primaryMuscles,
      secondaryMuscles: v.secondaryMuscles,
      equipment: v.equipment,
      movementPattern: v.movementPattern,
      bodyRegion: v.bodyRegion,
      difficulty: v.difficulty,
      trackingType: v.trackingType,
      isPublished: v.isPublished,
      updatedAt: new Date(),
    })
    .where(eq(exercises.id, id));
  return { slug };
}

/* ------------------------------------------------------------------ */
/* Media                                                               */
/* ------------------------------------------------------------------ */

async function mediaUpload(uploadId: string) {
  if (!isUuid(uploadId)) throw new AdminError("Upload not found.", "not_found");
  const up = (await db.select().from(uploads).where(and(eq(uploads.id, uploadId), isNull(uploads.deletedAt))).limit(1))[0];
  if (!up || up.purpose !== "exercise_media") throw new AdminError("Upload the file as exercise media first.", "invalid");
  return up;
}

const altSchema = z
  .string()
  .trim()
  .max(200, "Keep alt text under 200 characters.")
  .transform((v) => v || null)
  .nullable();

export async function addExerciseMedia(exerciseId: string, uploadId: string, rawAlt: string | null) {
  const alt = altSchema.parse(rawAlt);
  await requireGlobal(exerciseId);
  const up = await mediaUpload(uploadId);
  const kind = up.mime.startsWith("video/") ? "video" : up.mime === "image/gif" ? "gif" : "image";
  const id = newId();
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: count() }).from(exerciseMedia).where(eq(exerciseMedia.exerciseId, exerciseId));
    if (n >= 12) throw new AdminError("An exercise can have at most 12 media items.");
    await tx.insert(exerciseMedia).values({ id, exerciseId, kind, url: `/api/uploads/${up.id}`, alt, position: n });
    await tx.update(exercises).set({ updatedAt: new Date() }).where(eq(exercises.id, exerciseId));
  });
  return { id, kind };
}

async function requireMedia(mediaId: string) {
  if (!isUuid(mediaId)) throw new AdminError("Media not found.", "not_found");
  const m = (
    await db
      .select({ media: exerciseMedia })
      .from(exerciseMedia)
      .innerJoin(exercises, eq(exercises.id, exerciseMedia.exerciseId))
      .where(and(eq(exerciseMedia.id, mediaId), globalEx()))
      .limit(1)
  )[0];
  if (!m) throw new AdminError("Media not found.", "not_found");
  return m.media;
}

export async function updateMediaAlt(mediaId: string, rawAlt: string | null) {
  const alt = altSchema.parse(rawAlt);
  const m = await requireMedia(mediaId);
  await db.update(exerciseMedia).set({ alt }).where(eq(exerciseMedia.id, m.id));
}

export async function setMediaPoster(mediaId: string, uploadId: string | null) {
  const m = await requireMedia(mediaId);
  if (m.kind !== "video") throw new AdminError("Only videos have a poster image.");
  let url: string | null = null;
  if (uploadId) {
    const up = await mediaUpload(uploadId);
    if (!up.mime.startsWith("image/")) throw new AdminError("A poster has to be an image.");
    url = `/api/uploads/${up.id}`;
  }
  const previous = m.posterUrl;
  await db.update(exerciseMedia).set({ posterUrl: url }).where(eq(exerciseMedia.id, m.id));
  if (previous && previous !== url) await releaseUploadUrl(previous);
}

async function renumberMedia(exerciseId: string, order?: string[]) {
  const rows = await db.select().from(exerciseMedia).where(eq(exerciseMedia.exerciseId, exerciseId)).orderBy(asc(exerciseMedia.position), asc(exerciseMedia.createdAt));
  const ids = order ?? rows.map((r) => r.id);
  await db.transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      const r = rows.find((x) => x.id === ids[i]);
      if (r && r.position !== i) await tx.update(exerciseMedia).set({ position: i }).where(eq(exerciseMedia.id, r.id));
    }
  });
}

export async function moveMedia(mediaId: string, dir: -1 | 1) {
  const m = await requireMedia(mediaId);
  const rows = await db.select({ id: exerciseMedia.id }).from(exerciseMedia).where(eq(exerciseMedia.exerciseId, m.exerciseId)).orderBy(asc(exerciseMedia.position), asc(exerciseMedia.createdAt));
  const ids = rows.map((r) => r.id);
  const i = ids.indexOf(m.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await renumberMedia(m.exerciseId, ids);
}

export async function deleteMedia(mediaId: string) {
  const m = await requireMedia(mediaId);
  await db.delete(exerciseMedia).where(eq(exerciseMedia.id, m.id));
  await renumberMedia(m.exerciseId);
  await releaseUploadUrl(m.url);
  if (m.posterUrl) await releaseUploadUrl(m.posterUrl);
}

/* ------------------------------------------------------------------ */
/* Substitutions                                                       */
/* ------------------------------------------------------------------ */

const noteSchema = z
  .string()
  .trim()
  .max(200, "Keep the note under 200 characters.")
  .transform((v) => v || null)
  .nullable();

export async function addSubstitution(exerciseId: string, substituteId: string, rawNote: string | null) {
  const note = noteSchema.parse(rawNote);
  if (exerciseId === substituteId) throw new AdminError("An exercise cannot substitute for itself.");
  await requireGlobal(exerciseId);
  await requireGlobal(substituteId);
  const existing = await db
    .select({ id: exerciseSubstitutions.id })
    .from(exerciseSubstitutions)
    .where(and(eq(exerciseSubstitutions.exerciseId, exerciseId), eq(exerciseSubstitutions.substituteId, substituteId)))
    .limit(1);
  if (existing.length) throw new AdminError("That substitute is already listed.", "conflict");
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${exerciseSubstitutions.rank}), -1)` })
    .from(exerciseSubstitutions)
    .where(eq(exerciseSubstitutions.exerciseId, exerciseId));
  await db.insert(exerciseSubstitutions).values({ id: newId(), exerciseId, substituteId, note, rank: max + 1 });
}

async function requireSub(subId: string) {
  if (!isUuid(subId)) throw new AdminError("Substitute not found.", "not_found");
  const s = (await db.select().from(exerciseSubstitutions).where(eq(exerciseSubstitutions.id, subId)).limit(1))[0];
  if (!s) throw new AdminError("Substitute not found.", "not_found");
  await requireGlobal(s.exerciseId);
  return s;
}

export async function updateSubstitutionNote(subId: string, rawNote: string | null) {
  const note = noteSchema.parse(rawNote);
  const s = await requireSub(subId);
  await db.update(exerciseSubstitutions).set({ note }).where(eq(exerciseSubstitutions.id, s.id));
}

export async function moveSubstitution(subId: string, dir: -1 | 1) {
  const s = await requireSub(subId);
  const rows = await db
    .select({ id: exerciseSubstitutions.id, rank: exerciseSubstitutions.rank })
    .from(exerciseSubstitutions)
    .where(eq(exerciseSubstitutions.exerciseId, s.exerciseId))
    .orderBy(asc(exerciseSubstitutions.rank), asc(exerciseSubstitutions.createdAt));
  const ids = rows.map((r) => r.id);
  const i = ids.indexOf(s.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < ids.length; k++) {
      if (rows.find((r) => r.id === ids[k])!.rank !== k) await tx.update(exerciseSubstitutions).set({ rank: k }).where(eq(exerciseSubstitutions.id, ids[k]));
    }
  });
}

export async function removeSubstitution(subId: string) {
  const s = await requireSub(subId);
  await db.delete(exerciseSubstitutions).where(eq(exerciseSubstitutions.id, s.id));
}
