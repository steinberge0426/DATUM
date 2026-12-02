/**
 * Day 2: the first workout, as an imperial lifter. Every interaction in training mode is
 * exercised once (sheets, editing loads and reps, the rest timer, adding / removing sets,
 * notes, paging), the session is finished, and every surface that should reflect it does:
 * summary, history, exercise history, dashboard stats, program progress and the database
 * (weights stored in kg).
 */
import { test, expect } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import {
  completeButton,
  completedButton,
  completeSet,
  dbSets,
  dbWorkout,
  enroll,
  exerciseCard,
  fillSet,
  finishWorkout,
  logSet,
  near,
  nextExercise,
  onboard,
  prevExercise,
  repsInput,
  restTimer,
  setsList,
  skipRest,
  startTodaysWorkout,
  typeValue,
  weightInput,
} from "./flows";

test.setTimeout(240_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";
const ROW = "Barbell Row";
const PLANK = "Plank";

test("log the first session end to end (imperial) and see it everywhere", async ({ page, clock }) => {
  const email = uniqueEmail("day2");
  await signUp(page, { email, name: "Jordan Reyes" });
  await onboard(page, { units: "imperial", bodyweight: "180", height: { ft: "5", in: "11" } });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);

  let workoutId = "";
  await test.step("open today's session and start it", async () => {
    workoutId = await startTodaysWorkout(page, SQUAT);
    await expect(page.getByText("Day A — Squat & Bench")).toBeVisible();
    await expect(page.getByText("Exercise 1 of 4")).toBeVisible();
    const w = await dbWorkout(workoutId);
    expect(w).toMatchObject({ status: "in_progress", week_number: 1, day_number: 1, scheduled_date: "2026-01-05", name: "Day A — Squat & Bench" });
    // Resuming from home must come back to the same workout (one live session at a time).
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/workout in progress/i);
    await page.getByRole("link", { name: "Resume workout" }).click();
    await expect(page).toHaveURL(new RegExp(`/workout/${workoutId}$`));
    await expect(page.getByRole("heading", { level: 2, name: SQUAT })).toBeVisible();
  });

  await test.step("exercise info and history sheets", async () => {
    await exerciseCard(page, SQUAT).getByRole("button", { name: `How to do ${SQUAT}` }).click();
    const info = page.getByRole("dialog", { name: SQUAT });
    await expect(info.getByRole("heading", { level: 3, name: "How to do it" })).toBeVisible();
    await expect(info.getByText(/bar on the upper back/i)).toBeVisible();
    await info.getByRole("button", { name: "Close" }).click();
    await expect(info).toBeHidden();

    // History lives in the exercise's options menu.
    await exerciseCard(page, SQUAT).getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: SQUAT }).getByRole("button", { name: `${SQUAT} history` }).click();
    const hist = page.getByRole("dialog", { name: `${SQUAT} history` });
    await expect(hist.getByText(/no history yet/i)).toBeVisible();
    await hist.getByRole("button", { name: "Close" }).click();
    await expect(hist).toBeHidden();
  });

  await test.step("choose a load and change the target reps; later sets follow, warm-ups fill in", async () => {
    await expect(exerciseCard(page, SQUAT).getByText("Find your load")).toBeVisible();
    await fillSet(page, SQUAT, 1, { weight: "135", reps: "6" }, "lb");
    await expect(weightInput(page, SQUAT, 2, "lb")).toHaveValue("135");
    await expect(weightInput(page, SQUAT, 3, "lb")).toHaveValue("135");
    await expect(repsInput(page, SQUAT, 2)).toHaveValue("6");
    await expect(repsInput(page, SQUAT, 3)).toHaveValue("6");
    await expect(weightInput(page, SQUAT, "warm-up 1", "lb")).toHaveValue("70");
    await expect(weightInput(page, SQUAT, "warm-up 2", "lb")).toHaveValue("95");
    // Set 3 is edited on its own and stays that way.
    await typeValue(repsInput(page, SQUAT, 3), "5");
    await expect(repsInput(page, SQUAT, 2)).toHaveValue("6");
  });

  await test.step("complete a set: the rest timer starts; pause, +30, skip", async () => {
    await completeSet(page, SQUAT, 1, { skipRest: false });
    const timer = restTimer(page);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 03:00 remaining/);
    await expect(timer.getByText(/^Up next:/)).toBeVisible();
    await timer.getByRole("button", { name: "Pause timer" }).click();
    await expect(timer.getByText("Paused").locator("visible=true")).toBeVisible();
    await timer.getByRole("button", { name: "Add 30 seconds" }).click();
    await expect(timer).toHaveAttribute("aria-label", /03:30 remaining, paused/);
    await timer.getByRole("button", { name: "Resume timer" }).click();
    await expect(timer.getByText("Rest, then", { exact: true }).locator("visible=true")).toBeVisible();
    await timer.getByRole("button", { name: "Skip rest" }).click();
    await expect(timer).toBeHidden();
    // Logged values become a read-out, RIR is asked for.
    await expect(completedButton(page, SQUAT, 1)).toBeVisible();
    await expect(setsList(page, SQUAT).getByRole("radiogroup", { name: "Reps in reserve for set 1" })).toBeVisible();
    await setsList(page, SQUAT).getByRole("radio", { name: "2", exact: true }).click();
    await expect(setsList(page, SQUAT).getByRole("radio", { name: "2", exact: true })).toBeChecked();
  });

  await test.step("complete another set, add a set, remove it", async () => {
    await clock.advance(200);
    await completeSet(page, SQUAT, 2);
    await exerciseCard(page, SQUAT).getByRole("button", { name: "Add set" }).click();
    await expect(weightInput(page, SQUAT, 4, "lb")).toHaveValue("135");
    await expect(repsInput(page, SQUAT, 4)).toHaveValue("5");
    await expect.poll(async () => (await dbSets(workoutId, "back-squat")).length, { timeout: 15_000 }).toBe(6);
    await setsList(page, SQUAT).getByRole("button", { name: "Set 4 options" }).click();
    const menu = page.getByRole("dialog", { name: "Set options" });
    await menu.getByRole("button", { name: "Delete set" }).click();
    await expect(menu).toBeHidden();
    await expect(completeButton(page, SQUAT, 4)).toHaveCount(0);
    await expect.poll(async () => (await dbSets(workoutId, "back-squat")).length, { timeout: 15_000 }).toBe(5);
  });

  await test.step("add a note", async () => {
    await exerciseCard(page, SQUAT).getByRole("button", { name: "Add note" }).click();
    const note = page.getByRole("textbox", { name: `Notes for ${SQUAT}` });
    await note.fill("Belt on, bar felt fast");
    await note.blur();
    await expect.poll(
      async () => (await rows<{ notes: string | null }>("select we.notes from workout_exercises we join exercises e on e.id = we.exercise_id where we.workout_id = ? and e.slug = 'back-squat'", [workoutId]))[0]?.notes,
      { timeout: 15_000 },
    ).toBe("Belt on, bar felt fast");
  });

  await test.step("go to the next exercise and back: data intact", async () => {
    await nextExercise(page);
    await expect(page.getByRole("heading", { level: 2, name: BENCH })).toBeVisible();
    await expect(page.getByText("Exercise 2 of 4")).toBeVisible();
    await prevExercise(page);
    await expect(page.getByRole("heading", { level: 2, name: SQUAT })).toBeVisible();
    await expect(completedButton(page, SQUAT, 1)).toBeVisible();
    await expect(completedButton(page, SQUAT, 2)).toBeVisible();
    await expect(weightInput(page, SQUAT, 3, "lb")).toHaveValue("135");
    await expect(repsInput(page, SQUAT, 3)).toHaveValue("5");
    await expect(page.getByRole("textbox", { name: `Notes for ${SQUAT}` })).toHaveValue("Belt on, bar felt fast");
    await expect(setsList(page, SQUAT).getByRole("radio", { name: "2", exact: true }).first()).toBeChecked();
  });

  await test.step("complete everything", async () => {
    await completeSet(page, SQUAT, "warm-up 1");
    await completeSet(page, SQUAT, "warm-up 2");
    await clock.advance(200);
    await completeSet(page, SQUAT, 3);
    // Up next card appears once the block is done.
    await page.getByRole("button", { name: /Up next/ }).click();
    await expect(page.getByRole("heading", { level: 2, name: BENCH })).toBeVisible();
    for (let i = 1; i <= 3; i++) {
      await clock.advance(180);
      await logSet(page, BENCH, i, { weight: "95", reps: "5" }, "lb");
    }
    await completeSet(page, BENCH, "warm-up 1");
    await completeSet(page, BENCH, "warm-up 2");
    await nextExercise(page);
    await expect(page.getByRole("heading", { level: 2, name: ROW })).toBeVisible();
    for (let i = 1; i <= 3; i++) {
      await clock.advance(180);
      await logSet(page, ROW, i, { weight: "95", reps: "5" }, "lb");
    }
    await completeSet(page, ROW, "warm-up 1");
    await completeSet(page, ROW, "warm-up 2");
    await nextExercise(page);
    await expect(page.getByRole("heading", { level: 2, name: PLANK })).toBeVisible();
    for (let i = 1; i <= 2; i++) {
      await typeValue(setsList(page, PLANK).getByRole("textbox", { name: `Set ${i} duration in seconds` }), "40");
      await completeSet(page, PLANK, i);
    }
    await expect(page.getByRole("progressbar", { name: "Sets completed" })).toHaveAttribute("aria-valuenow", "17");
    await expect(page.getByRole("progressbar", { name: "Sets completed" })).toHaveAttribute("aria-valuemax", "17");
    await expect(page.getByRole("button", { name: "Finish workout" })).toBeVisible();
  });

  await test.step("finish: the summary shows duration, sets, volume and records", async () => {
    // Started 09:00, finish at 09:52 simulated time.
    await clock.set("2026-01-05T09:52:00Z");
    await skipRest(page);
    await finishWorkout(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Day A\s*Squat & Bench/);
    const totals = page.getByRole("region", { name: "Workout totals" });
    await expect(totals).toContainText(/Duration\s*52\s*MIN/);
    await expect(totals).toContainText(/Sets\s*11/);
    await expect(totals).toContainText(/Lifted\s*5,145\s*LB/);
    await expect(page.getByRole("region", { name: "New record" })).toHaveCount(0);
    await expect(page.getByText(/week 1, day 1 done/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Next workout" })).toBeVisible();
    await expect(page.getByText(/Day B\s*Squat & Press/).first()).toBeVisible();
    await expect(page.getByText("Wednesday")).toBeVisible();
    // Reloading the summary is idempotent.
    await page.reload();
    await expect(page.locator("dl").first()).toContainText(/Sets\s*11/);
  });

  await test.step("the database holds what was typed, in kg", async () => {
    const w = await dbWorkout(workoutId);
    expect(w.status).toBe("completed");
    expect(w.duration_sec).toBe(52 * 60);
    expect(w.total_sets).toBe(11);
    expect(w.pr_count).toBe(0);
    expect(near(w.total_volume_kg!, 5145)).toBe(true);
    const squat = await dbSets(workoutId, "back-squat");
    expect(squat.map((s) => [s.set_type, s.reps, s.is_completed])).toEqual([
      ["warmup", 8, 1],
      ["warmup", 5, 1],
      ["working", 6, 1],
      ["working", 6, 1],
      ["working", 5, 1],
    ]);
    expect(near(squat[2].weight_kg!, 135)).toBe(true);
    expect(near(squat[0].weight_kg!, 70)).toBe(true);
    expect(near(squat[1].weight_kg!, 95)).toBe(true);
    expect(squat[2].rir).toBe(2);
    const bench = await dbSets(workoutId, "barbell-bench-press");
    expect(bench.filter((s) => s.set_type === "working").every((s) => s.is_completed === 1 && s.reps === 5 && near(s.weight_kg!, 95))).toBe(true);
    const plank = await dbSets(workoutId, "plank");
    expect(plank.length).toBe(2);
    const all = await dbSets(workoutId);
    expect(all.filter((s) => s.is_completed).length).toBe(17);
  });

  await test.step("history, exercise history, dashboard and program progress are updated", async () => {
    await page.goto("/history");
    const item = page.getByRole("link", { name: /Day A — Squat & Bench/ }).first();
    await expect(item).toBeVisible();
    await expect(item).toHaveAccessibleName(/Monday, January 5\./);
    await expect(item).toContainText(/52/);
    await expect(item).toContainText(/5,145/);
    await item.click();
    await expect(page).toHaveURL(new RegExp(`/history/${workoutId}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Day A — Squat & Bench");
    await expect(page.getByRole("heading", { level: 3, name: SQUAT })).toBeVisible();
    await expect(page.getByText("Belt on, bar felt fast")).toBeVisible();

    await page.goto("/exercises/back-squat");
    // e1RM (Epley) for 135 × 6 = 135 × 1.2 = 162 lb.
    await expect(page.locator("dl").first()).toContainText(/Estimated 1-rep max\s*162\s*lb/i);
    await expect(page.locator("dl").first()).toContainText(/Heaviest set\s*135 lb × 6 reps/i);
    await expect(page.getByText(/1 workout since/)).toBeVisible();
    const sections = page.getByRole("group", { name: "Exercise sections" });
    if (await sections.isVisible()) await sections.getByRole("button", { name: "History" }).click();
    await expect(page.getByText("135 × 6 · 135 × 6 · 135 × 5")).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/done for today/i);
    await expect(page.getByText(/Next up is/)).toContainText("Day B — Squat & Press");
    await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Monday: Day A — Squat & Bench, Done/ })).toBeVisible();
    await expect(page.getByText("1 of 3 workouts done")).toBeVisible();
    await expect(page.getByText(/1 of 36 workouts done\. You are in week 1 of 12\./)).toBeVisible();

    await page.goto("/programs/first-barbell");
    await expect(page.getByText("Current program")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Week 1, .*this week, 1 of 3 done/ })).toBeVisible();
    // Today's workout is done: the day is a "Done." row, and nothing on the page offers to start it again.
    await expect(page.getByRole("link", { name: /^Day A, Monday\. Done\./ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Start workout$/ })).toHaveCount(0);
    const [enr] = await rows<{ n: number }>("select count(*) as n from workouts where user_id = ? and status = 'completed'", [userId]);
    expect(enr.n).toBe(1);
  });
});
