/**
 * USER B: brand new → onboarding (every step) → recommendations → Push Pull Legs (six days a week):
 * a full week with a missed day made up on the Saturday, the Sunday rest day, the week-2 rollover
 * with loads carried over, then a switch to 5/3/1 Boring But Big: history preserved, the right
 * week and day, percentage loads from the e1RMs earned on PPL, and the Easy week loading.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { dbEnrollments, dbRecords, dbWorkoutsForUser, exerciseCard, goToExercise, onboard, runSession, startRecommended, startTodaysWorkout } from "./flows";

test.setTimeout(480_000);

const BENCH = "Barbell Bench Press";
const OHP = "Standing Overhead Press";

/** The app's plate rounding of a percentage of an estimated max (metric: 2.5 kg steps). */
const pct = (e1rmKg: number, percent: number) => Math.round((e1rmKg * percent) / 100 / 2.5 + 1e-9) * 2.5;

test("a week of Push Pull Legs with a make-up day, then a switch to 5/3/1 that keeps the history", async ({ page, clock, health }, testInfo) => {
  const email = uniqueEmail("userb");
  await signUp(page, { email, name: "Ben Osei" });
  await onboard(page, { goal: /build muscle/i, level: /intermediate/i, days: 6, location: /commercial gym/i, units: "metric", bodyweight: "80", height: "180" });
  await expect(page.getByRole("region", { name: "Push Pull Legs" })).toContainText("Matches the 6 days a week you have.");
  await startRecommended(page, "Push Pull Legs");
  const userId = await userIdByEmail(email);

  const WEEK1 = [
    { date: "2026-01-05", day: 1, name: "Push A — Chest first", first: BENCH, lift: BENCH, weight: "60", reps: "8" },
    { date: "2026-01-06", day: 2, name: "Pull A — Rows first", first: "Barbell Row", lift: "Barbell Row", weight: "50", reps: "8" },
    { date: "2026-01-07", day: 3, name: "Legs A — Squat first", first: "Back Squat", lift: "Back Squat", weight: "80", reps: "8" },
    // Thursday (day 4, Push B) is missed.
    { date: "2026-01-09", day: 5, name: "Pull B — Pull-ups first", first: "Pull-Up", lift: "Seated Cable Row", weight: "50", reps: "10" },
    { date: "2026-01-10", day: 6, name: "Legs B — Hamstrings first", first: "Lying Leg Curl", lift: "Hack Squat", weight: "90", reps: "8" },
  ];

  for (const d of WEEK1) {
    await test.step(`${d.date}: ${d.name}`, async () => {
      await clock.set(`${d.date}T09:00:00Z`);
      await page.goto("/");
      const today = page.getByRole("region", { name: "Today", exact: true });
      await expect(today).toContainText(`Week 1 of 8, day ${d.day}.`);
      await expect(today.getByRole("heading", { level: 1 })).toHaveText(new RegExp(d.name.replace(" — ", "\\s*")));
      if (d.date === "2026-01-09") {
        // The missed Thursday is not pushed in front of today's session.
        await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Thursday: Push B — Shoulders first, Missed/ })).toBeVisible();
        await expect(today).not.toContainText("Make-up");
      }
      await startTodaysWorkout(page, d.first);
      await runSession(page, clock, [{ name: d.lift, sets: 3, weight: d.weight, reps: d.reps, rir: "3" }]);
      await expect(page.getByText(new RegExp(`week 1, day ${d.day} done`))).toBeVisible();
    });
  }

  await test.step("Sat 10 Jan, after training: the missed Thursday is offered as a make-up", async () => {
    await page.goto("/");
    const card = page.getByRole("region", { name: "Make-up workout" });
    await expect(card.getByRole("heading", { level: 1 })).toHaveText(/Push B\s*Shoulders first/);
    await expect(card).toContainText("Week 1 of 8, day 4.");
    await expect(page.getByText("5 of 6 workouts done")).toBeVisible();
    await card.getByRole("button", { name: "Start make-up workout" }).click();
    await page.waitForURL(/\/workout\/[0-9a-f-]{36}$/);
    await runSession(page, clock, [{ name: OHP, sets: 3, weight: "40", reps: "8", rir: "3" }]);
    await expect(page.getByText(/week 1, day 4 done/)).toBeVisible();
    const made = (await dbWorkoutsForUser(userId)).find((w) => w.day_number === 4)!;
    expect(made).toMatchObject({ week_number: 1, day_number: 4, status: "completed", name: "Push B — Shoulders first" });
    // A made-up slot keeps the slot's own date, so the week reads as planned.
    expect(made.scheduled_date).toBe("2026-01-08");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/done for today/i);
    await expect(page.getByText("6 of 6 workouts done")).toBeVisible();
    await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Thursday: Push B — Shoulders first, Done/ })).toBeVisible();
  });

  await test.step("Sun 11 Jan: rest day, next up is week 2 day 1 tomorrow", async () => {
    await clock.set("2026-01-11T09:00:00Z");
    await page.goto("/");
    await expect(page.getByText("Rest day", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/recover today/i);
    await expect(page.getByText(/Next up is/)).toContainText(/Push A — Chest first\s*tomorrow/);
    await expect(page.getByText(/Week 2 of 8, day 1\./)).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: "Start workout" })).toHaveCount(0);
    await expect(page.getByText("6 of 6 workouts done")).toBeVisible();
    await expect(page.getByText(/6 of 48 workouts done\. You are in week 1 of 8\./)).toBeVisible();
    await expect(page.getByRole("region", { name: "Snapshot" })).toContainText(/Weeks in a row\s*1/);
  });

  await test.step("Mon 12 Jan: week 2 rolls over and the bench carries last week's load", async () => {
    await clock.set("2026-01-12T09:00:00Z");
    await page.goto("/");
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today).toContainText("Week 2 of 8, day 1.");
    // 60 × 8 inside the 6–10 range last time: same load, one more rep.
    await expect(today).toContainText(/Barbell Bench Press today\s*60\s*kg\s*×\s*9\s*reps/);
    await expect(today).toContainText(/Last time\s*60 kg × 8/);
    await expect(page.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Monday: Push A — Chest first, Today/ })).toBeVisible();
    await startTodaysWorkout(page, BENCH);
    await expect(exerciseCard(page, BENCH).locator("dl").first()).toContainText(/Target\s*60 kg × 9 reps\s*Last time\s*60 × 8/);
    await expect(exerciseCard(page, BENCH)).toContainText("Same load. Push every set to 9 reps before adding weight.");
    // Every set at the top of the range with the target effort: next time adds 2.5 kg.
    await runSession(page, clock, [{ name: BENCH, sets: 3, weight: "60", reps: "10", rir: "3" }]);
    await expect(page.getByText(/week 2, day 1 done/)).toBeVisible();
    // The summary's "target moves to" line is about the next workout's lead lift (Pull A: the row).
    await expect(page.getByText(/Barbell Row target moves to 50 kg × 9 reps\./)).toBeVisible();
  });

  let e1rmOhp = 0;
  let e1rmBench = 0;
  await test.step("Tue 13 Jan: switch to 5/3/1 Boring But Big; the PPL history stays", async () => {
    await clock.set("2026-01-13T09:00:00Z");
    await page.goto("/programs/five-three-one");
    await page.getByRole("complementary").getByRole("button", { name: "Start program" }).click();
    const dialog = page.getByRole("dialog", { name: "End Push Pull Legs?" });
    await expect(dialog).toContainText("Push Pull Legs ends and 5/3/1 Boring But Big takes its place on your schedule.");
    await expect(dialog).toContainText("Completed workouts, records and progress charts are kept.");
    await expect(dialog).toContainText(/Training days\s*Mon, Tue, Thu, Fri/);
    await dialog.getByRole("button", { name: "Start 5/3/1 Boring But Big" }).click();
    await page.waitForURL((u) => u.pathname === "/", { timeout: 20_000 });
    const enr = await dbEnrollments(userId);
    expect(enr.map((e) => [e.slug, e.status])).toEqual([
      ["push-pull-legs", "abandoned"],
      ["five-three-one", "active"],
    ]);
    expect(enr[1]).toMatchObject({ start_date: "2026-01-13", training_weekdays: "[1,2,4,5]" });
    // Nothing was deleted: seven PPL workouts, their sets and the records they set.
    const workouts = await dbWorkoutsForUser(userId);
    expect(workouts.length).toBe(7);
    expect(workouts.every((w) => w.status === "completed")).toBe(true);
    const recs = await dbRecords(userId);
    e1rmOhp = recs.filter((r) => r.exercise_slug === "overhead-press" && r.kind === "est_1rm").map((r) => r.value).sort((a, b) => b - a)[0];
    e1rmBench = recs.filter((r) => r.exercise_slug === "barbell-bench-press" && r.kind === "est_1rm").map((r) => r.value).sort((a, b) => b - a)[0];
    expect(Math.abs(e1rmOhp - 40 * (1 + 8 / 30))).toBeLessThan(0.01);
    expect(Math.abs(e1rmBench - 60 * (1 + 10 / 30))).toBeLessThan(0.01);
    await page.goto("/history");
    await expect(page.getByRole("region", { name: "Workouts" }).getByRole("link", { name: /Tap for its sets/ })).toHaveCount(7);
    await expect(page.getByRole("combobox", { name: "Program" }).getByRole("option", { name: "Push Pull Legs" })).toHaveCount(1);
    await page.goto("/programs");
    await expect(page.getByRole("region", { name: "Current program" })).toContainText("5/3/1 Boring But Big");
    // Tuesday the 13th: Monday was the first training day of this week, so week 1 starts next Monday.
    await page.goto("/");
    await expect(page.getByText("Starting soon", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Week 1 starts Monday/);
    await expect(page.getByRole("heading", { level: 2, name: /Press\s*Overhead press/ })).toBeVisible();
  });

  await test.step("Mon 19 Jan: 5/3/1 week 1, day 1 with percentage loads from the PPL e1RMs", async () => {
    await clock.set("2026-01-19T09:00:00Z");
    await page.goto("/");
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today.getByRole("heading", { level: 1 })).toHaveText(/Press\s*Overhead press/);
    await expect(today).toContainText("Week 1 of 12, day 1.");
    // Top set of the 5s wave: 85% of a 90% training max = 76.5% of the estimated max.
    const topOhp = pct(e1rmOhp, 76.5);
    await expect(today).toContainText(new RegExp(`Standing Overhead Press today\\s*${topOhp}\\s*kg\\s*×\\s*5\\s*reps`));
    const lifts = page.getByRole("region", { name: "Exercises today" });
    await expect(lifts.getByRole("row").filter({ hasText: OHP })).toContainText(`${topOhp} kg × 5`);
    // Boring But Big bench: five sets of ten at 45% of the estimated max.
    await expect(lifts.getByRole("row").filter({ hasText: BENCH })).toContainText(`${pct(e1rmBench, 45)} kg × 10`);
    await startTodaysWorkout(page, OHP);
    const ohp = exerciseCard(page, OHP);
    await expect(ohp).toContainText(`Top set at 76.5% of your ${Math.round(e1rmOhp)} kg estimated max.`);
    await expect(ohp.locator("dl").first()).toContainText(new RegExp(`Target\\s*${topOhp} kg × 5 reps\\s*Last time\\s*40 × 8`));
    // The three waves load up from the training max: 58.5 / 67.5 / 76.5% of the e1RM.
    const list = page.getByRole("list", { name: `${OHP} sets` });
    await expect(list.getByRole("textbox", { name: "Set 1 weight in kg" })).toHaveValue(String(pct(e1rmOhp, 58.5)));
    await expect(list.getByRole("textbox", { name: "Set 2 weight in kg" })).toHaveValue(String(pct(e1rmOhp, 67.5)));
    await expect(list.getByRole("textbox", { name: "Set 3 weight in kg" })).toHaveValue(String(topOhp));
    await expect(list.getByRole("button", { name: "Set 3 options, AMRAP" })).toBeVisible();
    const w = (await dbWorkoutsForUser(userId)).at(-1)!;
    expect(w).toMatchObject({ week_number: 1, day_number: 1, scheduled_date: "2026-01-19", name: "Press — Overhead press", status: "in_progress" });
    await runSession(page, clock, [{ name: OHP, sets: 3, reps: "5", rir: "2" }]);
    await expect(page.getByText(/5\/3\/1 Boring But Big, week 1, day 1 done/)).toBeVisible();
  });

  await test.step("Mon 9 Feb: week 4 is the Easy week and loads accordingly", async () => {
    await clock.set("2026-02-09T09:00:00Z");
    await page.goto("/programs/five-three-one");
    await expect(page.getByRole("link", { name: /^Week 4, Easy, this week/ })).toBeVisible();
    await page.goto("/");
    const today = page.getByRole("region", { name: "Today", exact: true });
    await expect(today).toContainText("Week 4 of 12, day 1.");
    await expect(today.getByRole("heading", { level: 1 })).toHaveText(/Press\s*Overhead press/);
    await startTodaysWorkout(page, OHP);
    const ohp = exerciseCard(page, OHP);
    // Light week: three sets of five at 40 / 50 / 60% of the training max, far from failure, one warm-up.
    await expect(ohp).toContainText("3 sets of 5 reps");
    await expect(ohp).toContainText("leave 5 reps in the tank");
    const list = page.getByRole("list", { name: `${OHP} sets` });
    await expect(list.getByRole("textbox", { name: "Set warm-up 1 weight in kg" })).toBeVisible();
    await expect(list.getByRole("textbox", { name: "Set warm-up 2 weight in kg" })).toHaveCount(0);
    await expect(list.getByRole("textbox", { name: "Set 3 weight in kg" })).toHaveValue(String(pct(e1rmOhp, 54)));
    await expect(list.getByRole("button", { name: /AMRAP/ })).toHaveCount(0);
    await goToExercise(page, BENCH);
    const bench = exerciseCard(page, BENCH);
    await expect(bench).toContainText("3 sets of 10 reps");
    await expect(bench).toContainText("leave 4 reps in the tank");
  });

  await expectHealthy(health, testInfo, "ppl-to-531");
});
