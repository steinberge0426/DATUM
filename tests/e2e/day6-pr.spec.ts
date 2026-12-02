/**
 * Day 6: a personal record. The Monday session sets the baseline (never celebrated); on
 * Friday a heavier bench beats it. The PR must show in training mode, on the summary, the
 * records page, the exercise page and the progress charts, with e1RM = weight × (1 + reps/30)
 * (Epley), and a reload of the summary must not record it twice.
 */
import { test, expect } from "./fixtures";
import { signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { dbRecords, dbWorkout, enroll, exerciseCard, goToExercise, logSet, onboard, runSession, setsList, startTodaysWorkout } from "./flows";

test.setTimeout(300_000);

const SQUAT = "Back Squat";
const BENCH = "Barbell Bench Press";

test("beating a stored best is a PR everywhere, exactly once", async ({ page, clock }) => {
  const email = uniqueEmail("day6");
  await signUp(page, { email, name: "Ava Chen" });
  await onboard(page, { units: "metric" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);

  await test.step("Mon 5 Jan: baseline, no PR celebrated", async () => {
    await startTodaysWorkout(page, SQUAT);
    const id = await runSession(page, clock, [
      { name: SQUAT, sets: 3, weight: "60", reps: "5", rir: "2" },
      { name: BENCH, sets: 3, weight: "40", reps: "5", rir: "2" },
    ]);
    expect((await dbWorkout(id)).pr_count).toBe(0);
    await expect(page.locator("dl").first()).toContainText(/Records\s*00/);
    const baseline = await dbRecords(userId, "barbell-bench-press");
    expect(baseline.every((r) => r.previous_value == null)).toBe(true);
    // Baseline e1RM for 40 × 5 = 46.67 kg.
    expect(baseline.find((r) => r.kind === "est_1rm")?.value).toBeCloseTo(40 * (1 + 5 / 30), 5);
  });

  let fridayId = "";
  await test.step("Fri 9 Jan: 50 × 6 on the bench is a live PR", async () => {
    await clock.set("2026-01-09T09:00:00Z");
    fridayId = await startTodaysWorkout(page, SQUAT);
    await goToExercise(page, BENCH);
    await clock.advance(90);
    await logSet(page, BENCH, 1, { weight: "50", reps: "6", rir: "1" });
    const banner = page.getByRole("status").filter({ hasText: "New personal record" });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(BENCH);
    await expect(banner).toContainText("50 × 6");
    await expect(banner).toContainText(/Estimated 1RM\s*60 kg/);
    await expect(setsList(page, BENCH).getByText("Personal record")).toBeVisible();
    await clock.advance(90);
    await logSet(page, BENCH, 2, { reps: "6", rir: "1" });
    await clock.advance(90);
    await logSet(page, BENCH, 3, { reps: "5", rir: "0" });
    await clock.advance(120);
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    await page.getByRole("dialog", { name: "Finish workout?" }).getByRole("button", { name: "Finish workout" }).click();
    await page.waitForURL(/\/summary$/);
  });

  await test.step("the summary headlines the PR with the Epley e1RM", async () => {
    await expect(page.locator("dl").first()).toContainText(/Records\s*01\s*PR/);
    const pr = page.getByRole("region", { name: "New PR" });
    await expect(pr.getByRole("link", { name: BENCH })).toBeVisible();
    await expect(pr).toContainText("50 × 6");
    await expect(pr).toContainText(/Est\. 1RM\s*60 kg/);
    await expect(pr).toContainText("was 46.75 kg · +13.25");
    const w = await dbWorkout(fridayId);
    expect(w.pr_count).toBe(1);
    const records = await dbRecords(userId, "barbell-bench-press");
    const friday = records.filter((r) => r.workout_id === fridayId);
    expect(friday.map((r) => r.kind).sort()).toEqual(["best_set_volume", "est_1rm", "max_weight", "session_volume"]);
    const e1 = friday.find((r) => r.kind === "est_1rm")!;
    expect(e1.value).toBeCloseTo(60, 5);
    expect(e1.weight_kg).toBe(50);
    expect(e1.reps).toBe(6);
    expect(e1.previous_value).toBeCloseTo(40 * (1 + 5 / 30), 5);
  });

  await test.step("reloading the summary and re-finishing do not duplicate the record", async () => {
    const before = (await dbRecords(userId)).length;
    await page.reload();
    await expect(page.locator("dl").first()).toContainText(/Records\s*01/);
    await page.goto(`/workout/${fridayId}`);
    await expect(page).toHaveURL(/\/summary$/);
    // Same-origin fetch from the page, the way the app itself calls it.
    const status = await page.evaluate(async (id) => (await fetch(`/api/workouts/${id}/finish`, { method: "POST", credentials: "same-origin" })).status, fridayId);
    expect(status).toBe(200);
    expect((await dbRecords(userId)).length).toBe(before);
    expect((await dbWorkout(fridayId)).pr_count).toBe(1);
  });

  await test.step("records page, exercise page and progress charts show it", async () => {
    await page.goto("/progress/records");
    await expect(page.locator("dl").first()).toContainText(/Records\s*1/);
    const bests = page.getByRole("region", { name: "Current bests" });
    await expect(bests).toContainText(BENCH);
    await expect(bests).toContainText("60 kg");
    const recent = page.getByRole("region", { name: "Recent" });
    await expect(recent).toContainText(BENCH);
    await expect(recent).toContainText("01.09");

    await page.goto("/exercises/barbell-bench-press");
    // The hero and its two pills share one <dl>: estimated 1-rep max, then the bests.
    const stats = page.locator("dl").first();
    await expect(stats).toContainText(/Estimated 1-rep max\s*60\s*kg/i);
    await expect(stats).toContainText(/Best 1-rep max\s*60\s*kg/i);
    await expect(stats).toContainText(/Heaviest set\s*50 kg × 6 reps/i);
    // On a phone the chart and the records sit behind the HISTORY / RECORDS switch.
    const sections = page.getByRole("group", { name: "Exercise sections" });
    if (await sections.isVisible()) await sections.getByRole("button", { name: "History" }).click();
    await expect(page.getByRole("img", { name: /estimated 1-rep max/i }).first()).toBeVisible();
    if (await sections.isVisible()) await sections.getByRole("button", { name: "Records" }).click();
    await expect(page.getByRole("heading", { name: /^Records$/ }).first()).toBeVisible();

    await page.goto("/progress?exercise=barbell-bench-press");
    await expect(page.getByText(/Estimated 1-rep max\s*60\s*kg/i)).toBeVisible();
    await expect(page.locator("main").getByText("Best 1-rep max")).toBeVisible();
    await expect(page.getByRole("img", { name: /Barbell Bench Press, estimated 1-rep max/ })).toBeVisible();
    await expect(page.getByText(/Last top set\s*50 kg × 6 reps/)).toBeVisible();
    await expect(exerciseCard(page, BENCH)).toHaveCount(0);
  });
});

/**
 * The dashboard's "PRs / 30 days" and "Volume / 7 days" tiles (and Records' "Last 90 days") are
 * windowed on the real wall clock (Date.now() in src/server/services/today.ts and analytics.ts),
 * not on the app clock every other "today" uses. With the simulated calendar they stay at 0
 * after a PR. The fix is in src/server (not this suite's area), so the check is parked here.
 */
test("dashboard PR and volume tiles follow the app clock", async ({ page, clock }) => {
  const email = uniqueEmail("day6b");
  await signUp(page, { email, name: "Ava Chen" });
  await onboard(page, { units: "metric" });
  await enroll(page, "first-barbell");
  await startTodaysWorkout(page, SQUAT);
  await runSession(page, clock, [{ name: BENCH, sets: 3, weight: "40", reps: "5", rir: "2" }]);
  await clock.set("2026-01-09T09:00:00Z");
  await startTodaysWorkout(page, SQUAT);
  await runSession(page, clock, [{ name: BENCH, sets: 1, weight: "50", reps: "6", rir: "1" }]);
  await page.goto("/");
  await expect(page.getByRole("link", { name: /PRs \/ 30 days 1/ })).toBeVisible();
  // Monday's 3 × 40 × 5 (600 kg) is still inside the 7-day window on Friday, plus Friday's 50 × 6.
  await expect(page.getByText(/Volume \/ 7 days\s*900\s*kg/)).toBeVisible();
  await page.goto("/progress/records");
  await expect(page.locator("dl").first()).toContainText(/Last 90 d\s*1/);
});
