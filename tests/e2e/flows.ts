/**
 * Reusable user flows for the journey specs: onboarding, enrolling, training-mode
 * interactions and read-only database lookups. Everything goes through the UI the way a
 * lifter would; the DB helpers only verify what the UI claims.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { dbClient, rows } from "./helpers";

/* ------------------------------------------------------------------ */
/* Onboarding and programs                                             */
/* ------------------------------------------------------------------ */

export type OnboardOpts = {
  goal?: RegExp;
  level?: RegExp;
  days?: 2 | 3 | 4 | 5 | 6;
  location?: RegExp;
  units: "metric" | "imperial";
  /** Typed in the chosen units. */
  bodyweight?: string;
  /** cm for metric, { ft, in } for imperial. */
  height?: string | { ft: string; in: string };
};

/** Answer the eight onboarding questions. Ends on /onboarding/recommendations. */
export async function onboard(page: Page, opts: OnboardOpts) {
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/training for/i);
  // Every step has an explicit Continue (owner decision): pick, then move on.
  const next = () => main.getByRole("button", { name: "Continue" }).click();
  await main.getByRole("radio", { name: opts.goal ?? /get stronger/i }).click();
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/been lifting/i);
  await main.getByRole("radio", { name: opts.level ?? /beginner/i }).click();
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/days a week/i);
  await main.getByRole("radio", { name: new RegExp(`^${opts.days ?? 3} days a week$`) }).click();
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/where do you train/i);
  await main.getByRole("radio", { name: opts.location ?? /home gym/i }).click();
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/equipment/i);
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/units/i);
  await main.getByRole("radio", { name: opts.units === "metric" ? /^Metric/ : /^Imperial/ }).click();
  await next();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/weigh today/i);
  if (opts.bodyweight) await main.getByRole("textbox", { name: /^Bodyweight/ }).fill(opts.bodyweight);
  await main.getByRole("button", { name: "Continue" }).click();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/how tall/i);
  if (opts.height) {
    if (typeof opts.height === "string") await main.getByRole("textbox", { name: /^Height/ }).fill(opts.height);
    else {
      await main.getByRole("textbox", { name: "Feet" }).fill(opts.height.ft);
      await main.getByRole("textbox", { name: "Inches" }).fill(opts.height.in);
    }
  }
  await main.getByRole("button", { name: "See my programs" }).click();
  await page.waitForURL(/\/onboarding\/recommendations/, { timeout: 20_000 });
}

/** From /onboarding/recommendations, start a program on its default days (lands on home). */
export async function startRecommended(page: Page, programName: string) {
  await page.getByRole("button", { name: `Start ${programName}` }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 20_000 });
}

/** Start a program from its page with the default training days and today's date. */
export async function enroll(page: Page, slug: string) {
  await page.goto(`/programs/${slug}`);
  const aside = page.getByRole("complementary");
  const btn = aside.getByRole("button", { name: /^(Start|Restart) program$/ });
  await btn.click();
  const dialog = page.getByRole("dialog");
  if (await dialog.isVisible().catch(() => false)) {
    await dialog.getByRole("button", { name: /^Start / }).click();
  }
  await page.waitForURL((u) => u.pathname === "/", { timeout: 20_000 });
}

/* ------------------------------------------------------------------ */
/* Training mode                                                       */
/* ------------------------------------------------------------------ */

const WORKOUT_URL = /\/workout\/[0-9a-f-]{36}$/;

export function workoutIdFromUrl(page: Page) {
  const m = /\/workout\/([0-9a-f-]{36})/.exec(page.url());
  if (!m) throw new Error(`Not on a workout page: ${page.url()}`);
  return m[1];
}

/** From the home page, start whatever session the dashboard offers for today. */
export async function startTodaysWorkout(page: Page, firstExercise?: string): Promise<string> {
  await page.goto("/");
  await page
    .locator("main")
    .getByRole("button", { name: /^(Start workout|Start make-up workout|Start next workout early|Start .* today|Train .* today instead)$/ })
    .first()
    .click();
  // The first visit on a fresh dev server compiles the workout route (10–40 s on a busy machine).
  await page.waitForURL(WORKOUT_URL, { timeout: 60_000 });
  await waitForWorkoutMode(page, firstExercise);
  return workoutIdFromUrl(page);
}

export async function waitForWorkoutMode(page: Page, firstExercise?: string) {
  await expect(page.getByRole("progressbar", { name: "Sets completed" })).toBeVisible({ timeout: 20_000 });
  if (firstExercise) await expect(page.getByRole("heading", { level: 2, name: firstExercise })).toBeVisible();
}

export function exerciseCard(page: Page, exercise: string): Locator {
  return page.getByRole("article", { name: exercise });
}

export function setsList(page: Page, exercise: string): Locator {
  return page.getByRole("list", { name: `${exercise} sets` });
}

export function weightInput(page: Page, exercise: string, label: string | number, unit: "kg" | "lb"): Locator {
  return setsList(page, exercise).getByRole("textbox", { name: `Set ${label} weight in ${unit}` });
}

export function repsInput(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("textbox", { name: `Set ${label} reps` });
}

export function completeButton(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("button", { name: `Complete set ${label}` });
}

export function completedButton(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("button", { name: `Set ${label} completed. Tap to undo.` });
}

export function effortGroup(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("radiogroup", { name: new RegExp(`^(Reps in reserve|Rate of perceived exertion) for set ${label}$`) });
}

export function restTimer(page: Page): Locator {
  return page.getByRole("timer");
}

/** Type a value and commit it with Enter (the field saves on blur). */
export async function typeValue(input: Locator, value: string) {
  await input.click();
  await input.fill(value);
  await input.press("Enter");
}

export async function fillSet(page: Page, exercise: string, label: string | number, v: { weight?: string; reps?: string }, unit: "kg" | "lb" = "kg") {
  if (v.weight !== undefined) await typeValue(weightInput(page, exercise, label, unit), v.weight);
  if (v.reps !== undefined) await typeValue(repsInput(page, exercise, label), v.reps);
}

/** Dismiss the rest timer if it is showing. */
export async function skipRest(page: Page) {
  const timer = restTimer(page);
  if (await timer.isVisible().catch(() => false)) {
    await timer.getByRole("button", { name: /^(Skip rest|Next set)$/ }).click();
    await expect(timer).toBeHidden();
  }
}

export async function completeSet(page: Page, exercise: string, label: string | number, opts: { skipRest?: boolean } = {}) {
  await completeButton(page, exercise, label).click();
  await expect(completedButton(page, exercise, label)).toBeVisible();
  if (opts.skipRest !== false) await skipRest(page);
}

/** Fill and tick one set. */
export async function logSet(page: Page, exercise: string, label: string | number, v: { weight?: string; reps?: string; rir?: string }, unit: "kg" | "lb" = "kg") {
  await fillSet(page, exercise, label, v, unit);
  await completeSet(page, exercise, label);
  if (v.rir) await effortGroup(page, exercise, label).getByRole("radio", { name: v.rir, exact: true }).click();
}

/** Log the main (numbered) working sets 1..count with the same load. */
export async function logWorkingSets(page: Page, exercise: string, count: number, weight: string, reps: string, unit: "kg" | "lb" = "kg", rir?: string) {
  for (let i = 1; i <= count; i++) await logSet(page, exercise, i, { weight, reps, rir }, unit);
}

/** Move the pager to the next / previous exercise block. */
export async function nextExercise(page: Page) {
  await page.getByRole("button", { name: /^Next$/ }).click();
}
export async function prevExercise(page: Page) {
  await page.getByRole("button", { name: /^Prev$/ }).click();
}

/** Open the Finish sheet and confirm. Resolves with the workout id once the summary is shown. */
export async function finishWorkout(page: Page): Promise<string> {
  const id = workoutIdFromUrl(page);
  await page.locator("header").getByRole("button", { name: "Finish" }).click();
  const dialog = page.getByRole("dialog", { name: "Finish workout?" });
  await dialog.getByRole("button", { name: "Finish workout" }).click();
  // Same for the summary route's first compile.
  await page.waitForURL(new RegExp(`/workout/${id}/summary$`), { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return id;
}

/* ------------------------------------------------------------------ */
/* Whole sessions                                                      */
/* ------------------------------------------------------------------ */

export type PlanItem = { name: string; sets: number; weight?: string; reps?: string; rir?: string; unit?: "kg" | "lb"; duration?: string; distance?: string };

export function durationInput(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("textbox", { name: `Set ${label} duration in seconds` });
}

/** The optional load beside a carry's metres (S-37). */
export function loadInput(page: Page, exercise: string, label: string | number, unit = "kg"): Locator {
  return setsList(page, exercise).getByRole("textbox", { name: `Set ${label} load in ${unit}` });
}

export function distanceInput(page: Page, exercise: string, label: string | number): Locator {
  return setsList(page, exercise).getByRole("textbox", { name: `Set ${label} distance in metres` });
}

/** Timed hold: type the seconds and tick. */
export async function logHold(page: Page, exercise: string, label: string | number, seconds: string) {
  await typeValue(durationInput(page, exercise, label), seconds);
  await completeSet(page, exercise, label);
}

/** Carry: type the metres and tick (distance sets have no rep field). */
export async function logCarry(page: Page, exercise: string, label: string | number, metres: string) {
  await typeValue(distanceInput(page, exercise, label), metres);
  await completeSet(page, exercise, label);
}

/** Open the Finish sheet and discard the live workout (back on home). */
export async function discardWorkout(page: Page) {
  await page.locator("header").getByRole("button", { name: "Finish" }).click();
  const dialog = page.getByRole("dialog", { name: "Finish workout?" });
  await dialog.getByRole("button", { name: "Discard workout" }).click();
  await dialog.getByRole("button", { name: "Discard", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 20_000 });
}

/** Bring the pager to the block that holds `exercise` (sessions have at most ~8 blocks). */
export async function goToExercise(page: Page, exercise: string) {
  const heading = page.getByRole("heading", { level: 2, name: exercise });
  if (await heading.isVisible().catch(() => false)) return;
  // The pager button ("02/04") opens the exercise list; pick the block by name.
  await page.getByRole("button", { name: /^\d+ of \d+$/ }).click();
  const list = page.getByRole("dialog", { name: "Exercises" });
  await list.getByRole("button").filter({ hasText: exercise }).first().click();
  await expect(list).toBeHidden();
  await expect(heading).toBeVisible();
}

/**
 * Log the working sets of each planned exercise in order (warm-ups untouched), moving the
 * clock on a little per set so timestamps stay ordered, then finish. Returns the workout id.
 */
export async function runSession(page: Page, clock: { advance: (s: number) => Promise<void> }, plan: PlanItem[], opts: { finish?: boolean } = {}) {
  const id = workoutIdFromUrl(page);
  for (const item of plan) {
    await goToExercise(page, item.name);
    for (let i = 1; i <= item.sets; i++) {
      await clock.advance(90);
      if (item.duration) await logHold(page, item.name, i, item.duration);
      else if (item.distance) await logCarry(page, item.name, i, item.distance);
      else await logSet(page, item.name, i, { weight: item.weight, reps: item.reps, rir: item.rir }, item.unit ?? "kg");
    }
  }
  if (opts.finish === false) return id;
  await clock.advance(120);
  await finishWorkout(page);
  return id;
}

/* ------------------------------------------------------------------ */
/* Database (read-only)                                                */
/* ------------------------------------------------------------------ */

export type SetRow = {
  id: string;
  exercise_slug: string;
  set_type: string;
  position: number;
  weight_kg: number | null;
  reps: number | null;
  rir: number | null;
  is_completed: number;
  deleted_at: number | null;
  note: string | null;
};

export async function dbWorkout(id: string) {
  const r = await rows<{
    id: string;
    status: string;
    name: string;
    week_number: number | null;
    day_number: number | null;
    scheduled_date: string | null;
    duration_sec: number | null;
    total_sets: number | null;
    total_volume_kg: number | null;
    pr_count: number | null;
    notes: string | null;
    started_at: number;
    completed_at: number | null;
  }>("select id,status,name,week_number,day_number,scheduled_date,duration_sec,total_sets,total_volume_kg,pr_count,notes,started_at,completed_at from workouts where id = ?", [id]);
  expect(r.length, `workout ${id} exists`).toBe(1);
  return r[0];
}

/** Live (not soft-deleted) sets of a workout, joined with the exercise slug. */
export async function dbSets(workoutId: string, exerciseSlug?: string): Promise<SetRow[]> {
  return rows<SetRow>(
    `select s.id, e.slug as exercise_slug, s.set_type, s.position, s.weight_kg, s.reps, s.rir, s.is_completed, s.deleted_at, s.note
       from workout_sets s join exercises e on e.id = s.exercise_id
      where s.workout_id = ? and s.deleted_at is null ${exerciseSlug ? "and e.slug = ?" : ""}
      order by s.position`,
    exerciseSlug ? [workoutId, exerciseSlug] : [workoutId],
  );
}

export async function dbWorkoutsForUser(userId: string) {
  return rows<{ id: string; status: string; name: string; week_number: number | null; day_number: number | null; scheduled_date: string | null; pr_count: number | null }>(
    "select id,status,name,week_number,day_number,scheduled_date,pr_count from workouts where user_id = ? and deleted_at is null order by started_at",
    [userId],
  );
}

export async function dbRecords(userId: string, exerciseSlug?: string) {
  return rows<{ kind: string; value: number; weight_kg: number | null; reps: number | null; previous_value: number | null; workout_id: string; exercise_slug: string }>(
    `select r.kind, r.value, r.weight_kg, r.reps, r.previous_value, r.workout_id, e.slug as exercise_slug
       from personal_records r join exercises e on e.id = r.exercise_id
      where r.user_id = ? ${exerciseSlug ? "and e.slug = ?" : ""} order by r.achieved_at, r.kind`,
    exerciseSlug ? [userId, exerciseSlug] : [userId],
  );
}

export async function dbEnrollments(userId: string) {
  return rows<{ id: string; slug: string; status: string; start_date: string; training_weekdays: string }>(
    `select en.id, p.slug, en.status, en.start_date, en.training_weekdays
       from program_enrollments en join programs p on p.id = en.program_id
      where en.user_id = ? order by en.created_at`,
    [userId],
  );
}

/** Live set rows of every completed workout of one exercise, oldest first (what "history" should show). */
export async function dbExerciseSets(userId: string, exerciseSlug: string) {
  return rows<{ workout_id: string; scheduled_date: string | null; set_type: string; weight_kg: number | null; reps: number | null; duration_sec: number | null; distance_m: number | null }>(
    `select s.workout_id, w.scheduled_date, s.set_type, s.weight_kg, s.reps, s.duration_sec, s.distance_m
       from workout_sets s join exercises e on e.id = s.exercise_id join workouts w on w.id = s.workout_id
      where s.user_id = ? and e.slug = ? and s.is_completed = 1 and s.deleted_at is null and w.deleted_at is null
      order by w.started_at, s.position`,
    [userId, exerciseSlug],
  );
}

/** The yogurt the seed caches for the demo account (barcode 5000112637922), cached for this account too. */
export const YOGURT = { code: "5000112637922", name: "Greek yogurt, 0% fat", per100: { calories: 59, protein: 10.6, carbs: 3.5, fat: 0.2 }, serving: "1 pot (170 g)", grams: 170 };

export async function seedScannedProduct(userId: string) {
  await dbClient().execute({
    sql: `insert into foods (id, owner_user_id, name, brand, serving_label, calories, protein_g, carbs_g, fat_g, barcode, source, external_ref, product_serving_label, product_serving_grams, created_at)
          values (?, ?, ?, null, '100 g', ?, ?, ?, ?, ?, 'barcode', ?, ?, ?, ?)`,
    args: [crypto.randomUUID(), userId, YOGURT.name, YOGURT.per100.calories, YOGURT.per100.protein, YOGURT.per100.carbs, YOGURT.per100.fat, YOGURT.code, YOGURT.code, YOGURT.serving, YOGURT.grams, Date.now()],
  });
}

export const LB = 0.45359237;
export const near = (kg: number, lb: number) => Math.abs(kg - lb * LB) < 0.01;

/**
 * Below `lg` the exercise page keeps History and Records behind a switch. The page streams, so wait
 * for the switch itself (the hero can be on screen a few ms before it); its buttons stay disabled
 * until hydration, so the click waits instead of being lost. Pressed state is asserted before returning.
 */
export async function openExerciseSection(page: Page, label: "History" | "Records") {
  if ((page.viewportSize()?.width ?? 0) >= 1024) return; // every panel is on screen at lg
  const sections = page.getByRole("group", { name: "Exercise sections" });
  await sections.waitFor({ state: "visible", timeout: 20_000 });
  const tab = sections.getByRole("button", { name: label });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true", { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}
