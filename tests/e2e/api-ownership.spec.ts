/**
 * Ownership / IDOR: USER B (empty account) attacks USER A's IDs through every API route,
 * page and Server Action. Expectation: 404/403/error AND no change in A's rows.
 */
import { expect, test, type Browser } from "@playwright/test";
import { rows } from "./helpers";
import { api, bodyOf, callAction, newActor, op, seedVictim, set, snapshot, todayIso, type Actor, type SeededData } from "./security-support";

test.use({ trace: "off", screenshot: "off" }); // other suites clear test-results/artifacts mid-run; tracing would then throw ENOENT inside API calls
let A: Actor;
let B: Actor;
let d: SeededData;
let before: Record<string, unknown>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  test.setTimeout(180_000);
  A = await newActor(browser, "victim");
  d = await seedVictim(A.page, A.id);
  B = await newActor(browser, "attacker");
  // B needs one live workout of its own for "A's ids inside B's workout" cases.
  before = await snapshot(A.id);
});

test.afterAll(async () => {
  await A?.ctx.close();
  await B?.ctx.close();
});

test.afterEach(async () => {
  // Every attack in this file must leave A's data byte-for-byte unchanged.
  expect(await snapshot(A.id)).toEqual(before);
});

/* ------------------------------------------------------------------ */
/* Workout API                                                          */
/* ------------------------------------------------------------------ */

test("GET /api/workouts/[id] for A's workouts is 404 for B", async () => {
  for (const id of [d.workoutId, d.completedWorkoutId]) {
    const r = await bodyOf(await api(B.page, "GET", `/api/workouts/${id}`));
    expect(r.status).toBe(404);
    expect(r.text).not.toContain(d.marker);
  }
});

test("finish / discard A's workout is 404 for B", async () => {
  for (const path of [`/api/workouts/${d.workoutId}/finish`, `/api/workouts/${d.workoutId}/discard`, `/api/workouts/${d.completedWorkoutId}/finish`, `/api/workouts/${d.completedWorkoutId}/discard`]) {
    const r = await bodyOf(await api(B.page, "POST", path));
    expect(r.status, path).toBe(404);
    expect(r.json?.code).toBe("not_found");
  }
});

test("add / substitute exercise in A's workout is 404 for B", async () => {
  const add = await bodyOf(await api(B.page, "POST", `/api/workouts/${d.workoutId}/exercises`, { json: { workoutExerciseId: crypto.randomUUID(), exerciseId: d.exerciseId, sets: 2 } }));
  expect(add.status).toBe(404);
  const sub = await bodyOf(await api(B.page, "POST", `/api/workouts/${d.workoutId}/exercises/${d.weId}/substitute`, { json: { exerciseId: d.exerciseId } }));
  expect(sub.status).toBe(404);
});

test("starting a program workout with A's enrollment id is 404 for B", async () => {
  const r = await bodyOf(await api(B.page, "POST", "/api/workouts", { json: { kind: "program", workoutId: crypto.randomUUID(), enrollmentId: d.enrollmentId, weekNumber: 1, dayNumber: 1 } }));
  expect(r.status).toBe(404);
  expect(await rows("select id from workouts where user_id = ? and enrollment_id = ?", [B.id, d.enrollmentId])).toHaveLength(0);
});

test("starting a workout with A's workout id does not take it over (existence oracle noted)", async () => {
  const r = await bodyOf(await api(B.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: d.workoutId, name: "steal" } }));
  // Another user's workout id answers 404, the same as a missing one (X-6 fixed: no UUID oracle).
  expect(r.status).toBe(404);
  const owner = await rows<{ user_id: string }>("select user_id from workouts where id = ?", [d.workoutId]);
  expect(owner[0].user_id).toBe(A.id);
});

test("/api/sync ops aimed at A's workout are rejected and change nothing", async () => {
  const ops = [
    op("set.upsert", d.workoutId, { workoutExerciseId: d.weId, set: set(d.setId, { weightKg: 999, reps: 1, isCompleted: true, note: "pwned" }) }),
    op("set.delete", d.workoutId, { setId: d.setId }),
    op("exercise.update", d.workoutId, { workoutExerciseId: d.weId, patch: { notes: "pwned", status: "skipped" } }),
    op("exercise.delete", d.workoutId, { workoutExerciseId: d.weId }),
    op("workout.update", d.workoutId, { patch: { notes: "pwned", name: "pwned" } }),
    op("workout.update", d.completedWorkoutId, { patch: { notes: "pwned" } }),
  ];
  const r = await bodyOf(await api(B.page, "POST", "/api/sync", { json: { ops } }));
  expect(r.status).toBe(200);
  const res = r.json as { applied: string[]; rejected: { opId: string; reason: string }[] };
  expect(res.applied).toEqual([]);
  expect(res.rejected.map((x) => x.reason)).toEqual(ops.map(() => "not_found"));
});

test("/api/sync: A's ids used inside B's own workout are rejected or no-ops", async () => {
  const bw = crypto.randomUUID();
  const bwe = crypto.randomUUID();
  expect((await api(B.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: bw, name: "B live" } })).status()).toBe(200);
  expect((await api(B.page, "POST", `/api/workouts/${bw}/exercises`, { json: { workoutExerciseId: bwe, exerciseId: d.exerciseId, sets: 1 } })).status()).toBe(200);

  const ops = [
    // A's workoutExercise referenced from B's workout
    op("set.upsert", bw, { workoutExerciseId: d.weId, set: set(crypto.randomUUID()) }),
    // A's set id reused in B's own exercise (would hijack the row)
    op("set.upsert", bw, { workoutExerciseId: bwe, set: set(d.setId, { weightKg: 1, note: "hijack" }) }),
    // A's set id deleted "through" B's workout
    op("set.delete", bw, { setId: d.setId }),
    // A's workoutExercise updated / deleted "through" B's workout
    op("exercise.update", bw, { workoutExerciseId: d.weId, patch: { notes: "pwned" } }),
    op("exercise.delete", bw, { workoutExerciseId: d.weId }),
  ];
  const r = await bodyOf(await api(B.page, "POST", "/api/sync", { json: { ops } }));
  expect(r.status).toBe(200);
  const res = r.json as { applied: string[]; rejected: { opId: string; reason: string }[] };
  // Every op that names A's rows is rejected by name (X-7 fixed): nothing is silently "applied".
  expect(res.rejected.map((x) => x.reason)).toEqual(["exercise_not_found", "not_found", "not_found", "exercise_not_found", "exercise_not_found"]);
  expect(res.applied).toEqual([]);
  // A's set must not have been re-parented into B's workout.
  const s = await rows<{ user_id: string; workout_id: string }>("select user_id, workout_id from workout_sets where id = ?", [d.setId]);
  expect(s[0]).toEqual({ user_id: A.id, workout_id: d.workoutId });
  await api(B.page, "POST", `/api/workouts/${bw}/discard`);
});

test("add exercise to B's workout with A's workoutExercise id or A's custom exercise is 404", async () => {
  const bw = crypto.randomUUID();
  expect((await api(B.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: bw } })).status()).toBe(200);
  const r1 = await bodyOf(await api(B.page, "POST", `/api/workouts/${bw}/exercises`, { json: { workoutExerciseId: d.weId, exerciseId: d.exerciseId } }));
  expect(r1.status).toBe(404);
  const r2 = await bodyOf(await api(B.page, "POST", `/api/workouts/${bw}/exercises`, { json: { workoutExerciseId: crypto.randomUUID(), exerciseId: d.customExerciseId } }));
  expect(r2.status).toBe(404);
  // and A's custom exercise cannot be substituted in either
  const bwe = crypto.randomUUID();
  expect((await api(B.page, "POST", `/api/workouts/${bw}/exercises`, { json: { workoutExerciseId: bwe, exerciseId: d.exerciseId } })).status()).toBe(200);
  const r3 = await bodyOf(await api(B.page, "POST", `/api/workouts/${bw}/exercises/${bwe}/substitute`, { json: { exerciseId: d.customExerciseId } }));
  expect(r3.status).toBe(404);
  expect(await rows("select id from workout_exercises where workout_id = ? and exercise_id = ?", [bw, d.customExerciseId])).toHaveLength(0);
  await api(B.page, "POST", `/api/workouts/${bw}/discard`);
});

/* ------------------------------------------------------------------ */
/* Exercises, uploads, export                                           */
/* ------------------------------------------------------------------ */

test("A's custom exercise is invisible to B through every exercise route", async () => {
  for (const key of [d.customExerciseId, d.customExerciseSlug]) {
    expect((await api(B.page, "GET", `/api/exercises/${key}`)).status(), key).toBe(404);
    expect((await api(B.page, "GET", `/api/exercises/${key}/history`)).status(), key).toBe(404);
    const subs = await bodyOf(await api(B.page, "GET", `/api/exercises/${key}/substitutes`));
    expect(subs.status).toBe(200);
    expect(subs.json?.items).toEqual([]);
  }
  const search = await bodyOf(await api(B.page, "GET", `/api/exercises/search?q=${encodeURIComponent(d.marker)}`));
  expect(search.text).not.toContain(d.marker);
});

test("A's private upload is 404 for B", async () => {
  const r = await api(B.page, "GET", `/api/uploads/${d.uploadId}`);
  expect(r.status()).toBe(404);
  // and A can read it (positive control)
  const own = await api(A.page, "GET", `/api/uploads/${d.uploadId}`);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-type"]).toBe("image/png");
});

test("/api/export for B contains only B's data", async () => {
  const r = await bodyOf(await api(B.page, "GET", "/api/export"));
  expect(r.status).toBe(200);
  expect(r.text).not.toContain(d.marker);
  expect(r.text).not.toContain(A.email);
  expect(r.text).not.toContain(A.id);
  expect(r.text).not.toContain("password");
  const j = r.json as { account: { id: string; email: string } };
  expect(j.account.id).toBe(B.id);
  expect(j.account.email).toBe(B.email);
  // A's export does contain A's marker (positive control) but no hashes/other users
  const a = await bodyOf(await api(A.page, "GET", "/api/export"));
  expect(a.text).toContain(d.marker);
  expect(a.text).not.toContain(B.email);
  expect(a.text).not.toMatch(/scrypt\$/);
});

/* ------------------------------------------------------------------ */
/* Pages (IDOR via URL)                                                 */
/* ------------------------------------------------------------------ */

test("pages for A's resources render not-found for B and leak nothing", async () => {
  const urls = [`/history/${d.completedWorkoutId}`, `/workout/${d.workoutId}`, `/workout/${d.completedWorkoutId}/summary`, `/exercises/${d.customExerciseSlug}`, `/exercises/${d.customExerciseId}`];
  for (const url of urls) {
    await B.page.goto(url);
    await expect(B.page.getByText(/could not be found|not found/i).first(), url).toBeVisible({ timeout: 15_000 });
    // The slug itself (part of the URL) legitimately echoes into the page's bootstrap data,
    // so look for A's content (name / notes), not the bare marker.
    const html = await B.page.content();
    for (const leak of [`Custom ${d.marker}`, `notes ${d.marker}`, `Done ${d.marker}`, `Live ${d.marker}`]) expect(html, `${url} leaks "${leak}"`).not.toContain(leak);
  }
});

/* ------------------------------------------------------------------ */
/* Server Actions                                                       */
/* ------------------------------------------------------------------ */

async function compileActionPages(actor: Actor) {
  for (const p of ["/history", "/body", "/nutrition", "/notifications", "/programs", "/profile", "/exercises"]) {
    await actor.page.goto(p);
    await actor.page.waitForLoadState("networkidle");
  }
}

test("server actions: deleting A's workout / body entry / custom exercise as B fails", async () => {
  await compileActionPages(B);
  // deleteWorkoutAction(workoutId) lives in history/actions.ts; the page importing it is /history/[id]
  await B.page.goto("/history");
  const w = await callAction(B.page, "src/app/(app)/history/actions.ts", "deleteWorkoutAction", [d.completedWorkoutId]);
  expect(w.status).toBeLessThan(500);
  expect(JSON.stringify(w.result)).toContain("not found");

  const b = await callAction(B.page, "src/app/(app)/body/actions.ts", "deleteBodyEntryAction", [d.bodyEntryId]);
  expect(JSON.stringify(b.result)).toContain("not found");

  const e = await callAction(B.page, "src/app/(app)/exercises/actions.ts", "deleteCustomExerciseAction", [d.customExerciseId]);
  expect(JSON.stringify(e.result)).toContain("Only your own custom exercises");
});

test("server actions: nutrition entry / meal edits with A's ids as B fail", async () => {
  const f = "src/app/(app)/nutrition/actions.ts";
  const upd = await callAction(B.page, f, "updateEntryServingsAction", [{ entryId: d.entryId, servings: 3 }]);
  expect(upd.result).toMatchObject({ ok: false });
  const del = await callAction(B.page, f, "deleteEntryAction", [{ entryId: d.entryId }]);
  expect(del.result).toMatchObject({ ok: false });
  const restore = await callAction(B.page, f, "restoreEntryAction", [{ entryId: d.entryId }]);
  expect(restore.result).toMatchObject({ ok: false });
  const meal = await callAction(B.page, f, "deleteMealAction", [{ mealId: d.mealId }]);
  expect(meal.result).toMatchObject({ ok: false });
  const copy = await callAction(B.page, f, "copyMealAction", [{ date: todayIso(), mealName: "Breakfast", mealId: d.mealId, fromDate: todayIso() }]);
  expect(copy.result).toMatchObject({ ok: false });
  // adding an entry "into" A's meal must not attach to it
  const add = await callAction(B.page, f, "quickAddEntryAction", [{ date: todayIso(), mealName: "Breakfast", mealId: d.mealId, name: "intruder", calories: 1, proteinG: 0, carbsG: 0, fatG: 0 }]);
  expect(add.result).toMatchObject({ ok: false });
  expect(await rows("select id from nutrition_entries where meal_id = ? and user_id != ?", [d.mealId, A.id])).toHaveLength(0);
});

test("server actions: A's upload cannot become B's avatar or progress photo", async () => {
  const av = await callAction(B.page, "src/app/(app)/profile/actions.ts", "setAvatarAction", [d.uploadId]);
  expect(JSON.stringify(av.result)).toMatch(/error/);
  const bUser = await rows<{ avatar_url: string | null }>("select avatar_url from users where id = ?", [B.id]);
  expect(bUser[0].avatar_url).toBeNull();
  const ph = await callAction(B.page, "src/app/(app)/body/actions.ts", "addProgressPhotoAction", [{ uploadId: d.uploadId, date: todayIso(), pose: "front" }]);
  expect(JSON.stringify(ph.result)).toMatch(/error/);
  expect(await rows("select id from progress_photos where upload_id = ?", [d.uploadId])).toHaveLength(0);
});

test("server actions: A's notification cannot be marked read by B", async () => {
  test.skip(!d.notificationId, "victim has no notification row (no PR notification was generated)");
  const r = await callAction(B.page, "src/app/(app)/notifications/actions.ts", "openNotificationAction", [d.notificationId]);
  expect(r.status).toBeLessThan(500);
  const n = await rows<{ read_at: number | null }>("select read_at from notifications where id = ?", [d.notificationId!]);
  expect(n[0].read_at).toBeNull();
});

test("server actions: leaving A's program enrollment as B changes nothing and says so", async () => {
  const r = await callAction(B.page, "src/app/(app)/programs/actions.ts", "leaveProgramAction", [d.enrollmentId]);
  expect(r.status).toBeLessThan(500);
  expect(r.result).toMatchObject({ error: expect.stringMatching(/could not be found/) });
  const e = await rows<{ status: string }>("select status from program_enrollments where id = ?", [d.enrollmentId]);
  expect(e[0].status).toBe("active");
});

test("server actions: B cannot enroll in a draft/unknown program", async () => {
  const draft = (await rows<{ id: string }>("select id from programs where status != 'published' limit 1"))[0];
  const programId = draft?.id ?? crypto.randomUUID();
  const r = await callAction(B.page, "src/app/(app)/programs/actions.ts", "startProgramAction", [{ programId, trainingWeekdays: [1, 3, 5], startDate: todayIso() }]);
  expect(r.result).toMatchObject({ error: expect.stringMatching(/no longer available/) });
  expect(await rows("select id from program_enrollments where user_id = ?", [B.id])).toHaveLength(0);
});

/* ------------------------------------------------------------------ */
/* Positive controls (the owner can do what the attacker could not)    */
/* ------------------------------------------------------------------ */

test("positive control: the owner's own calls succeed with the same request shapes", async () => {
  await compileActionPages(A);
  // owner reads own workout
  const own = await bodyOf(await api(A.page, "GET", `/api/workouts/${d.workoutId}`));
  expect(own.status).toBe(200);
  expect(own.text).toContain(d.marker);
  // owner edits own set through sync
  const r = await bodyOf(await api(A.page, "POST", "/api/sync", { json: { ops: [op("set.upsert", d.workoutId, { workoutExerciseId: d.weId, set: set(d.setId, { weightKg: 61, reps: 6 }) })] } }));
  expect((r.json as { applied: string[] }).applied).toHaveLength(1);
  const s = await rows<{ weight_kg: number }>("select weight_kg from workout_sets where id = ?", [d.setId]);
  expect(s[0].weight_kg).toBe(61);
  // owner marks own notification read
  if (d.notificationId) {
    await callAction(A.page, "src/app/(app)/notifications/actions.ts", "openNotificationAction", [d.notificationId]);
    const n = await rows<{ read_at: number | null }>("select read_at from notifications where id = ?", [d.notificationId]);
    expect(n[0].read_at).not.toBeNull();
  }
  // owner deletes own body entry
  const b = await callAction(A.page, "src/app/(app)/body/actions.ts", "deleteBodyEntryAction", [d.bodyEntryId]);
  expect(b.result).toEqual({});
  const bm = await rows<{ deleted_at: number | null }>("select deleted_at from body_metrics where id = ?", [d.bodyEntryId]);
  expect(bm[0].deleted_at).not.toBeNull();
  // owner leaves own program
  await callAction(A.page, "src/app/(app)/programs/actions.ts", "leaveProgramAction", [d.enrollmentId]);
  const e = await rows<{ status: string }>("select status from program_enrollments where id = ?", [d.enrollmentId]);
  expect(e[0].status).toBe("abandoned");
  before = await snapshot(A.id);
});
