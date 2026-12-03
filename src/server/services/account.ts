/**
 * Account data export and hard deletion. Cookie-free: the caller owns the session cookie.
 */
import "server-only";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/server/db";
import {
  activityEvents,
  authAccounts,
  authTokens,
  bodyMetrics,
  coaches,
  exerciseMedia,
  exercises,
  exerciseSubstitutions,
  follows,
  foods,
  meals,
  milestones,
  notifications,
  nutritionEntries,
  nutritionTargets,
  personalRecords,
  profiles,
  programDayExercises,
  programEnrollments,
  programs,
  progressPhotos,
  recipeItems,
  recipes,
  sessions,
  shareComments,
  shareReactions,
  uploads,
  users,
  userSettings,
  workoutExercises,
  workoutSets,
  workouts,
  workoutShares,
} from "@/server/db/schema";
import { verifyPassword } from "@/server/auth/password";
import { storage } from "@/server/storage";
import { getSettings } from "./settings";

export class AccountError extends Error {}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export async function exportUserData(userId: string) {
  const user = (
    await db
      .select({ id: users.id, email: users.email, name: users.name, role: users.role, avatarUrl: users.avatarUrl, emailVerifiedAt: users.emailVerifiedAt, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
  )[0];
  if (!user) throw new AccountError("Account not found.");

  const [
    profile,
    settings,
    workoutRows,
    exerciseRows,
    setRows,
    prs,
    body,
    photos,
    target,
    mealRows,
    entries,
    customFoods,
    enrollments,
    customExercises,
    notes,
    activity,
    ms,
    shares,
    files,
  ] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)).then((r) => r[0] ?? null),
    getSettings(userId),
    db.select().from(workouts).where(eq(workouts.userId, userId)).orderBy(asc(workouts.startedAt)),
    db
      .select({ we: workoutExercises, exerciseName: exercises.name, exerciseSlug: exercises.slug })
      .from(workoutExercises)
      .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
      .where(eq(workoutExercises.userId, userId))
      .orderBy(asc(workoutExercises.position)),
    db.select().from(workoutSets).where(eq(workoutSets.userId, userId)).orderBy(asc(workoutSets.position)),
    db
      .select({ pr: personalRecords, exerciseName: exercises.name })
      .from(personalRecords)
      .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId))
      .where(eq(personalRecords.userId, userId))
      .orderBy(asc(personalRecords.achievedAt)),
    db.select().from(bodyMetrics).where(eq(bodyMetrics.userId, userId)).orderBy(asc(bodyMetrics.date)),
    db.select().from(progressPhotos).where(eq(progressPhotos.userId, userId)).orderBy(asc(progressPhotos.date)),
    db.select().from(nutritionTargets).where(eq(nutritionTargets.userId, userId)).then((r) => r[0] ?? null),
    db.select().from(meals).where(eq(meals.userId, userId)).orderBy(asc(meals.date), asc(meals.position)),
    db.select().from(nutritionEntries).where(eq(nutritionEntries.userId, userId)).orderBy(asc(nutritionEntries.date)),
    db.select().from(foods).where(eq(foods.ownerUserId, userId)),
    db
      .select({ enrollment: programEnrollments, programName: programs.name, programSlug: programs.slug })
      .from(programEnrollments)
      .innerJoin(programs, eq(programs.id, programEnrollments.programId))
      .where(eq(programEnrollments.userId, userId))
      .orderBy(asc(programEnrollments.createdAt)),
    db.select().from(exercises).where(eq(exercises.ownerUserId, userId)),
    db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(asc(notifications.createdAt)),
    db.select().from(activityEvents).where(eq(activityEvents.userId, userId)).orderBy(asc(activityEvents.occurredAt)),
    db.select().from(milestones).where(eq(milestones.userId, userId)),
    db.select().from(workoutShares).where(eq(workoutShares.userId, userId)),
    db
      .select({ id: uploads.id, mime: uploads.mime, sizeBytes: uploads.sizeBytes, purpose: uploads.purpose, visibility: uploads.visibility, createdAt: uploads.createdAt, deletedAt: uploads.deletedAt })
      .from(uploads)
      .where(eq(uploads.userId, userId)),
  ]);

  const recipeRows = await db.select().from(recipes).where(eq(recipes.ownerUserId, userId)).orderBy(asc(recipes.createdAt));
  const recipeItemRows = recipeRows.length
    ? await db.select().from(recipeItems).where(inArray(recipeItems.recipeId, recipeRows.map((r) => r.id))).orderBy(asc(recipeItems.position))
    : [];

  const setsByExercise = new Map<string, typeof setRows>();
  for (const s of setRows) {
    const list = setsByExercise.get(s.workoutExerciseId) ?? [];
    list.push(s);
    setsByExercise.set(s.workoutExerciseId, list);
  }
  const strip = <T extends { userId?: unknown }>(row: T) => {
    const { userId: _omit, ...rest } = row;
    void _omit;
    return rest;
  };

  return {
    format: "datum-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    units: "Weights in kg, lengths in cm, distances in m. Times are ISO 8601 (UTC).",
    account: user,
    profile: profile ? strip(profile) : null,
    settings,
    programEnrollments: enrollments.map((e) => ({ ...strip(e.enrollment), programName: e.programName, programSlug: e.programSlug })),
    workouts: workoutRows.map((w) => ({
      ...strip(w),
      exercises: exerciseRows
        .filter((e) => e.we.workoutId === w.id)
        .map((e) => ({
          ...strip(e.we),
          exerciseName: e.exerciseName,
          exerciseSlug: e.exerciseSlug,
          sets: (setsByExercise.get(e.we.id) ?? []).map((s) => {
            const { userId: _u, workoutId: _w, workoutExerciseId: _we, ...rest } = s;
            void _u;
            void _w;
            void _we;
            return rest;
          }),
        })),
    })),
    personalRecords: prs.map((p) => ({ ...strip(p.pr), exerciseName: p.exerciseName })),
    bodyMetrics: body.map(strip),
    progressPhotos: photos.map(strip),
    nutrition: {
      targets: target ? strip(target) : null,
      meals: mealRows.map(strip),
      entries: entries.map(strip),
      customFoods: customFoods.map(({ ownerUserId: _o, ...rest }) => {
        void _o;
        return rest;
      }),
      recipes: recipeRows.map(({ ownerUserId: _o, ...rest }) => {
        void _o;
        return {
          ...rest,
          items: recipeItemRows.filter((i) => i.recipeId === rest.id).map(({ recipeId: _r, ...item }) => {
            void _r;
            return item;
          }),
        };
      }),
    },
    customExercises: customExercises.map(({ ownerUserId: _o, ...rest }) => {
      void _o;
      return rest;
    }),
    notifications: notes.map(strip),
    activity: activity.map(strip),
    milestones: ms.map(strip),
    workoutShares: shares.map(strip),
    uploads: files,
  };
}

/* ------------------------------------------------------------------ */
/* Delete                                                              */
/* ------------------------------------------------------------------ */

/**
 * Permanently deletes the account and everything it owns, after checking the password.
 * Child rows are deleted explicitly (in dependency order) so the result does not depend on
 * the connection's foreign_keys pragma; the final users delete also cascades where FKs are on.
 */
export async function deleteAccount(userId: string, password: string) {
  const user = (await db.select({ id: users.id, passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!user) throw new AccountError("Account not found.");
  if (!(await verifyPassword(password, user.passwordHash))) throw new AccountError("That password is incorrect.");

  // Files first: once the rows are gone we no longer know their storage keys.
  const files = await db.select({ storageKey: uploads.storageKey }).from(uploads).where(eq(uploads.userId, userId));
  for (const f of files) await storage.remove(f.storageKey);

  await db.transaction(async (tx) => {
    const ownShares = tx.select({ id: workoutShares.id }).from(workoutShares).where(eq(workoutShares.userId, userId));
    await tx.delete(shareComments).where(or(eq(shareComments.userId, userId), inArray(shareComments.shareId, ownShares)));
    await tx.delete(shareReactions).where(or(eq(shareReactions.userId, userId), inArray(shareReactions.shareId, ownShares)));
    await tx.delete(workoutShares).where(eq(workoutShares.userId, userId));

    await tx.delete(personalRecords).where(eq(personalRecords.userId, userId));
    await tx.delete(workoutSets).where(eq(workoutSets.userId, userId));
    await tx.delete(workoutExercises).where(eq(workoutExercises.userId, userId));
    await tx.delete(workouts).where(eq(workouts.userId, userId));
    await tx.delete(programEnrollments).where(eq(programEnrollments.userId, userId));

    await tx.delete(nutritionEntries).where(eq(nutritionEntries.userId, userId));
    await tx.delete(meals).where(eq(meals.userId, userId));
    // After the entries that point at them; items first, so this does not rely on the FK pragma.
    const ownRecipes = tx.select({ id: recipes.id }).from(recipes).where(eq(recipes.ownerUserId, userId));
    await tx.delete(recipeItems).where(inArray(recipeItems.recipeId, ownRecipes));
    await tx.delete(recipes).where(eq(recipes.ownerUserId, userId));
    await tx.delete(foods).where(eq(foods.ownerUserId, userId));
    await tx.delete(nutritionTargets).where(eq(nutritionTargets.userId, userId));

    await tx.delete(progressPhotos).where(eq(progressPhotos.userId, userId));
    await tx.delete(uploads).where(eq(uploads.userId, userId));
    await tx.delete(bodyMetrics).where(eq(bodyMetrics.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(activityEvents).where(eq(activityEvents.userId, userId));
    await tx.delete(milestones).where(eq(milestones.userId, userId));
    await tx.delete(follows).where(or(eq(follows.followerId, userId), eq(follows.followeeId, userId)));

    // Custom exercises. One that authored program content uses becomes a library exercise
    // instead, so published programs keep working.
    const owned = await tx.select({ id: exercises.id }).from(exercises).where(eq(exercises.ownerUserId, userId));
    const ownedIds = owned.map((o) => o.id);
    if (ownedIds.length) {
      const inPrograms = await tx
        .selectDistinct({ id: programDayExercises.exerciseId })
        .from(programDayExercises)
        .where(inArray(programDayExercises.exerciseId, ownedIds));
      const keep = new Set(inPrograms.map((r) => r.id));
      const keepIds = ownedIds.filter((id) => keep.has(id));
      const dropIds = ownedIds.filter((id) => !keep.has(id));
      if (keepIds.length) await tx.update(exercises).set({ ownerUserId: null, updatedAt: new Date() }).where(inArray(exercises.id, keepIds));
      if (dropIds.length) {
        await tx.delete(exerciseSubstitutions).where(or(inArray(exerciseSubstitutions.exerciseId, dropIds), inArray(exerciseSubstitutions.substituteId, dropIds)));
        await tx.delete(exerciseMedia).where(inArray(exerciseMedia.exerciseId, dropIds));
        await tx.delete(exercises).where(and(inArray(exercises.id, dropIds), eq(exercises.ownerUserId, userId)));
      }
    }

    await tx.update(coaches).set({ userId: null }).where(eq(coaches.userId, userId));
    await tx.update(programs).set({ createdBy: null }).where(eq(programs.createdBy, userId));

    await tx.delete(authAccounts).where(eq(authAccounts.userId, userId));
    await tx.delete(authTokens).where(eq(authTokens.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(profiles).where(eq(profiles.userId, userId));
    await tx.delete(userSettings).where(eq(userSettings.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));
  });
}

/** For the settings page: whether the account has a password (OAuth-only accounts do not). */
export async function hasPassword(userId: string) {
  const row = (await db.select({ h: users.passwordHash }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).limit(1))[0];
  return Boolean(row?.h);
}
