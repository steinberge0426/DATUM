/**
 * Day 5 (critical): a workout survives everything a gym throws at it. Sets logged before a
 * reload, a second tab, a sign-out / sign-in, a dead connection and a failing sync endpoint
 * must all end up in the database exactly once with the typed values; the rest timer must
 * carry on from where it was; the header must say when things are unsaved and when they are
 * saved again.
 */
import { test, expect } from "./fixtures";
import { rows, signIn, signOut, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import {
  completedButton,
  completeSet,
  dbSets,
  enroll,
  exerciseCard,
  fillSet,
  goToExercise,
  logSet,
  onboard,
  repsInput,
  restTimer,
  setsList,
  skipRest,
  startTodaysWorkout,
  waitForWorkoutMode,
  weightInput,
} from "./flows";

test.setTimeout(300_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";
const ROW = "Barbell Row";

/** The live region in the header: Saved / Saving set… / Offline · n queued / Unable to save. Retry. */
const syncStatus = (page: import("@playwright/test").Page) => page.locator("header [aria-live]");

test("logged sets persist across reload, a new tab, re-login, offline and a failing sync", async ({ page, context, clock }) => {
  const email = uniqueEmail("day5");
  await signUp(page, { email, name: "Noah Kim" });
  await onboard(page, { units: "metric" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);
  const workoutId = await startTodaysWorkout(page, SQUAT);
  const url = page.url();

  const expectSquatSets = async (completed: number) => {
    const squat = await dbSets(workoutId, "back-squat");
    expect(squat.length, "no duplicated squat rows").toBe(5);
    expect(new Set(squat.map((s) => s.id)).size).toBe(5);
    expect(squat.filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual(Array.from({ length: completed }, () => [62.5, 5]));
  };

  await test.step("log two sets, then reload", async () => {
    await clock.advance(60);
    await logSet(page, SQUAT, 1, { weight: "62.5", reps: "5" });
    await clock.advance(60);
    await completeSet(page, SQUAT, 2, { skipRest: false });
    await expect(syncStatus(page)).toHaveText("Saved");
    await expectSquatSets(2);
    // Rest started at 03:00; thirty seconds later and after a reload it reads 02:30.
    await clock.advance(30);
    await page.reload();
    await waitForWorkoutMode(page, SQUAT);
    await expect(completedButton(page, SQUAT, 1)).toBeVisible();
    await expect(completedButton(page, SQUAT, 2)).toBeVisible();
    await expect(weightInput(page, SQUAT, 3, "kg")).toHaveValue("62.5");
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 02:30 remaining/);
    await skipRest(page);
    await expectSquatSets(2);
  });

  await test.step("close the page and reopen it in a new tab", async () => {
    const page2 = await context.newPage();
    await clock.apply(page2);
    await page2.goto(url);
    await waitForWorkoutMode(page2, SQUAT);
    await expect(completedButton(page2, SQUAT, 2)).toBeVisible();
    await expect(repsInput(page2, SQUAT, 3)).toHaveValue("5");
    await clock.advance(60, page2);
    await completeSet(page2, SQUAT, 3);
    await expect(page2.locator("header").getByText("Saved")).toBeVisible();
    await page2.close();
    await page.reload();
    await waitForWorkoutMode(page, SQUAT);
    await expect(completedButton(page, SQUAT, 3)).toBeVisible();
    await expectSquatSets(3);
  });

  await test.step("sign out and back in: the workout resumes with everything in place", async () => {
    await signOut(page);
    await signIn(page, email);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/workout in progress/i);
    await page.getByRole("link", { name: "Resume workout" }).click();
    await expect(page).toHaveURL(url);
    await waitForWorkoutMode(page, SQUAT);
    await expect(completedButton(page, SQUAT, 1)).toBeVisible();
    await expect(completedButton(page, SQUAT, 3)).toBeVisible();
    await expectSquatSets(3);
  });

  await test.step("offline: two more sets are kept on the device and sync when the signal returns", async () => {
    await goToExercise(page, BENCH);
    await context.setOffline(true);
    await clock.advance(60);
    await logSet(page, BENCH, 1, { weight: "40", reps: "5" });
    await clock.advance(60);
    await logSet(page, BENCH, 2, { weight: "40", reps: "5" });
    await expect(page.getByText("No signal. Keep lifting.")).toBeVisible();
    await expect(syncStatus(page)).toHaveText(/Offline · \d+ queued$/);
    // Nothing reached the server yet.
    expect((await dbSets(workoutId, "barbell-bench-press")).filter((s) => s.is_completed).length).toBe(0);
    await context.setOffline(false);
    await expect(syncStatus(page)).toHaveText("Saved", { timeout: 45_000 });
    await expect(page.getByText("No signal. Keep lifting.")).toBeHidden();
    await expect.poll(async () => (await dbSets(workoutId, "barbell-bench-press")).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(2);
    const bench = await dbSets(workoutId, "barbell-bench-press");
    expect(bench.length).toBe(5);
    expect(bench.filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual([
      [40, 5],
      [40, 5],
    ]);
  });

  await test.step("a failing sync endpoint: the header says so, and a reload replays the outbox once", async () => {
    await goToExercise(page, ROW);
    await page.route("**/api/sync", (route) => route.abort("failed"));
    await clock.advance(60);
    await logSet(page, ROW, 1, { weight: "40", reps: "5" });
    await expect(syncStatus(page)).toHaveText(/Offline|Unable to save/, { timeout: 15_000 });
    expect((await dbSets(workoutId, "barbell-row")).filter((s) => s.is_completed).length).toBe(0);
    await page.unroute("**/api/sync");
    // The unsaved-changes guard would otherwise block the reload.
    page.once("dialog", (d) => void d.accept());
    await page.reload();
    await waitForWorkoutMode(page, ROW);
    await expect(completedButton(page, ROW, 1)).toBeVisible();
    await expect(syncStatus(page)).toHaveText("Saved", { timeout: 45_000 });
    await expect.poll(async () => (await dbSets(workoutId, "barbell-row")).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(1);
    const rowSets = await dbSets(workoutId, "barbell-row");
    expect(rowSets.length).toBe(5);
    expect(rowSets.filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual([[40, 5]]);
  });

  await test.step("final tally: one workout, no duplicate sets anywhere", async () => {
    const all = await rows<{ slug: string; n: number; done: number }>(
      `select e.slug, count(*) as n, sum(s.is_completed) as done from workout_sets s join exercises e on e.id = s.exercise_id
        where s.workout_id = ? and s.deleted_at is null group by e.slug order by e.slug`,
      [workoutId],
    );
    expect(all).toEqual([
      { slug: "back-squat", n: 5, done: 3 },
      { slug: "barbell-bench-press", n: 5, done: 2 },
      { slug: "barbell-row", n: 5, done: 1 },
      { slug: "plank", n: 2, done: 0 },
    ]);
    const workouts = await rows<{ n: number }>("select count(*) as n from workouts where user_id = ? and deleted_at is null", [userId]);
    expect(workouts[0].n).toBe(1);
    await fillSet(page, ROW, 2, { reps: "5" });
    await expect(setsList(page, ROW).getByRole("button", { name: "Complete set 2" })).toBeVisible();
    await expect(exerciseCard(page, ROW)).toBeVisible();
  });
});
