/**
 * Day 3: progression. First Barbell trains Mon / Wed / Fri; squat is in every session,
 * bench and row on A days. After a session that hits every rep at the target effort the next
 * exposure recommends +1 increment; an exercise that missed reps is held or lowered, never
 * bumped, on its next exposure the following week.
 *
 * Calendar: Mon 5 Jan = W1 D1 (A), Wed 7 = W1 D2 (B), Fri 9 = W1 D3 (A), Wed 14 = W2 D2 (A).
 */
import { test, expect } from "./fixtures";
import { signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { dbSets, dbWorkoutsForUser, enroll, exerciseCard, fillSet, goToExercise, logSet, onboard, repsInput, runSession, startTodaysWorkout, weightInput } from "./flows";

test.setTimeout(300_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";
const ROW = "Barbell Row";
const OHP = "Standing Overhead Press";

/** The TARGET / LAST TIME pills of an exercise card, with the unit words stripped ("65 × 5"). */
async function targetOf(page: import("@playwright/test").Page, exercise: string) {
  const card = exerciseCard(page, exercise);
  const dl = card.locator("dl").first();
  const text = ((await dl.textContent()) ?? "").replace(/\s+/g, " ").trim();
  const m = /Target\s*(.*?)(?:\s*Last time\s*(.*))?$/.exec(text);
  const clean = (v: string) => v.replace(/\s(kg|lb)\b/g, "").replace(/\sreps?\b/g, "").trim();
  return { previous: m?.[2] ? clean(m[2]) : "—", target: m?.[1] ? clean(m[1]) : text };
}

test("loads go up only after a clean session; a missed set is never bumped the following week", async ({ page, clock }) => {
  const email = uniqueEmail("day3");
  await signUp(page, { email, name: "Lena Park" });
  await onboard(page, { units: "metric", bodyweight: "70" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);

  await test.step("Mon 5 Jan, Day A: baseline session, every set clean at 2 RIR", async () => {
    await startTodaysWorkout(page, SQUAT);
    await expect(exerciseCard(page, SQUAT).getByText("Find your load")).toBeVisible();
    await runSession(page, clock, [
      { name: SQUAT, sets: 3, weight: "60", reps: "5", rir: "2" },
      { name: BENCH, sets: 3, weight: "40", reps: "5", rir: "2" },
      { name: ROW, sets: 3, weight: "40", reps: "5", rir: "2" },
    ]);
  });

  await test.step("Wed 7 Jan, Day B: squat shows last time and +5 kg; the press has no history", async () => {
    await clock.set("2026-01-07T09:00:00Z");
    await page.goto("/");
    await expect(page.getByText(/Week 1 of 12, day 2\./)).toBeVisible();
    // The lead lift's last top set sits in the hero pill; the table carries today's targets.
    const hero = page.getByRole("region", { name: "Today", exact: true });
    await expect(hero).toContainText(/Last time\s*60 kg × 5/);
    const row = page.getByRole("region", { name: "Exercises today" }).getByRole("row").filter({ hasText: SQUAT });
    await expect(row).toContainText("65 kg × 5");
    const ohpRow = page.getByRole("region", { name: "Exercises today" }).getByRole("row").filter({ hasText: OHP });
    await expect(ohpRow).toContainText("Find your load");

    await startTodaysWorkout(page, SQUAT);
    expect(await targetOf(page, SQUAT)).toEqual({ previous: "60 × 5", target: "65 × 5" });
    await expect(exerciseCard(page, SQUAT).getByText(/All sets hit 5\. Add 5 kg/)).toBeVisible();
    await expect(weightInput(page, SQUAT, 1, "kg")).toHaveValue("65");
    await expect(repsInput(page, SQUAT, 1)).toHaveValue("5");
    await goToExercise(page, OHP);
    expect((await targetOf(page, OHP)).target).toBe("Find your load");
    await goToExercise(page, SQUAT);
    // Accept the recommendation as is.
    await runSession(page, clock, [
      { name: SQUAT, sets: 3, reps: "5", rir: "2" },
      { name: OHP, sets: 3, weight: "30", reps: "5", rir: "2" },
    ]);
    const sets = await dbSets((await dbWorkoutsForUser(userId))[1].id, "back-squat");
    expect(sets.filter((s) => s.set_type === "working").map((s) => s.weight_kg)).toEqual([65, 65, 65]);
  });

  await test.step("Fri 9 Jan, Day A: accept the squat jump, change the bench load, miss reps on the row", async () => {
    await clock.set("2026-01-09T09:00:00Z");
    await startTodaysWorkout(page, SQUAT);
    expect(await targetOf(page, SQUAT)).toEqual({ previous: "65 × 5", target: "70 × 5" });
    await goToExercise(page, BENCH);
    expect(await targetOf(page, BENCH)).toEqual({ previous: "40 × 5", target: "42.5 × 5" });
    await goToExercise(page, ROW);
    expect(await targetOf(page, ROW)).toEqual({ previous: "40 × 5", target: "42.5 × 5" });

    await goToExercise(page, SQUAT);
    for (let i = 1; i <= 3; i++) {
      await clock.advance(90);
      await logSet(page, SQUAT, i, { reps: "5", rir: "2" });
    }
    await goToExercise(page, BENCH);
    // Change the recommended 42.5 to 45 on set 1; sets 2 and 3 follow.
    await fillSet(page, BENCH, 1, { weight: "45" });
    await expect(weightInput(page, BENCH, 3, "kg")).toHaveValue("45");
    for (let i = 1; i <= 3; i++) {
      await clock.advance(90);
      await logSet(page, BENCH, i, { reps: "5", rir: "2" });
    }
    await goToExercise(page, ROW);
    await clock.advance(90);
    await logSet(page, ROW, 1, { reps: "5", rir: "1" });
    await clock.advance(90);
    await logSet(page, ROW, 2, { reps: "5", rir: "0" });
    await clock.advance(90);
    await logSet(page, ROW, 3, { reps: "3", rir: "0" });
    await clock.advance(120);
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    await page.getByRole("dialog", { name: "Finish workout?" }).getByRole("button", { name: "Finish workout" }).click();
    await page.waitForURL(/\/summary$/);
    const workouts = await dbWorkoutsForUser(userId);
    expect(workouts.map((w) => [w.week_number, w.day_number, w.scheduled_date, w.status])).toEqual([
      [1, 1, "2026-01-05", "completed"],
      [1, 2, "2026-01-07", "completed"],
      [1, 3, "2026-01-09", "completed"],
    ]);
    const rowSets = await dbSets(workouts[2].id, "barbell-row");
    expect(rowSets.filter((s) => s.set_type === "working").map((s) => [s.weight_kg, s.reps, s.rir])).toEqual([
      [42.5, 5, 1],
      [42.5, 5, 0],
      [42.5, 3, 0],
    ]);
  });

  await test.step("Wed 14 Jan, Day A: squat and bench go up again, the row does not", async () => {
    await clock.set("2026-01-14T09:00:00Z");
    await page.goto("/");
    await expect(page.getByText(/Week 2 of 12, day 2\./)).toBeVisible();
    const region = page.getByRole("region", { name: "Exercises today" });
    await expect(region.getByRole("row").filter({ hasText: SQUAT })).toContainText("75 kg × 5");
    await expect(region.getByRole("row").filter({ hasText: BENCH })).toContainText("47.5 kg × 5");
    const rowRow = region.getByRole("row").filter({ hasText: ROW });
    await expect(rowRow).not.toContainText("45 kg × 5");
    await expect(rowRow).toContainText("40 kg × 5");

    await startTodaysWorkout(page, SQUAT);
    expect(await targetOf(page, SQUAT)).toEqual({ previous: "70 × 5", target: "75 × 5" });
    await goToExercise(page, BENCH);
    expect(await targetOf(page, BENCH)).toEqual({ previous: "45 × 5", target: "47.5 × 5" });
    await goToExercise(page, ROW);
    const row = await targetOf(page, ROW);
    expect(row.previous).toBe("42.5 × 5");
    expect(row.target).toBe("40 × 5");
    await expect(exerciseCard(page, ROW).getByText(/Reps fell to 3/)).toBeVisible();
    await expect(weightInput(page, ROW, 1, "kg")).toHaveValue("40");
  });
});
