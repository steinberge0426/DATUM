/**
 * Day 4: substituting an exercise for the day only. Barbell bench press → dumbbell bench
 * press on Fri 9 Jan. History shows the substitute, the program is unchanged, and previous
 * performance stays attached to the exercise that was actually lifted.
 */
import { test, expect } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { dbSets, dbWorkoutsForUser, enroll, exerciseCard, goToExercise, onboard, runSession, startTodaysWorkout } from "./flows";

test.setTimeout(300_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";
const DB_BENCH = "Dumbbell Bench Press";

test("swap barbell bench for dumbbell bench for one session", async ({ page, clock }) => {
  const email = uniqueEmail("day4");
  await signUp(page, { email, name: "Sam Ortiz" });
  await onboard(page, { units: "metric" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);

  await test.step("Mon 5 Jan: baseline with the barbell", async () => {
    await startTodaysWorkout(page, SQUAT);
    await runSession(page, clock, [
      { name: SQUAT, sets: 3, weight: "60", reps: "5", rir: "2" },
      { name: BENCH, sets: 3, weight: "40", reps: "5", rir: "2" },
    ]);
  });

  let fridayId = "";
  await test.step("Fri 9 Jan: the bench is taken, swap to dumbbells", async () => {
    await clock.set("2026-01-09T09:00:00Z");
    fridayId = await startTodaysWorkout(page, SQUAT);
    await goToExercise(page, BENCH);
    await expect(exerciseCard(page, BENCH).locator("dl").first()).toContainText(/Last time\s*40 × 5/);
    await exerciseCard(page, BENCH).getByRole("button", { name: `Substitute ${BENCH}` }).click();
    const sheet = page.getByRole("dialog", { name: `Substitute ${BENCH}` });
    await expect(sheet.getByText(/Your program is not changed/)).toBeVisible();
    const option = sheet.getByRole("button", { name: new RegExp(`^${DB_BENCH}`) });
    await expect(option).toContainText(/Coach pick/);
    await option.click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: `Swapped to ${DB_BENCH}` })).toBeVisible();
    const card = exerciseCard(page, DB_BENCH);
    await expect(card.getByRole("heading", { level: 2 })).toHaveText(DB_BENCH);
    await expect(card.getByText(`Substituted for ${BENCH}`)).toBeVisible();
    // The dumbbell press has no history of its own, so there is no previous / target.
    await expect(card.locator("dl").first()).toContainText(/Target\s*Find your load/);
    await expect(card.locator("dl").first()).not.toContainText(/Last time/);
    await expect(exerciseCard(page, BENCH)).toHaveCount(0);

    await runSession(page, clock, [
      { name: SQUAT, sets: 3, reps: "5", rir: "2" },
      { name: DB_BENCH, sets: 3, weight: "20", reps: "8", rir: "2" },
    ]);
  });

  await test.step("history shows the substitute, the program still shows the original", async () => {
    await page.goto(`/history/${fridayId}`);
    await expect(page.getByRole("heading", { level: 3, name: DB_BENCH })).toBeVisible();
    await expect(page.getByText(`Substituted for`)).toBeVisible();
    await expect(page.getByText(/Substituted for\s*Barbell Bench Press/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: BENCH, exact: true })).toHaveCount(0);

    await page.goto("/programs/first-barbell?week=1");
    const week = page.locator("#week-1");
    await expect(week.getByRole("link", { name: BENCH }).first()).toBeVisible();
    await expect(week.getByRole("link", { name: DB_BENCH })).toHaveCount(0);

    const we = await rows<{ slug: string; original: string | null; status: string }>(
      `select e.slug, (select slug from exercises o where o.id = we.original_exercise_id) as original, we.status
         from workout_exercises we join exercises e on e.id = we.exercise_id where we.workout_id = ? order by we.position`,
      [fridayId],
    );
    expect(we.find((x) => x.slug === "dumbbell-bench-press")).toMatchObject({ original: "barbell-bench-press", status: "done" });
    expect(we.some((x) => x.slug === "barbell-bench-press")).toBe(false);
    const sets = await dbSets(fridayId, "dumbbell-bench-press");
    expect(sets.filter((s) => s.is_completed).map((s) => [s.weight_kg, s.reps])).toEqual([
      [20, 8],
      [20, 8],
      [20, 8],
    ]);
    expect((await dbSets(fridayId, "barbell-bench-press")).length).toBe(0);
  });

  await test.step("previous performance attaches to the right exercise", async () => {
    const openHistory = async () => {
      const sections = page.getByRole("group", { name: "Exercise sections" });
      if (await sections.isVisible()) await sections.getByRole("button", { name: "History" }).click();
    };
    await page.goto("/exercises/dumbbell-bench-press");
    await expect(page.getByText(/1 workout since/)).toBeVisible();
    await openHistory();
    await expect(page.getByText("20 × 8 · 20 × 8 · 20 × 8")).toBeVisible();
    await page.goto("/exercises/barbell-bench-press");
    await expect(page.getByText(/1 workout since/)).toBeVisible();
    await openHistory();
    await expect(page.getByText("40 × 5 · 40 × 5 · 40 × 5")).toBeVisible();

    // The next A day recommends from the barbell session, not the dumbbell one.
    await clock.set("2026-01-14T09:00:00Z");
    await page.goto("/");
    const benchRow = page.getByRole("region", { name: "Exercises today" }).getByRole("row").filter({ hasText: BENCH });
    await expect(benchRow).toContainText("42.5 kg × 5");
    await startTodaysWorkout(page, SQUAT);
    await goToExercise(page, BENCH);
    await expect(exerciseCard(page, BENCH).locator("dl").first()).toContainText(/Target\s*42\.5 kg × 5 reps\s*Last time\s*40 × 5/);
    // Both finished workouts are on record; the in-progress one is the third.
    const all = await dbWorkoutsForUser(userId);
    expect(all.map((w) => w.status)).toEqual(["completed", "completed", "in_progress"]);
  });
});
