/**
 * Week 2: six sessions in a row (Mon 5 … Fri 16 Jan). Each lands on the right program slot
 * with the right exercises, nothing is logged twice, the dashboard's weekly numbers and the
 * streak add up, and every lift carries its previous performance into the next session.
 */
import { test, expect } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { dbWorkoutsForUser, enroll, exerciseCard, goToExercise, onboard, runSession, startTodaysWorkout } from "./flows";

test.setTimeout(420_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";
const OHP = "Standing Overhead Press";

const DAYS = [
  { date: "2026-01-05", week: 1, day: 1, name: "Day A — Squat & Bench", second: BENCH, squat: "60" },
  { date: "2026-01-07", week: 1, day: 2, name: "Day B — Squat & Press", second: OHP, squat: "65" },
  { date: "2026-01-09", week: 1, day: 3, name: "Day A — Squat & Bench", second: BENCH, squat: "70" },
  { date: "2026-01-12", week: 2, day: 1, name: "Day B — Squat & Press", second: OHP, squat: "75" },
  { date: "2026-01-14", week: 2, day: 2, name: "Day A — Squat & Bench", second: BENCH, squat: "80" },
  { date: "2026-01-16", week: 2, day: 3, name: "Day B — Squat & Press", second: OHP, squat: "85" },
];

test("two full weeks: scheduling, carry-over, weekly stats and streak", async ({ page, clock }) => {
  const email = uniqueEmail("week2");
  await signUp(page, { email, name: "Rae Walsh" });
  await onboard(page, { units: "metric" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);
  const ids: string[] = [];

  for (const d of DAYS) {
    await test.step(`${d.date}: ${d.name}`, async () => {
      await clock.set(`${d.date}T09:00:00Z`);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Today", exact: true })).toBeVisible();
      await expect(page.getByText(new RegExp(`Week ${d.week} of 12, day ${d.day}\\.`))).toBeVisible();
      const region = page.getByRole("region", { name: "Exercises today" });
      await expect(region.getByRole("link", { name: d.second })).toBeVisible();
      await expect(region.getByRole("link", { name: d.second === BENCH ? OHP : BENCH })).toHaveCount(0);
      const squatRow = region.getByRole("row").filter({ hasText: SQUAT });
      if (d.week === 1 && d.day === 1) await expect(squatRow).toContainText("Find your load");
      else {
        await expect(page.getByRole("region", { name: "Today", exact: true })).toContainText(`${Number(d.squat) - 5} kg × 5`);
        await expect(squatRow).toContainText(`${d.squat} kg × 5`);
      }
      const id = await startTodaysWorkout(page, SQUAT);
      ids.push(id);
      if (d.week === 2 || d.day > 1) {
        await expect(exerciseCard(page, SQUAT).locator("dl").first()).toContainText(new RegExp(`Target\\s*${d.squat} kg × 5 reps\\s*Last time\\s*${Number(d.squat) - 5} × 5`));
      }
      await goToExercise(page, d.second);
      await goToExercise(page, SQUAT);
      await runSession(page, clock, [
        { name: SQUAT, sets: 3, weight: d.squat, reps: "5", rir: "2" },
        { name: d.second, sets: 3, weight: d.second === BENCH ? "40" : "30", reps: "5", rir: "2" },
      ]);
      await expect(page.getByText(new RegExp(`week ${d.week}, day ${d.day} done`))).toBeVisible();
    });
  }

  await test.step("the database holds exactly six workouts on the right slots", async () => {
    const workouts = await dbWorkoutsForUser(userId);
    expect(workouts.map((w) => [w.week_number, w.day_number, w.scheduled_date, w.name, w.status])).toEqual(DAYS.map((d) => [d.week, d.day, d.date, d.name, "completed"]));
    expect(new Set(workouts.map((w) => w.id)).size).toBe(6);
    expect(workouts.map((w) => w.id)).toEqual(ids);
    const dup = await rows<{ n: number }>("select count(*) as n from (select week_number, day_number from workouts where user_id = ? and status = 'completed' group by week_number, day_number having count(*) > 1)", [userId]);
    expect(dup[0].n).toBe(0);
    const squatSets = await rows<{ n: number }>(
      "select count(*) as n from workout_sets s join exercises e on e.id = s.exercise_id where s.user_id = ? and e.slug = 'back-squat' and s.is_completed = 1 and s.deleted_at is null",
      [userId],
    );
    expect(squatSets[0].n).toBe(18);
  });

  await test.step("dashboard after Friday 16 Jan: week 2 of 12, 3 / 3 sessions, two-week streak", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/done for today/i);
    await expect(page.getByText("3 of 3 workouts done")).toBeVisible();
    await expect(page.getByText(/6 of 36 workouts done\. You are in week 2 of 12\./)).toBeVisible();
    await expect(page.getByText(/Weeks in a row\s*2/)).toBeVisible();
    const week = page.getByRole("list", { name: "This week" });
    await expect(week.getByRole("listitem", { name: /Monday: Day B — Squat & Press, Done/ })).toBeVisible();
    await expect(week.getByRole("listitem", { name: /Wednesday: Day A — Squat & Bench, Done/ })).toBeVisible();
    await expect(week.getByRole("listitem", { name: /Friday: Day B — Squat & Press, Done/ })).toBeVisible();
    await expect(page.getByText(/Next up is/)).toContainText(/Day A — Squat & Bench\s*Monday/);
    await expect(page.getByRole("img", { name: "Program grid: 12 weeks of 3 workouts, 6 done, week 3 in progress" })).toBeVisible();
  });

  await test.step("progress and history agree", async () => {
    await page.goto("/progress");
    await expect(page.getByText(/Streak\s*2\s*weeks/i)).toBeVisible();
    await expect(page.getByText(/This week\s*3\s*of 3/i)).toBeVisible();
    await expect(page.getByText(/6 of 36 workouts done, week 2 of 12 in\s*First Barbell/)).toBeVisible();
    await page.goto("/history");
    await expect(page.getByText("First Barbell, week 2 of 12.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Workouts" }).getByRole("link", { name: /Day (A|B) — Squat & / })).toHaveCount(6);
    await expect(page.getByRole("region", { name: "Workouts" }).getByRole("link", { name: /Friday, January 16/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Workouts" }).getByRole("link", { name: /Monday, January 5/ })).toBeVisible();
    await page.goto("/programs/first-barbell");
    await expect(page.getByRole("link", { name: /^Week 1, .*3 of 3 done/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Week 2, .*this week, 3 of 3 done/ })).toBeVisible();
    await expect(page.getByText(/6 of 36 workouts done/)).toBeVisible();
  });

  await test.step("Mon 19 Jan: week 3 day 1 is next and the squat carries 90 kg", async () => {
    await clock.set("2026-01-19T09:00:00Z");
    await page.goto("/");
    await expect(page.getByText(/Week 3 of 12, day 1./)).toBeVisible();
    await expect(page.getByRole("region", { name: "Today", exact: true })).toContainText(/Last time\s*85 kg × 5/);
    const squatRow = page.getByRole("region", { name: "Exercises today" }).getByRole("row").filter({ hasText: SQUAT });
    await expect(squatRow).toContainText("90 kg × 5");
  });
});
