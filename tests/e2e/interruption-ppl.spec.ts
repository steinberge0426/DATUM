/**
 * Day 5 on the new workout mode (Push Pull Legs, Push A with its superset): a session survives a
 * reload with the rest band running and paused, a second tab, a sign-out / sign-in, a dead
 * connection (context.setOffline) and a failing /api/sync. No duplicate sets, the rest band state
 * is sane after every recovery, and the header says when things are unsaved and saved again.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signIn, signOut, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { completedButton, completeSet, dbSets, enroll, exerciseCard, fillSet, goToExercise, logSet, onboard, repsInput, restTimer, setsList, skipRest, startTodaysWorkout, waitForWorkoutMode, weightInput } from "./flows";

test.setTimeout(420_000);

const BENCH = "Barbell Bench Press";
const INCLINE = "Incline Dumbbell Press";
const A1 = "Overhead Cable Triceps Extension";
const A2 = "Cable Triceps Pushdown";
const syncStatus = (page: import("@playwright/test").Page) => page.locator("header [aria-live]");

test("a Push A session survives reload, pause, new tab, re-login, offline and a failing sync", async ({ page, context, clock, health }, testInfo) => {
  const email = uniqueEmail("ppl5");
  await signUp(page, { email, name: "Noa Lind" });
  await onboard(page, { goal: /build muscle/i, level: /intermediate/i, days: 6, location: /commercial gym/i, units: "metric" });
  await enroll(page, "push-pull-legs");
  const userId = await userIdByEmail(email);
  const workoutId = await startTodaysWorkout(page, BENCH);
  const url = page.url();

  const expectBench = async (completed: number) => {
    const bench = await dbSets(workoutId, "barbell-bench-press");
    expect(bench.length, "no duplicated bench rows").toBe(5);
    expect(new Set(bench.map((s) => s.id)).size).toBe(5);
    expect(bench.filter((s) => s.set_type === "working" && s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual(Array.from({ length: completed }, () => [60, 8]));
  };

  await test.step("two sets, a reload with the rest band running: 02:30 → 02:00 after 30 s", async () => {
    await clock.advance(60);
    await logSet(page, BENCH, 1, { weight: "60", reps: "8" });
    await clock.advance(60);
    await completeSet(page, BENCH, 2, { skipRest: false });
    await expect(syncStatus(page)).toHaveText("Saved");
    await expectBench(2);
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 02:30 remaining$/);
    await clock.advance(30);
    await page.reload();
    await waitForWorkoutMode(page, BENCH);
    await expect(completedButton(page, BENCH, 1)).toBeVisible();
    await expect(completedButton(page, BENCH, 2)).toBeVisible();
    await expect(weightInput(page, BENCH, 3, "kg")).toHaveValue("60");
    await expect(repsInput(page, BENCH, 3)).toHaveValue("8");
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 02:00 remaining$/);
    await expect(restTimer(page)).toContainText("Up next: set 3 of 3");
    await expectBench(2);
  });

  await test.step("a paused rest stays paused through a reload; the dock pager remembers the block", async () => {
    await restTimer(page).getByRole("button", { name: "Pause timer" }).click();
    await expect(restTimer(page)).toHaveAttribute("aria-label", /02:00 remaining, paused/);
    await clock.advance(120);
    await page.reload();
    await waitForWorkoutMode(page, BENCH);
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 02:00 remaining, paused/);
    await restTimer(page).getByRole("button", { name: "Resume timer" }).click();
    await expect(restTimer(page)).toHaveAttribute("aria-label", /02:00 remaining$/);
    await skipRest(page);
    await goToExercise(page, INCLINE);
    await page.reload();
    await waitForWorkoutMode(page, INCLINE);
    await expect(page.getByText("Exercise 2 of 5")).toBeVisible();
    await goToExercise(page, BENCH);
  });

  await test.step("a second tab logs set 3; the first tab sees it after a reload", async () => {
    const page2 = await context.newPage();
    await clock.apply(page2);
    await page2.goto(url);
    await waitForWorkoutMode(page2, BENCH);
    await expect(completedButton(page2, BENCH, 2)).toBeVisible();
    await clock.advance(60, page2);
    await completeSet(page2, BENCH, 3);
    await expect(page2.locator("header").getByText("Saved")).toBeVisible();
    await page2.close();
    await page.reload();
    await waitForWorkoutMode(page, BENCH);
    await expect(completedButton(page, BENCH, 3)).toBeVisible();
    await expectBench(3);
  });

  await test.step("sign out and back in: Resume workout brings everything back", async () => {
    await signOut(page);
    await signIn(page, email);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/workout in progress/i);
    await page.getByRole("link", { name: "Resume workout" }).click();
    await expect(page).toHaveURL(url);
    await waitForWorkoutMode(page, BENCH);
    await expect(completedButton(page, BENCH, 1)).toBeVisible();
    await expect(completedButton(page, BENCH, 3)).toBeVisible();
    await expectBench(3);
  });

  await test.step("offline in the superset: A1 and A2 are kept on the device and sync on reconnect", async () => {
    await goToExercise(page, A1);
    health.pause();
    await context.setOffline(true);
    await clock.advance(60);
    await fillSet(page, A1, 1, { weight: "20", reps: "12" });
    await completeSet(page, A1, 1, { skipRest: false });
    await expect(restTimer(page)).toBeHidden(); // straight on to A2
    await clock.advance(30);
    await fillSet(page, A2, 1, { weight: "25", reps: "12" });
    await completeSet(page, A2, 1, { skipRest: false });
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 01:30 remaining$/);
    await expect(page.getByText("No signal. Keep lifting.")).toBeVisible();
    await expect(syncStatus(page)).toHaveText(/Offline · \d+ queued$/);
    expect((await dbSets(workoutId, "overhead-triceps-extension")).filter((s) => s.is_completed).length).toBe(0);
    // Offline, the Finish sheet says so instead of losing the sets.
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    const finish = page.getByRole("dialog", { name: "Finish workout?" });
    await expect(finish).toContainText(/You are offline with \d+ unsaved changes?\. Finishing needs a connection\./);
    await finish.getByRole("button", { name: "Close" }).click();
    await context.setOffline(false);
    health.resume();
    await expect(syncStatus(page)).toHaveText("Saved", { timeout: 45_000 });
    await expect(page.getByText("No signal. Keep lifting.")).toBeHidden();
    await expect.poll(async () => (await dbSets(workoutId, "triceps-pushdown")).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(1);
    expect((await dbSets(workoutId, "overhead-triceps-extension")).filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual([[20, 12]]);
    // The rest band kept running through the reconnect.
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 01:30 remaining$/);
    await skipRest(page);
  });

  await test.step("a failing sync endpoint: the header says so and a reload replays the outbox once", async () => {
    await goToExercise(page, INCLINE);
    health.pause();
    await page.route("**/api/sync", (route) => route.abort("failed"));
    await clock.advance(60);
    await logSet(page, INCLINE, 1, { weight: "24", reps: "10" });
    await expect(syncStatus(page)).toHaveText(/Offline|Unable to save/, { timeout: 15_000 });
    expect((await dbSets(workoutId, "incline-dumbbell-press")).filter((s) => s.is_completed).length).toBe(0);
    await page.unroute("**/api/sync");
    page.once("dialog", (d) => void d.accept()); // the unsaved-changes guard
    await page.reload();
    health.resume();
    await waitForWorkoutMode(page, INCLINE);
    await expect(completedButton(page, INCLINE, 1)).toBeVisible();
    await expect(syncStatus(page)).toHaveText("Saved", { timeout: 45_000 });
    await expect.poll(async () => (await dbSets(workoutId, "incline-dumbbell-press")).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(1);
    const incline = await dbSets(workoutId, "incline-dumbbell-press");
    expect(incline.length).toBe(3);
    expect(incline.filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual([[24, 10]]);
    // Logging on after the recovery still works and saves.
    await clock.advance(60);
    await logSet(page, INCLINE, 2, { reps: "10" });
    await expect(syncStatus(page)).toHaveText("Saved", { timeout: 15_000 });
  });

  await test.step("final tally: one workout, every exercise with its planned rows, no duplicates", async () => {
    const all = await rows<{ slug: string; n: number; done: number }>(
      `select e.slug, count(*) as n, sum(s.is_completed) as done from workout_sets s join exercises e on e.id = s.exercise_id
        where s.workout_id = ? and s.deleted_at is null group by e.slug order by e.slug`,
      [workoutId],
    );
    expect(all).toEqual([
      { slug: "barbell-bench-press", n: 5, done: 3 },
      { slug: "cable-lateral-raise", n: 3, done: 0 },
      { slug: "incline-dumbbell-press", n: 3, done: 2 },
      { slug: "overhead-triceps-extension", n: 3, done: 1 },
      { slug: "seated-dumbbell-press", n: 3, done: 0 },
      { slug: "triceps-pushdown", n: 3, done: 1 },
    ]);
    expect((await rows<{ n: number }>("select count(*) as n from workouts where user_id = ? and deleted_at is null", [userId]))[0].n).toBe(1);
    await expect(setsList(page, INCLINE).getByRole("button", { name: "Complete set 3" })).toBeVisible();
    await expect(exerciseCard(page, INCLINE)).toBeVisible();
  });

  await expectHealthy(health, testInfo, "interruption-ppl");
});
