/**
 * Strongman Base: the events day (Saturday) with carries measured in metres and the squat day's
 * timed plank holds. What the card asks for, what gets stored, and what the next week shows as
 * "previous", target and records for a carry, a hold and a loaded lift.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { completeSet, dbRecords, dbSets, dbWorkout, distanceInput, durationInput, enroll, exerciseCard, finishWorkout, goToExercise, loadInput, logCarry, logHold, logSet, onboard, restTimer, setsList, skipRest, startTodaysWorkout, typeValue } from "./flows";

test.setTimeout(420_000);

const LOG = "Log Clean and Press";
const YOKE = "Yoke Walk";
const FARMERS = "Farmer's Carry";
const STONE = "Atlas Stone Load";
const PLANK = "Plank";

test("events day: carries in metres, a timed hold, and what next week shows", async ({ page, clock, health }, testInfo) => {
  const email = uniqueEmail("strong");
  await signUp(page, { email, name: "Kai Moreno" });
  await onboard(page, { goal: /athletic/i, level: /intermediate/i, days: 4, location: /commercial gym/i, units: "metric", bodyweight: "105" });
  await enroll(page, "strongman-base");
  const userId = await userIdByEmail(email);
  let eventsId = "";

  await test.step("Mon 5 Jan, squat day: three 60-second plank holds", async () => {
    await startTodaysWorkout(page, "Front Squat");
    await goToExercise(page, PLANK);
    const card = exerciseCard(page, PLANK);
    await expect(card).toContainText("3 holds of 60 sec");
    await expect(card).toContainText("rest 1 min between sets");
    await expect(card.locator("dl")).toHaveCount(0); // no load pills on a hold
    await expect(durationInput(page, PLANK, 1)).toHaveValue("60");
    await clock.advance(60);
    await logHold(page, PLANK, 1, "60");
    await clock.advance(60);
    await logHold(page, PLANK, 2, "45");
    await clock.advance(60);
    await typeValue(durationInput(page, PLANK, 3), "50");
    await completeSet(page, PLANK, 3, { skipRest: false });
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 01:00 remaining/);
    await skipRest(page);
    await clock.advance(60);
    const id = await finishWorkout(page);
    const plank = await dbSets(id, "plank");
    expect(plank.map((s) => s.is_completed)).toEqual([1, 1, 1]);
    expect(await rows("select duration_sec, reps, weight_kg from workout_sets where workout_id = ? and exercise_id = (select id from exercises where slug = 'plank') and deleted_at is null order by position", [id])).toEqual([
      { duration_sec: 60, reps: null, weight_kg: null },
      { duration_sec: 45, reps: null, weight_kg: null },
      { duration_sec: 50, reps: null, weight_kg: null },
    ]);
    // Accepted: a hold has no "top set" in the summary table.
    await expect(page.getByRole("table", { name: "Top set per lift" }).getByRole("row").filter({ hasText: PLANK })).toContainText("—");
  });

  await test.step("Sat 10 Jan, events day: the carries ask for metres, the log for a load", async () => {
    await clock.set("2026-01-10T10:00:00Z");
    await page.goto("/");
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today.getByRole("heading", { level: 1 })).toHaveText(/Events\s*Carry & Load/);
    await expect(today).toContainText("Week 1 of 12, day 4.");
    const lifts = page.getByRole("region", { name: "Exercises today" });
    await expect(lifts.getByRole("row").filter({ hasText: YOKE })).toContainText("3 carries");
    await expect(lifts.getByRole("row").filter({ hasText: YOKE })).toContainText("15 m");
    await expect(lifts.getByRole("row").filter({ hasText: "Sandbag Carry" })).toContainText(/2 carries\s*30 m/);
    eventsId = await startTodaysWorkout(page, LOG);
    await expect(page.getByText("Exercise 1 of 5")).toBeVisible();
    await logSet(page, LOG, 1, { weight: "50", reps: "3", rir: "2" });
    await goToExercise(page, YOKE);
    const yoke = exerciseCard(page, YOKE);
    // A carry is prescribed in metres, not reps.
    await expect(yoke).toContainText("3 carries of 15 m");
    await expect(yoke).not.toContainText(/\d+ reps/);
    await expect(yoke).toContainText("Metres");
    await expect(yoke.locator("dl")).toHaveCount(0);
    await expect(distanceInput(page, YOKE, 1)).toHaveValue("15");
    await expect(setsList(page, YOKE).getByRole("textbox", { name: /reps/ })).toHaveCount(0);
    // The third column takes the load carried (optional), so a yoke at 100 kg is not lost (S-37).
    await expect(yoke).toContainText("Load");
    await expect(loadInput(page, YOKE, 1)).toHaveValue("");
    await clock.advance(90);
    await typeValue(distanceInput(page, YOKE, 1), "15");
    await completeSet(page, YOKE, 1, { skipRest: false });
    // The rest band names the next carry in metres.
    const timer = restTimer(page);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 02:30 remaining/);
    await expect(timer).toContainText("Up next: set 2 of 3");
    await expect(timer).toContainText("15 m");
    await skipRest(page);
    await clock.advance(90);
    await logCarry(page, YOKE, 2, "15");
    await clock.advance(90);
    await typeValue(loadInput(page, YOKE, 3), "100");
    await logCarry(page, YOKE, 3, "20");
    await expect(yoke.getByText("20", { exact: true })).toBeVisible();
    await goToExercise(page, FARMERS);
    await clock.advance(60);
    await logCarry(page, FARMERS, 1, "20");
    await goToExercise(page, STONE);
    await expect(exerciseCard(page, STONE)).toContainText("3 sets of 8 reps");
    await clock.advance(60);
    await logSet(page, STONE, 1, { weight: "80", reps: "8", rir: "2" });
    await clock.advance(120);
    await finishWorkout(page);
    const yokeSets = await rows<{ distance_m: number | null; reps: number | null; weight_kg: number | null; is_completed: number }>(
      "select distance_m, reps, weight_kg, is_completed from workout_sets where workout_id = ? and exercise_id = (select id from exercises where slug = 'yoke-walk') and deleted_at is null order by position",
      [eventsId],
    );
    expect(yokeSets).toEqual([
      { distance_m: 15, reps: null, weight_kg: null, is_completed: 1 },
      { distance_m: 15, reps: null, weight_kg: null, is_completed: 1 },
      { distance_m: 20, reps: null, weight_kg: 100, is_completed: 1 },
    ]);
    const w = await dbWorkout(eventsId);
    expect(w).toMatchObject({ status: "completed", week_number: 1, day_number: 4, scheduled_date: "2026-01-10", total_sets: 6 });
    expect(w.total_volume_kg).toBe(50 * 3 + 80 * 8);
    // Summary: the loaded lifts have top sets, the carries read "—" (accepted, like holds).
    const table = page.getByRole("table", { name: "Top set per lift" });
    await expect(table.getByRole("row").filter({ hasText: LOG })).toContainText(/50 kg × 3\s*First/);
    await expect(table.getByRole("row").filter({ hasText: STONE })).toContainText(/80 kg × 8\s*First/);
    await expect(table.getByRole("row").filter({ hasText: YOKE })).toContainText("—");
    await expect(table.getByRole("row").filter({ hasText: YOKE })).not.toContainText("reps");
  });

  await test.step("the exercise page keeps the carry and the hold in their own units", async () => {
    await page.goto("/exercises/yoke-walk");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(YOKE);
    await expect(page.getByText("1 workout since Jan 10.")).toBeVisible();
    await expect(page.locator("main")).not.toContainText("1 reps");
    await page.goto("/exercises/plank");
    await expect(page.getByText("1 workout since Jan 5.")).toBeVisible();
    // Carries and holds set no strength records; the loaded lifts do.
    const recs = await dbRecords(userId);
    expect(recs.some((r) => r.exercise_slug === "yoke-walk" || r.exercise_slug === "plank")).toBe(false);
    expect(recs.some((r) => r.exercise_slug === "log-press" && r.kind === "est_1rm")).toBe(true);
    await page.goto("/history/" + eventsId);
    await expect(page.getByRole("heading", { level: 3, name: YOKE })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Events — Carry & Load");
  });

  await test.step("Sat 17 Jan, week 2 events: the log carries its target, the carries their last distance", async () => {
    await clock.set("2026-01-17T10:00:00Z");
    await page.goto("/");
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today).toContainText("Week 2 of 12, day 4.");
    // One of four sets done last week: not every set was completed, so the load is repeated.
    await expect(today).toContainText(/Log Clean and Press today\s*50\s*kg\s*×\s*3\s*reps/);
    await expect(today).toContainText(/Last time\s*50 kg × 3/);
    await startTodaysWorkout(page, LOG);
    await expect(exerciseCard(page, LOG).locator("dl").first()).toContainText(/Target\s*50 kg × 3 reps\s*Last time\s*50 × 3/);
    await goToExercise(page, YOKE);
    const yoke = exerciseCard(page, YOKE);
    await expect(yoke).toContainText("3 carries of 15 m");
    // Last time for a carry: the furthest one, with its load (S-30).
    await expect(yoke.locator("dl")).toContainText(/Last time\s*100 kg for 20 m/);
    // The history sheet of a carry lists last week's distances (E-15, fixed).
    await yoke.getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: YOKE }).getByRole("button", { name: `${YOKE} history` }).click();
    const hist = page.getByRole("dialog", { name: `${YOKE} history` });
    await expect(hist).toContainText("Jan 10");
    await expect(hist).toContainText(/15 m\s*·\s*15 m\s*·\s*100 kg for 20 m/);
    await hist.getByRole("button", { name: "Close" }).click();
  });

  await expectHealthy(health, testInfo, "strongman-events");
});
