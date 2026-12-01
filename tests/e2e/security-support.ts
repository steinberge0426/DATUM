/**
 * Shared helpers for the security / API specs (tests/e2e/security*.spec.ts, api*.spec.ts).
 *
 * - Every actor gets its own browser context with a unique X-Forwarded-For so auth rate-limit
 *   buckets never collide with other test suites running against the same dev server.
 * - Server Actions are invoked raw (Next-Action header) so a test can replay an action with
 *   another user's IDs exactly as an attacker would; the action ID is read from the dev
 *   server's server-reference manifest after the importing page has been compiled.
 * - Database reads are the oracle: a negative test asserts that the victim's rows are unchanged.
 */
import { expect, type APIResponse, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { rows, signUp, uniqueEmail, userIdByEmail, PASSWORD } from "./helpers";

export const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const FOREIGN_ORIGIN = "https://evil.example";
export { PASSWORD };

/* ---------- actors ---------- */

/**
 * A unique private-range IP for X-Forwarded-For (see finding X-2 on the client-controlled key).
 * Random /16 per process plus a counter: auth buckets are per address and persist for up to an
 * hour in the shared dev database, so addresses must not repeat across runs.
 */
const ipBase = `10.${1 + Math.floor(Math.random() * 254)}.${Math.floor(Math.random() * 256)}`;
let ipCounter = Math.floor(Math.random() * 100);
export function fakeIp() {
  ipCounter += 1;
  if (ipCounter > 250) throw new Error("fakeIp: too many addresses for one process");
  return `${ipBase}.${ipCounter}`;
}

export type Actor = { ctx: BrowserContext; page: Page; email: string; password: string; id: string; ip: string };

export async function newContext(browser: Browser, ip = fakeIp()): Promise<{ ctx: BrowserContext; page: Page; ip: string }> {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await ctx.newPage();
  return { ctx, page, ip };
}

export async function newActor(browser: Browser, tag: string): Promise<Actor> {
  const { ctx, page, ip } = await newContext(browser);
  const { email, password } = await signUp(page, { email: uniqueEmail(tag), name: `Sec ${tag}` });
  const id = await userIdByEmail(email);
  return { ctx, page, email, password, id, ip };
}

/* ---------- HTTP ---------- */

type ApiOpts = { json?: unknown; raw?: string | Buffer; headers?: Record<string, string>; origin?: string | null; multipart?: Record<string, unknown> };

/** API call through the page's cookie jar. Sends a same-origin Origin header unless origin is null. */
export async function api(page: Page, method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH", path: string, opts: ApiOpts = {}): Promise<APIResponse> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
  const init: Parameters<Page["request"]["fetch"]>[1] = { method, headers };
  if (opts.json !== undefined) init.data = opts.json;
  if (opts.raw !== undefined) {
    // A string would be re-serialised as a JSON string by Playwright; a Buffer is sent as-is.
    init.data = typeof opts.raw === "string" ? Buffer.from(opts.raw) : opts.raw;
    if (!headers["content-type"]) headers["content-type"] = "application/json";
  }
  if (opts.multipart) init.multipart = opts.multipart as never;
  return page.request.fetch(path, init);
}

export async function bodyOf(res: APIResponse): Promise<{ status: number; json: Record<string, unknown> | null; text: string }> {
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status(), json, text };
}

/* ---------- Server Actions (raw) ---------- */

type ManifestEntry = { workers: Record<string, unknown>; filename: string; exportedName: string };

function manifest(): Record<string, ManifestEntry> {
  const m = JSON.parse(readFileSync(".next/dev/server/server-reference-manifest.json", "utf8"));
  return m.node as Record<string, ManifestEntry>;
}

/** URL of the first page that imports the action, derived from the manifest worker key. */
function pageUrl(workerKey: string): string {
  // "app/(app)/nutrition/page" -> "/nutrition"
  const p = workerKey
    .replace(/^app/, "")
    .replace(/\/page$/, "")
    .split("/")
    .filter((seg) => seg && !/^\(.*\)$/.test(seg))
    .join("/");
  return `/${p}`;
}

/** Finds a Server Action's ID. The importing page must have been compiled (visit it first). */
export function actionRef(filename: string, exportedName: string): { id: string; url: string } {
  for (const [id, v] of Object.entries(manifest())) {
    if (v.filename === filename && v.exportedName === exportedName) {
      const worker = Object.keys(v.workers)[0];
      return { id, url: pageUrl(worker) };
    }
  }
  throw new Error(`Server action ${filename}#${exportedName} is not in the manifest yet; visit its page first.`);
}

export type ActionCall = { status: number; text: string; /** First JSON object literal found in the flight response that looks like the action's return value. */ result: unknown };

/**
 * Invokes a Server Action the way the React client does: POST to the page with a
 * `Next-Action` header and a JSON array of arguments.
 */
export async function callAction(
  page: Page,
  filename: string,
  exportedName: string,
  args: unknown[],
  opts: { origin?: string | null; url?: string } = {},
): Promise<ActionCall> {
  const ref = actionRef(filename, exportedName);
  const headers: Record<string, string> = {
    "next-action": ref.id,
    "content-type": "text/plain;charset=UTF-8",
    accept: "text/x-component",
  };
  if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
  const res = await page.request.post(opts.url ?? ref.url, { headers, data: JSON.stringify(args), maxRedirects: 0 });
  const text = await res.text();
  return { status: res.status(), text, result: extractActionResult(text) };
}

/**
 * The action's return value: flight row 0 is `{"a":"$@N",...}` and row N holds the value.
 * Falls back to the last plain-JSON row for responses without that envelope.
 */
function extractActionResult(flight: string): unknown {
  const lines = flight.split("\n").filter(Boolean);
  // A row id can appear several times (e.g. `1:D"$2"` debug info before `1:{...}`): take the
  // JSON payload, skipping tagged chunks that start with a letter.
  const row = (id: string) =>
    lines
      .filter((l) => l.startsWith(`${id}:`))
      .map((l) => l.slice(id.length + 1))
      .filter((p) => !/^[A-Za-z]/.test(p))
      .pop();
  const head = row("0") ?? "";
  const m = /^\{"a":"\$@([0-9a-f]+)"/.exec(head);
  if (m) {
    const payload = row(m[1]);
    if (payload !== undefined) {
      try {
        return JSON.parse(payload);
      } catch {
        return payload;
      }
    }
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^[0-9a-f]+:(.*)$/.exec(lines[i]);
    if (!m) continue;
    const payload = m[1];
    if (/^[IHE]/.test(payload)) continue; // module refs, hints, errors
    try {
      return JSON.parse(payload);
    } catch {
      /* keep looking */
    }
  }
  return undefined;
}

/* ---------- fixtures ---------- */

/** A 1x1 transparent PNG (67 bytes). */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

export type SeededData = {
  workoutId: string; // in progress
  weId: string;
  setId: string;
  completedWorkoutId: string;
  completedWeId: string;
  completedSetId: string;
  exerciseId: string; // library exercise used in the workouts
  bodyEntryId: string;
  mealId: string;
  entryId: string;
  customExerciseId: string;
  customExerciseSlug: string;
  uploadId: string;
  enrollmentId: string;
  notificationId: string | null;
  marker: string;
};

export const todayIso = () => new Date().toISOString().slice(0, 10);

/** Creates realistic data for a victim user through the app's own API, actions and forms. */
export async function seedVictim(page: Page, userId: string): Promise<SeededData> {
  const marker = `mk${Math.random().toString(36).slice(2, 10)}`;
  const search = await (await api(page, "GET", "/api/exercises/search?q=bench")).json();
  const exerciseId: string = search.items[0].id;

  // 1) Two completed workouts; the second beats the first, so finishing it writes a PR and a
  //    personal_record notification (a PR needs a previous value to be celebrated).
  const completeWorkout = async (name: string, weightKg: number) => {
    const wId = crypto.randomUUID();
    const we = crypto.randomUUID();
    const sId = crypto.randomUUID();
    expect((await api(page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: wId, name } })).status()).toBe(200);
    expect((await api(page, "POST", `/api/workouts/${wId}/exercises`, { json: { workoutExerciseId: we, exerciseId, sets: 1 } })).status()).toBe(200);
    const syncRes = await api(page, "POST", "/api/sync", {
      json: {
        ops: [
          { opId: crypto.randomUUID(), ts: Date.now(), type: "set.upsert", workoutId: wId, workoutExerciseId: we, set: set(sId, { weightKg, reps: 8, isCompleted: true, note: `note ${marker}` }) },
          { opId: crypto.randomUUID(), ts: Date.now(), type: "workout.update", workoutId: wId, patch: { notes: `workout notes ${marker}` } },
        ],
      },
    });
    expect(syncRes.status()).toBe(200);
    expect((await api(page, "POST", `/api/workouts/${wId}/finish`)).status()).toBe(200);
    return { wId, we, sId };
  };
  await completeWorkout(`Done0 ${marker}`, 50);
  const { wId: completedWorkoutId, we: completedWeId, sId: completedSetId } = await completeWorkout(`Done ${marker}`, 60);

  // 2) An in-progress workout with one pending set.
  const workoutId = crypto.randomUUID();
  const weId = crypto.randomUUID();
  expect((await api(page, "POST", "/api/workouts", { json: { kind: "empty", workoutId, name: `Live ${marker}` } })).status()).toBe(200);
  expect((await api(page, "POST", `/api/workouts/${workoutId}/exercises`, { json: { workoutExerciseId: weId, exerciseId, sets: 2 } })).status()).toBe(200);
  const state = await (await api(page, "GET", `/api/workouts/${workoutId}`)).json();
  const setId: string = state.exercises[0].sets[0].id;

  // 3) Body entry through the form.
  await page.goto("/body");
  await page.locator('input[name="weight"]').fill("82.5");
  await page.getByRole("button", { name: /save weigh-in/i }).click();
  await expect.poll(async () => (await rows("select id from body_metrics where user_id = ? and deleted_at is null", [userId])).length, { timeout: 15_000 }).toBe(1);
  const bodyEntryId = (await rows<{ id: string }>("select id from body_metrics where user_id = ? and deleted_at is null", [userId]))[0].id;

  // 4) Nutrition entry through the server action (compiles the nutrition page first).
  await page.goto("/nutrition");
  await page.waitForLoadState("networkidle");
  const add = await callAction(page, "src/app/(app)/nutrition/actions.ts", "quickAddEntryAction", [
    { date: todayIso(), mealName: "Breakfast", name: `Oats ${marker}`, calories: 300, proteinG: 10, carbsG: 50, fatG: 5 },
  ]);
  expect(add.status, add.text.slice(0, 300)).toBe(200);
  const entry = (await rows<{ id: string; meal_id: string }>("select id, meal_id from nutrition_entries where user_id = ? and deleted_at is null", [userId]))[0];
  expect(entry, "nutrition entry created").toBeTruthy();

  // 5) Custom exercise through the form.
  await page.goto("/exercises/new");
  await page.locator('input[name="name"]').fill(`Custom ${marker}`);
  // The muscle checkboxes are sr-only; a DOM-level click toggles them on every viewport.
  const muscle = page.locator('input[name="primaryMuscles"]').first();
  await muscle.evaluate((el) => (el as HTMLInputElement).click());
  await expect(muscle).toBeChecked();
  await page.locator('select[name="equipment"]').selectOption({ index: 1 });
  await page.locator('select[name="bodyRegion"]').selectOption("upper");
  await page.locator('textarea[name="notes"]').fill(`custom notes ${marker}`);
  await page.getByRole("button", { name: /save exercise/i }).click();
  await page.waitForURL((u) => /\/exercises\/(?!new)/.test(u.pathname), { timeout: 20_000 });
  const custom = (await rows<{ id: string; slug: string }>("select id, slug from exercises where owner_user_id = ? and deleted_at is null", [userId]))[0];
  expect(custom, "custom exercise created").toBeTruthy();

  // 6) A private upload (progress photo).
  const up = await api(page, "POST", "/api/uploads", {
    multipart: { purpose: "progress_photo", file: { name: "me.png", mimeType: "image/png", buffer: TINY_PNG } },
  });
  expect(up.status(), await up.text()).toBe(200);
  const uploadId: string = (await up.json()).id;

  // 7) Program enrollment via the action.
  const program = (await rows<{ id: string; slug: string; days_per_week: number; default_weekdays: string }>("select id, slug, days_per_week, default_weekdays from programs where status = 'published' and deleted_at is null limit 1"))[0];
  // The enrol action is imported by the program detail page: compile it so the action is in the dev manifest.
  await page.goto(`/programs/${program.slug}`);
  await page.waitForLoadState("networkidle");
  const start = await callAction(page, "src/app/(app)/programs/actions.ts", "startProgramAction", [
    { programId: program.id, trainingWeekdays: JSON.parse(program.default_weekdays), startDate: todayIso() },
  ]);
  expect([200, 303].includes(start.status), start.text.slice(0, 200)).toBe(true);
  const enrollment = (await rows<{ id: string }>("select id from program_enrollments where user_id = ? and status = 'active'", [userId]))[0];
  expect(enrollment, "enrollment created").toBeTruthy();

  const notif = (await rows<{ id: string }>("select id from notifications where user_id = ? and read_at is null limit 1", [userId]))[0];

  return {
    workoutId,
    weId,
    setId,
    completedWorkoutId,
    completedWeId,
    completedSetId,
    exerciseId,
    bodyEntryId,
    mealId: entry.meal_id,
    entryId: entry.id,
    customExerciseId: custom.id,
    customExerciseSlug: custom.slug,
    uploadId,
    enrollmentId: enrollment.id,
    notificationId: notif?.id ?? null,
    marker,
  };
}

/** A full sync set payload with sane defaults. */
export function set(id: string, over: Partial<Record<string, unknown>> = {}) {
  return {
    id,
    position: 1,
    setType: "working",
    parentSetId: null,
    weightKg: 50,
    reps: 5,
    rir: 2,
    rpe: null,
    durationSec: null,
    distanceM: null,
    calories: null,
    note: null,
    targetRepsMin: 5,
    targetRepsMax: 8,
    targetWeightKg: 50,
    targetRir: 2,
    isCompleted: true,
    completedAt: Date.now(),
    clientUpdatedAt: Date.now(),
    ...over,
  };
}

export function op(type: string, workoutId: string, extra: Record<string, unknown> = {}) {
  return { opId: crypto.randomUUID(), ts: Date.now(), type, workoutId, ...extra };
}

/* ---------- DB snapshots ---------- */

/** A compact fingerprint of everything a user owns, to prove "no change" after an attack. */
export async function snapshot(userId: string): Promise<Record<string, unknown>> {
  const q = async (sql: string) => JSON.stringify(await rows(sql, [userId]));
  return {
    workouts: await q("select id, status, name, notes, deleted_at, total_sets from workouts where user_id = ? order by id"),
    workoutExercises: await q("select id, exercise_id, status, notes, deleted_at, position from workout_exercises where user_id = ? order by id"),
    sets: await q("select id, weight_kg, reps, note, is_completed, deleted_at from workout_sets where user_id = ? order by id"),
    body: await q("select id, weight_kg, deleted_at from body_metrics where user_id = ? order by id"),
    photos: await q("select id, deleted_at from progress_photos where user_id = ? order by id"),
    meals: await q("select id, name, deleted_at from meals where user_id = ? order by id"),
    entries: await q("select id, name, servings, calories, deleted_at from nutrition_entries where user_id = ? order by id"),
    exercises: await q("select id, name, deleted_at from exercises where owner_user_id = ? order by id"),
    uploads: await q("select id, deleted_at from uploads where user_id = ? order by id"),
    enrollments: await q("select id, status from program_enrollments where user_id = ? order by id"),
    notifications: await q("select id, read_at from notifications where user_id = ? order by id"),
    user: await q("select id, email, name, avatar_url from users where id = ?"),
  };
}
