/**
 * V-23: with a workout open, every app page carries a "Workout in progress" bar with Resume, so the
 * lifter never has to go back to Home. Home and the Workout tab show their own Resume card instead
 * (the bar stays off there, nothing said twice). The Workout tab no longer jumps into the session:
 * it shows the plan, without Start buttons, under a Resume card. Finishing removes the bar.
 */
import { test, expect } from "./fixtures";
import { signUp, uniqueEmail } from "./helpers";
import { enroll, onboard, runSession, startTodaysWorkout } from "./flows";

test.setTimeout(240_000);

test("resume bar on every page while a workout is open; Workout tab shows the plan with Resume", async ({ page, clock }) => {
  await signUp(page, { email: uniqueEmail("resume"), name: "Rae Mori" });
  await onboard(page, { units: "metric", bodyweight: "70" });
  await enroll(page, "first-barbell");
  const bar = page.getByRole("region", { name: "Workout in progress" });

  await test.step("no workout open: no bar", async () => {
    await page.goto("/progress");
    await expect(page.locator("main")).toBeVisible();
    await expect(bar).toHaveCount(0);
  });

  const id = await startTodaysWorkout(page, "Back Squat");

  await test.step("leave the workout: the bar follows to other pages and Resume goes back", async () => {
    for (const path of ["/progress", "/programs", "/nutrition", "/history"]) {
      await page.goto(path);
      await expect(bar, path).toBeVisible();
      await expect(bar, path).toContainText(/in progress/);
    }
    await bar.getByRole("link", { name: "Resume" }).click();
    await expect(page).toHaveURL(new RegExp(`/workout/${id}$`));
  });

  await test.step("Home and the Workout tab have their own Resume card, so no bar there", async () => {
    await page.goto("/");
    await expect(page.locator("main").getByRole("link", { name: "Resume workout" })).toBeVisible();
    await expect(bar).toHaveCount(0);
    await page.goto("/workout");
    await expect(page).toHaveURL(/\/workout$/); // no longer jumps into the session
    await expect(bar).toHaveCount(0);
    const resume = page.locator("main").getByRole("link", { name: "Resume workout" });
    await expect(resume).toHaveCount(1);
    // The plan is still there to read, but starting would only reopen this workout: no Start buttons.
    await expect(page.locator("main").getByText("Planned", { exact: false }).first()).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: /^Start (planned|open) session$/ })).toHaveCount(0);
    await expect(page.locator("main").getByText("Finish or discard the workout in progress to start this one.").first()).toBeVisible();
    await resume.click();
    await expect(page).toHaveURL(new RegExp(`/workout/${id}$`));
  });

  await test.step("finish: the bar is gone and the Workout tab offers Start again", async () => {
    await runSession(page, clock, [{ name: "Back Squat", sets: 1, weight: "60", reps: "5", rir: "2" }]);
    await page.goto("/progress");
    await expect(page.locator("main")).toBeVisible();
    await expect(bar).toHaveCount(0);
    await page.goto("/workout");
    await expect(page.locator("main").getByRole("link", { name: "Resume workout" })).toHaveCount(0);
  });
});
