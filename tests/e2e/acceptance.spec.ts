/**
 * Section 18 of the QA brief as ONE journey on ONE fresh account, on the new Push Pull Legs
 * programme and the plasma-glow workout mode:
 *
 *   register → onboarding → select programme → today's workout → start → log weight and reps →
 *   complete sets → rest timer → navigate between exercises (incl. the superset block) → interrupt
 *   and recover → finish → summary → personal records → exercise history → progress charts →
 *   bodyweight → nutrition → return the following day → verify the next workout.
 *
 * Every step is checked in the UI and in the database. Runs unchanged on the mobile, desktop and
 * (opt-in) mobile-webkit projects, and at any E2E_VIEWPORT width.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import {
  completeButton,
  completedButton,
  completeSet,
  dbRecords,
  dbSets,
  dbWorkout,
  dbWorkoutsForUser,
  discardWorkout,
  effortGroup,
  exerciseCard,
  fillSet,
  goToExercise,
  logSet,
  nextExercise,
  onboard,
  openExerciseSection,
  prevExercise,
  repsInput,
  restTimer,
  skipRest,
  startRecommended,
  startTodaysWorkout,
  waitForWorkoutMode,
  weightInput,
} from "./flows";

test.setTimeout(420_000);

const PROGRAM = "Push Pull Legs";
const BENCH = "Barbell Bench Press";
const INCLINE = "Incline Dumbbell Press";
const A1 = "Overhead Cable Triceps Extension";
const A2 = "Cable Triceps Pushdown";

test("final acceptance: register through to the next day's workout on one account", async ({ page, context, clock, health }, testInfo) => {
  const email = uniqueEmail("accept");
  const name = "Ada Quinn";
  let userId = "";
  let workoutId = "";

  await test.step("REGISTER ACCOUNT", async () => {
    await signUp(page, { email, name });
    await expect(page).toHaveURL(/\/onboarding$/);
    userId = await userIdByEmail(email);
    const [u] = await rows<{ name: string; email: string }>("select name, email from users where id = ?", [userId]);
    expect(u).toEqual({ name, email: email.toLowerCase() });
  });

  await test.step("COMPLETE ONBOARDING (every step, explicit Continue)", async () => {
    await onboard(page, { goal: /build muscle/i, level: /intermediate/i, days: 6, location: /commercial gym/i, units: "metric", bodyweight: "78", height: "176" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/your best match/i);
    await expect(page.getByRole("region", { name: PROGRAM })).toContainText("Top pick");
    const [p] = await rows<{ goal: string; experience: string; days_per_week: number; location: string; height_cm: number; onboarded_at: number | null }>(
      "select goal, experience, days_per_week, location, height_cm, onboarded_at from profiles where user_id = ?",
      [userId],
    );
    expect(p).toMatchObject({ goal: "build_muscle", experience: "intermediate", days_per_week: 6, location: "commercial_gym", height_cm: 176 });
    expect(p.onboarded_at).not.toBeNull();
    expect(await rows("select units from user_settings where user_id = ?", [userId])).toEqual([{ units: "metric" }]);
    expect(await rows("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null", [userId])).toEqual([{ date: "2026-01-05", weight_kg: 78 }]);
  });

  await test.step("SELECT PROGRAM (from the recommendations)", async () => {
    await startRecommended(page, PROGRAM);
    const enr = await rows<{ start_date: string; training_weekdays: string; status: string }>("select start_date, training_weekdays, status from program_enrollments where user_id = ?", [userId]);
    expect(enr).toEqual([{ start_date: "2026-01-05", training_weekdays: "[1,2,3,4,5,6]", status: "active" }]);
  });

  await test.step("VIEW TODAY'S WORKOUT", async () => {
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today.getByRole("heading", { level: 1 })).toHaveText(/Push A\s*Chest first/);
    await expect(today).toContainText("Week 1 of 8, day 1.");
    await expect(today).toContainText("6 exercises, 18 sets");
    const lifts = page.getByRole("region", { name: "Exercises today" });
    await expect(lifts.getByRole("row")).toHaveCount(6);
    await expect(lifts.getByRole("link", { name: BENCH })).toBeVisible();
    await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Monday: Push A — Chest first, Today/ })).toBeVisible();
    await expect(page.getByText("0 of 6 workouts done")).toBeVisible();
    // A reload changes nothing.
    await page.reload();
    await expect(page.getByRole("region", { name: "Today", exact: true }).getByRole("heading", { level: 1 })).toHaveText(/Push A\s*Chest first/);
  });

  await test.step("START WORKOUT", async () => {
    workoutId = await startTodaysWorkout(page, BENCH);
    await expect(page.getByText("Exercise 1 of 5")).toBeVisible(); // the superset counts as one block
    const w = await dbWorkout(workoutId);
    expect(w).toMatchObject({ status: "in_progress", week_number: 1, day_number: 1, scheduled_date: "2026-01-05", name: "Push A — Chest first" });
    // The how-to row opens on a first meeting.
    await expect(exerciseCard(page, BENCH).getByRole("button", { name: "Hide how to do it" })).toBeVisible();
  });

  await test.step("LOG WEIGHT AND REPS: later sets and warm-ups follow the first load", async () => {
    await expect(exerciseCard(page, BENCH)).toContainText("3 sets of 6–10 reps");
    await fillSet(page, BENCH, 1, { weight: "60", reps: "8" });
    await expect(weightInput(page, BENCH, 2, "kg")).toHaveValue("60");
    await expect(weightInput(page, BENCH, 3, "kg")).toHaveValue("60");
    await expect(repsInput(page, BENCH, 3)).toHaveValue("8");
    await expect(weightInput(page, BENCH, "warm-up 1", "kg")).toHaveValue("30");
    await expect(weightInput(page, BENCH, "warm-up 2", "kg")).toHaveValue("42.5");
    await expect.poll(async () => (await dbSets(workoutId, "barbell-bench-press")).map((s) => s.weight_kg), { timeout: 15_000 }).toEqual([30, 42.5, 60, 60, 60]);
  });

  await test.step("COMPLETE SETS and USE REST TIMER (pause, +30, resume, −30, skip)", async () => {
    await completeSet(page, BENCH, 1, { skipRest: false });
    // The how-to row collapses on the first tick.
    await expect(exerciseCard(page, BENCH).getByRole("button", { name: "How to do it", expanded: false })).toBeVisible();
    const timer = restTimer(page);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 02:30 remaining$/);
    await expect(timer).toContainText("Up next: set 2 of 3");
    await expect(timer).toContainText("60 kg × 8 reps");
    await timer.getByRole("button", { name: "Pause timer" }).click();
    await expect(timer).toHaveAttribute("aria-label", /02:30 remaining, paused/);
    await timer.getByRole("button", { name: "Add 30 seconds" }).click();
    await expect(timer).toHaveAttribute("aria-label", /03:00 remaining, paused/);
    await timer.getByRole("button", { name: "Resume timer" }).click();
    await expect(timer).toHaveAttribute("aria-label", /03:00 remaining$/);
    await timer.getByRole("button", { name: "Subtract 30 seconds" }).click();
    await expect(timer).toHaveAttribute("aria-label", /02:30 remaining$/);
    await clock.advance(30);
    await expect(timer).toHaveAttribute("aria-label", /02:00 remaining$/);
    await timer.getByRole("button", { name: "Skip rest" }).click();
    await expect(timer).toBeHidden();
    await effortGroup(page, BENCH, 1).getByRole("radio", { name: "2", exact: true }).click();
    await clock.advance(120);
    await logSet(page, BENCH, 2, { rir: "2" });
    await clock.advance(120);
    await logSet(page, BENCH, 3, { rir: "2" });
    await completeSet(page, BENCH, "warm-up 1");
    await completeSet(page, BENCH, "warm-up 2");
    await expect(page.getByRole("progressbar", { name: "Sets completed" })).toHaveAttribute("aria-valuenow", "5");
    await expect(page.getByRole("button", { name: /Up next/ })).toContainText(INCLINE);
    // The screen is optimistic; the save follows within a second (the outbox batches for 600 ms).
    await expect.poll(async () => (await dbSets(workoutId, "barbell-bench-press")).map((s) => [s.set_type, s.weight_kg, s.reps, s.rir, s.is_completed]), { timeout: 15_000 }).toEqual([
      ["warmup", 30, 8, null, 1],
      ["warmup", 42.5, 5, null, 1],
      ["working", 60, 8, 2, 1],
      ["working", 60, 8, 2, 1],
      ["working", 60, 8, 2, 1],
    ]);
  });

  await test.step("NAVIGATE BETWEEN EXERCISES: next, previous, the list, the superset block", async () => {
    await nextExercise(page);
    await expect(page.getByRole("heading", { level: 2, name: INCLINE })).toBeVisible();
    await expect(page.getByText("Exercise 2 of 5")).toBeVisible();
    await prevExercise(page);
    await expect(completedButton(page, BENCH, 3)).toBeVisible();
    await goToExercise(page, A1);
    await expect(page.getByText("Exercise 5 of 5")).toBeVisible();
    await expect(page.getByText("Superset A", { exact: true })).toBeVisible();
    await expect(page.getByText(`Go straight from ${A1} to ${A2}, then rest 90 sec.`)).toBeVisible();
    await expect(exerciseCard(page, A2)).toBeVisible();
    // A1's set: no rest yet (go straight to A2); after A2's set the 90 s rest names A1's next set.
    await fillSet(page, A1, 1, { weight: "20", reps: "12" });
    await completeSet(page, A1, 1, { skipRest: false });
    await expect(restTimer(page)).toBeHidden();
    await fillSet(page, A2, 1, { weight: "25", reps: "12" });
    await completeSet(page, A2, 1, { skipRest: false });
    const timer = restTimer(page);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 01:30 remaining$/);
    await expect(timer).toContainText(`Up next: ${A1}, set 2 of 3`);
    await expect(timer).toContainText("20 kg × 12 reps");
  });

  await test.step("INTERRUPT AND RECOVER: reload with the rest running, leave and resume from home, a second tab", async () => {
    await clock.advance(30);
    await page.reload();
    await waitForWorkoutMode(page, A1);
    await expect(completedButton(page, A1, 1)).toBeVisible();
    await expect(completedButton(page, A2, 1)).toBeVisible();
    await expect(restTimer(page)).toHaveAttribute("aria-label", /Rest timer, 01:00 remaining$/);
    await skipRest(page);
    await page.getByRole("link", { name: /Leave workout mode/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/workout in progress/i);
    await page.getByRole("link", { name: "Resume workout" }).click();
    await expect(page).toHaveURL(new RegExp(`/workout/${workoutId}$`));
    await waitForWorkoutMode(page);
    await goToExercise(page, BENCH);
    await expect(completedButton(page, BENCH, 1)).toBeVisible();
    await expect(completedButton(page, BENCH, 3)).toBeVisible();
    const page2 = await context.newPage();
    await clock.apply(page2);
    await page2.goto(`/workout/${workoutId}`);
    await waitForWorkoutMode(page2, BENCH);
    await expect(completedButton(page2, BENCH, 2)).toBeVisible();
    await page2.close();
    const all = await rows<{ slug: string; n: number; done: number }>(
      `select e.slug, count(*) as n, sum(s.is_completed) as done from workout_sets s join exercises e on e.id = s.exercise_id
        where s.workout_id = ? and s.deleted_at is null group by e.slug order by e.slug`,
      [workoutId],
    );
    expect(all).toEqual([
      { slug: "barbell-bench-press", n: 5, done: 5 },
      { slug: "cable-lateral-raise", n: 3, done: 0 },
      { slug: "incline-dumbbell-press", n: 3, done: 0 },
      { slug: "overhead-triceps-extension", n: 3, done: 1 },
      { slug: "seated-dumbbell-press", n: 3, done: 0 },
      { slug: "triceps-pushdown", n: 3, done: 1 },
    ]);
    expect((await dbWorkoutsForUser(userId)).length).toBe(1);
  });

  await test.step("FINISH WORKOUT", async () => {
    await clock.set("2026-01-05T09:48:00Z");
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    const dialog = page.getByRole("dialog", { name: "Finish workout?" });
    await expect(dialog).toContainText("13 planned sets not logged.");
    await dialog.getByRole("button", { name: "Finish workout" }).click();
    await page.waitForURL(new RegExp(`/workout/${workoutId}/summary$`), { timeout: 30_000 });
    const w = await dbWorkout(workoutId);
    expect(w.status).toBe("completed");
    expect(w.duration_sec).toBe(48 * 60);
    expect(w.total_sets).toBe(5);
    expect(w.total_volume_kg).toBe(1980); // 3 × 60 × 8 + 20 × 12 + 25 × 12; warm-ups do not count
    expect(w.pr_count).toBe(0); // first exposure: a baseline, not a record
  });

  await test.step("VIEW WORKOUT SUMMARY", async () => {
    await expect(page.getByText(`${PROGRAM}, week 1, day 1 done`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Push A\s*Chest first/);
    await expect(page.getByText(/Monday, January 5\. 48 minutes, 5 sets, 1,980 kg\./)).toBeVisible();
    const totals = page.getByRole("region", { name: "Workout totals" });
    await expect(totals).toContainText(/Duration\s*48\s*MIN/);
    await expect(totals).toContainText(/Sets\s*5/);
    await expect(totals).toContainText(/Lifted\s*1,980\s*KG/);
    await expect(page.getByRole("region", { name: "New record" })).toHaveCount(0);
    const lifts = page.getByRole("table", { name: "Top set per lift" });
    await expect(lifts.getByRole("row").filter({ hasText: BENCH })).toContainText(/60 kg × 8\s*First/);
    await expect(page.getByRole("heading", { name: "Next workout" })).toBeVisible();
    await expect(page.getByText(/Pull A\s*Rows first/).first()).toBeVisible();
    await expect(page.getByText("Tomorrow")).toBeVisible();
    await expect(page.getByText("Week 1, day 2")).toBeVisible();
    // Reopening the finished workout lands on its summary: it cannot be finished twice or logged into.
    await page.goto(`/workout/${workoutId}`);
    await expect(page).toHaveURL(new RegExp(`/workout/${workoutId}/summary$`));
    await expect(page.locator("header").getByRole("button", { name: "Finish" })).toHaveCount(0);
    await expect(completeButton(page, BENCH, 1)).toHaveCount(0);
    expect((await dbWorkoutsForUser(userId)).length).toBe(1);
  });

  await test.step("CHECK PERSONAL RECORDS", async () => {
    const recs = await dbRecords(userId, "barbell-bench-press");
    expect(recs.map((r) => r.kind).sort()).toEqual(expect.arrayContaining(["est_1rm", "max_weight"]));
    const e1 = recs.find((r) => r.kind === "est_1rm")!;
    expect(Math.abs(e1.value - 60 * (1 + 8 / 30))).toBeLessThan(0.01); // Epley: 76 kg
    expect(e1.workout_id).toBe(workoutId);
    await page.goto("/progress/records");
    const bests = page.getByRole("region", { name: "Current bests" });
    const bench = bests.getByRole("listitem").filter({ has: page.getByRole("link", { name: BENCH }) });
    await expect(bench).toContainText(/Estimated 1-rep max\s*from 60 × 8\s*76 kg/); // plain words since the round-2 records rework
    await expect(bench).toContainText(/from 60 × 8/);
    await expect(bench).toContainText(/Heaviest\s*60 kg × 8/);
    await expect(page.getByRole("region", { name: "Recent" })).toContainText("No improvements yet");
  });

  await test.step("VIEW EXERCISE HISTORY", async () => {
    await page.goto("/exercises/barbell-bench-press");
    const numbers = page.getByRole("region", { name: "Your numbers" });
    await expect(numbers).toContainText(/Estimated 1-rep max\s*76\s*KG/i);
    await expect(numbers).toContainText(/Heaviest set\s*60 kg × 8 reps/);
    await expect(numbers).toContainText("1 workout since Jan 5.");
    await expect(page.getByRole("region", { name: "In your program" })).toContainText("Push A — Chest first");
    await openExerciseSection(page, "History");
    await expect(page.getByText("60 × 8 · 60 × 8 · 60 × 8")).toBeVisible();
  });

  await test.step("CHECK PROGRESS CHARTS", async () => {
    await page.goto("/progress");
    await expect(page.getByRole("img", { name: new RegExp(`${BENCH}, estimated 1-rep max`) })).toBeVisible();
    await expect(page.getByRole("region", { name: "Strength" })).toContainText(/Estimated 1-rep max\s*76\s*KG/i);
    await expect(page.getByRole("region", { name: "Volume" })).toContainText(/This week\s*1,980\s*KG/i);
    await expect(page.getByRole("img", { name: /Weight lifted in working sets per week/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Consistency" })).toContainText(/This week\s*1\s*of 6/i);
    await page.getByRole("region", { name: "Strength" }).getByRole("button", { name: "Show data table" }).click();
    await expect(page.getByRole("region", { name: "Strength" }).getByRole("table")).toContainText("76");
  });

  await test.step("UPDATE BODYWEIGHT (same day as the onboarding weigh-in: one row, updated)", async () => {
    await page.goto("/body");
    await expect(page.getByText("Already logged today. Saving again updates it.")).toBeVisible();
    await page.getByRole("textbox", { name: /^Weight in kg/i }).fill("77.6");
    await page.getByRole("button", { name: "Save weigh-in" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(page.getByRole("table").first().getByRole("row").filter({ hasText: "Jan 5" })).toContainText(/77\.6\s*kg/i);
    expect(await rows("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null", [userId])).toEqual([{ date: "2026-01-05", weight_kg: 77.6 }]);
  });

  await test.step("LOG NUTRITION", async () => {
    await page.goto("/nutrition");
    await expect(page.getByText("Monday, January 5")).toBeVisible();
    await page.getByRole("button", { name: "Add food to Lunch" }).click();
    const sheet = page.getByRole("dialog", { name: "Add to Lunch" });
    await sheet.getByRole("tab", { name: "Quick add" }).click();
    await sheet.getByRole("textbox", { name: "Name" }).fill("Chicken and rice");
    await sheet.getByRole("spinbutton", { name: /Calories/ }).fill("650");
    await sheet.getByRole("spinbutton", { name: /Protein/ }).fill("45");
    await sheet.getByRole("spinbutton", { name: /Carbs/ }).fill("80");
    await sheet.getByRole("spinbutton", { name: /Fat/ }).fill("12");
    await sheet.getByRole("button", { name: "Add to Lunch" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("region", { name: "Lunch" }).getByRole("heading", { level: 3 })).toContainText("650 kcal");
    const summary = page.getByRole("region", { name: "Today so far" });
    await expect(summary).toContainText(/Calories\s*650\s*kcal/);
    await expect(summary).toContainText(/Protein\s*45\s*g/);
    await expect(summary).toContainText(/Carbs\s*80\s*g/);
    await expect(summary).toContainText(/Fat\s*12\s*g/);
    expect(await rows("select date, name, servings, calories, protein_g, carbs_g, fat_g from nutrition_entries where user_id = ? and deleted_at is null", [userId])).toEqual([
      { date: "2026-01-05", name: "Chicken and rice", servings: 1, calories: 650, protein_g: 45, carbs_g: 80, fat_g: 12 },
    ]);
    await page.goto("/");
    await page.goto("/nutrition");
    await expect(page.getByRole("region", { name: "Lunch" }).getByRole("heading", { level: 3 })).toContainText("650 kcal");
  });

  await test.step("RETURN THE FOLLOWING DAY and VERIFY NEXT WORKOUT", async () => {
    await clock.set("2026-01-06T08:30:00Z");
    await page.goto("/");
    await expect(page.getByText("Tuesday", { exact: false }).first()).toBeVisible();
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today.getByRole("heading", { level: 1 })).toHaveText(/Pull A\s*Rows first/);
    await expect(today).toContainText("Week 1 of 8, day 2.");
    await expect(page.getByRole("region", { name: "Exercises today" }).getByRole("link", { name: "Barbell Row" })).toBeVisible();
    const week = page.getByRole("list", { name: "This week" });
    await expect(week.getByRole("listitem", { name: /Monday: Push A — Chest first, Done/ })).toBeVisible();
    await expect(week.getByRole("listitem", { name: /Tuesday: Pull A — Rows first, Today/ })).toBeVisible();
    await expect(page.getByText("1 of 6 workouts done")).toBeVisible();
    await expect(page.getByRole("region", { name: "Snapshot" })).toContainText(/Bodyweight\s*77\.6/);
    await expect(page.getByRole("region", { name: "Snapshot" })).toContainText(/Weeks in a row\s*1/);
    await expect(page.getByText(/1 of 48 workouts done\. You are in week 1 of 8\./)).toBeVisible();
    // Yesterday is in History and the nutrition day offers to copy yesterday's lunch.
    await page.goto("/history");
    await expect(page.getByRole("link", { name: /Push A — Chest first, Monday, January 5/ })).toBeVisible();
    await page.goto("/nutrition");
    await expect(page.getByRole("region", { name: "Lunch" }).getByRole("button", { name: /Copy from yesterday/ })).toContainText("1 item, 650 kcal");
    // The next workout starts on its own slot.
    const id2 = await startTodaysWorkout(page, "Barbell Row");
    expect(await dbWorkout(id2)).toMatchObject({ status: "in_progress", week_number: 1, day_number: 2, scheduled_date: "2026-01-06", name: "Pull A — Rows first" });
    await expect(page.getByText("Exercise 1 of 5")).toBeVisible();
    await discardWorkout(page);
    expect((await dbWorkoutsForUser(userId)).map((w) => w.status)).toEqual(["completed"]);
  });

  await expectHealthy(health, testInfo, "acceptance");
});
