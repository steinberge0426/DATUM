/**
 * Body metrics (weight, body fat, measurements) and progress photos. Every query is
 * scoped by userId. Storage is kg / cm; conversion happens at the display edge.
 */
import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { activityEvents, bodyMetrics, profiles, progressPhotos, uploads } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { todayInTz, type ISODate } from "@/domain/dates";
import { formatBodyweight } from "@/domain/units";
import { getSettings } from "./settings";
import { deleteUpload } from "./uploads";
import { ownedUpload, uploadUrl } from "./owned-uploads";
import { nowDate } from "@/server/clock";

export type BodyEntry = {
  id: string;
  date: ISODate;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  chestCm: number | null;
  hipsCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  neckCm: number | null;
  note: string | null;
};

export const MEASUREMENTS = [
  { key: "waistCm", label: "Waist" },
  { key: "chestCm", label: "Chest" },
  { key: "hipsCm", label: "Hips" },
  { key: "armCm", label: "Arm" },
  { key: "thighCm", label: "Thigh" },
  { key: "neckCm", label: "Neck" },
] as const;

export type MeasurementKey = (typeof MEASUREMENTS)[number]["key"];

export async function bodyEntries(userId: string): Promise<BodyEntry[]> {
  const rows = await db
    .select()
    .from(bodyMetrics)
    .where(and(eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt)))
    .orderBy(desc(bodyMetrics.date), desc(bodyMetrics.updatedAt));
  // One row per date: if an older duplicate exists, the most recently updated wins.
  const seen = new Set<string>();
  const out: BodyEntry[] = [];
  for (const r of rows) {
    if (seen.has(r.date)) continue;
    seen.add(r.date);
    out.push({
      id: r.id,
      date: r.date,
      weightKg: r.weightKg,
      bodyFatPct: r.bodyFatPct,
      waistCm: r.waistCm,
      chestCm: r.chestCm,
      hipsCm: r.hipsCm,
      armCm: r.armCm,
      thighCm: r.thighCm,
      neckCm: r.neckCm,
      note: r.note,
    });
  }
  return out;
}

export type ProgressPhoto = { id: string; date: ISODate; pose: "front" | "side" | "back" | "other"; note: string | null; url: string };

export async function progressPhotoList(userId: string): Promise<ProgressPhoto[]> {
  const rows = await db
    .select({ p: progressPhotos })
    .from(progressPhotos)
    .innerJoin(uploads, and(eq(uploads.id, progressPhotos.uploadId), eq(uploads.userId, userId), isNull(uploads.deletedAt)))
    .where(and(eq(progressPhotos.userId, userId), isNull(progressPhotos.deletedAt)))
    .orderBy(desc(progressPhotos.date), desc(progressPhotos.createdAt));
  return rows.map(({ p }) => ({ id: p.id, date: p.date, pose: p.pose, note: p.note, url: uploadUrl(p.uploadId!) }));
}

export async function bodyOverview(userId: string) {
  const settings = await getSettings(userId);
  const [entries, profile, photos] = await Promise.all([
    bodyEntries(userId),
    db.select({ heightCm: profiles.heightCm }).from(profiles).where(eq(profiles.userId, userId)).limit(1),
    progressPhotoList(userId),
  ]);
  return { settings, today: todayInTz(settings.timezone, await nowDate()), entries, heightCm: profile[0]?.heightCm ?? null, photos };
}

/** Recent bodyweight entries (oldest first) for small charts elsewhere. */
export async function weightSeries(userId: string, sinceDate?: ISODate) {
  const entries = await bodyEntries(userId);
  return entries
    .filter((e) => e.weightKg != null && (!sinceDate || e.date >= sinceDate))
    .map((e) => ({ date: e.date, weightKg: e.weightKg! }))
    .reverse();
}

export type BodyLogInput = {
  date: ISODate;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  note?: string | null;
} & Partial<Record<MeasurementKey, number | null>>;

/**
 * One row per user per date. Only the fields provided are written, so logging a weight
 * never clears that day's measurements (and vice versa).
 */
export async function logBodyMetrics(userId: string, input: BodyLogInput) {
  const patch: Partial<typeof bodyMetrics.$inferInsert> = {};
  if (input.weightKg != null) patch.weightKg = input.weightKg;
  if (input.bodyFatPct != null) patch.bodyFatPct = input.bodyFatPct;
  if (input.note) patch.note = input.note;
  for (const m of MEASUREMENTS) {
    const v = input[m.key];
    if (v != null) patch[m.key] = v;
  }
  const settings = await getSettings(userId);
  return db.transaction(async (tx) => {
    const existing = (
      await tx
        .select({ id: bodyMetrics.id })
        .from(bodyMetrics)
        .where(and(eq(bodyMetrics.userId, userId), eq(bodyMetrics.date, input.date), isNull(bodyMetrics.deletedAt)))
        .orderBy(desc(bodyMetrics.updatedAt))
        .limit(1)
    )[0];
    let id: string;
    if (existing) {
      id = existing.id;
      await tx
        .update(bodyMetrics)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(bodyMetrics.id, id), eq(bodyMetrics.userId, userId)));
    } else {
      id = newId();
      await tx.insert(bodyMetrics).values({ id, userId, date: input.date, ...patch });
    }
    if (input.weightKg != null) {
      const detail = `${formatBodyweight(input.weightKg, settings.units)} on ${input.date}`;
      const event = (
        await tx
          .select({ id: activityEvents.id })
          .from(activityEvents)
          .where(and(eq(activityEvents.userId, userId), eq(activityEvents.kind, "bodyweight_logged"), eq(activityEvents.refId, id)))
          .limit(1)
      )[0];
      if (event) {
        await tx.update(activityEvents).set({ detail, occurredAt: new Date() }).where(and(eq(activityEvents.id, event.id), eq(activityEvents.userId, userId)));
      } else {
        await tx.insert(activityEvents).values({
          id: newId(),
          userId,
          kind: "bodyweight_logged",
          title: "Logged bodyweight",
          detail,
          href: "/body",
          refId: id,
          occurredAt: new Date(),
        });
      }
    }
    return id;
  });
}

export async function deleteBodyMetric(userId: string, id: string): Promise<boolean> {
  const res = await db
    .update(bodyMetrics)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(bodyMetrics.id, id), eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt)));
  if (!res.rowsAffected) return false;
  await db.delete(activityEvents).where(and(eq(activityEvents.userId, userId), eq(activityEvents.kind, "bodyweight_logged"), eq(activityEvents.refId, id)));
  return true;
}

export class BodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BodyError";
  }
}

export async function addProgressPhoto(
  userId: string,
  input: { uploadId: string; date: ISODate; pose: ProgressPhoto["pose"]; note?: string | null },
) {
  const upload = await ownedUpload(userId, input.uploadId, "progress_photo");
  if (!upload) throw new BodyError("That photo upload was not found. Upload it again.");
  if (!upload.mime.startsWith("image/")) throw new BodyError("Progress photos must be images.");
  const id = newId();
  await db.insert(progressPhotos).values({ id, userId, uploadId: upload.id, date: input.date, pose: input.pose, note: input.note || null });
  return id;
}

export async function deleteProgressPhoto(userId: string, id: string): Promise<boolean> {
  const row = (
    await db
      .select()
      .from(progressPhotos)
      .where(and(eq(progressPhotos.id, id), eq(progressPhotos.userId, userId), isNull(progressPhotos.deletedAt)))
      .limit(1)
  )[0];
  if (!row) return false;
  await db.update(progressPhotos).set({ deletedAt: new Date() }).where(and(eq(progressPhotos.id, id), eq(progressPhotos.userId, userId)));
  if (row.uploadId) await deleteUpload(userId, row.uploadId);
  return true;
}
