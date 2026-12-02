/**
 * Day 7: a rest day (Tuesday 6 Jan after Monday's session). The home screen must not offer a
 * wrong session, the week must read correctly and yesterday's workout must be reachable. A
 * rest day is also when bodyweight and food get logged, edited and deleted.
 */
import { test, expect } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { enroll, onboard, runSession, startTodaysWorkout } from "./flows";

test.setTimeout(300_000);

test("rest day home, bodyweight log / edit / delete, meal log / edit / delete", async ({ page, clock }) => {
  const email = uniqueEmail("day7");
  await signUp(page, { email, name: "Eli Brooks" });
  await onboard(page, { units: "metric", bodyweight: "82.5" });
  await enroll(page, "first-barbell");
  const userId = await userIdByEmail(email);

  let mondayId = "";
  await test.step("Mon 5 Jan: train", async () => {
    await startTodaysWorkout(page, "Back Squat");
    mondayId = await runSession(page, clock, [{ name: "Back Squat", sets: 3, weight: "60", reps: "5", rir: "2" }]);
  });

  await test.step("Tue 6 Jan: the rest-day home, with the week and yesterday's workout", async () => {
    await clock.set("2026-01-06T09:00:00Z");
    await page.goto("/");
    await expect(page.getByText("Tuesday", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("Rest day", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/recover today/i);
    await expect(page.getByText(/Next up is/)).toContainText(/Day B — Squat & Press\s*tomorrow/);
    await expect(page.getByText("Next workout tomorrow")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /Day B\s*Squat & Press/ })).toBeVisible();
    await expect(page.getByText(/Week 1 of 12, day 2\./)).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: "Start workout" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Train Day B today instead" })).toBeVisible();
    const week = page.getByRole("list", { name: "This week" });
    await expect(week.getByRole("listitem", { name: /Monday: Day A — Squat & Bench, Done/ })).toBeVisible();
    await expect(week.getByRole("listitem", { name: /Tuesday: Rest day, Rest/ })).toBeVisible();
    await expect(week.getByRole("listitem", { name: /Wednesday: Day B — Squat & Press, Next/ })).toBeVisible();
    await expect(page.getByText("1 of 3 workouts done")).toBeVisible();
    await expect(page.getByText(/1 of 36 workouts done\. You are in week 1 of 12\./)).toBeVisible();
    // Recent activity is a wide-screen column; phones reach yesterday's workout through History.
    await page.goto(`/history/${mondayId}`);
    await expect(page).toHaveURL(new RegExp(`/history/${mondayId}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Day A — Squat & Bench");
    await page.goto("/history");
    await expect(page.getByRole("link", { name: /Day A — Squat & Bench/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Day A — Squat & Bench, Monday, January 5/ })).toBeVisible();
  });

  await test.step("bodyweight: log, edit (same day), delete", async () => {
    await page.goto("/body");
    const form = page.getByRole("region", { name: "Log today" });
    await expect(form.getByRole("textbox", { name: "Date" })).toHaveValue("2026-01-06");
    await page.getByRole("textbox", { name: /^Weight in kg/i }).fill("82");
    await page.getByRole("button", { name: "Save weigh-in" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    const table = page.getByRole("table").first();
    await expect(table.getByRole("row").filter({ hasText: "Jan 6" })).toContainText(/82\s*kg/i);
    await expect(page.getByText(/−0\.5 kg in 30 days/)).toBeVisible();
    let entries = await rows<{ date: string; weight_kg: number }>("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null order by date", [userId]);
    expect(entries).toEqual([
      { date: "2026-01-05", weight_kg: 82.5 },
      { date: "2026-01-06", weight_kg: 82 },
    ]);

    await expect(page.getByText("Already logged today. Saving again updates it.")).toBeVisible();
    await page.getByRole("textbox", { name: /^Weight in kg/i }).fill("81.6");
    await page.getByRole("button", { name: "Save weigh-in" }).click();
    await expect(table.getByRole("row").filter({ hasText: "Jan 6" })).toContainText(/81\.6\s*kg/i);
    entries = await rows("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null order by date", [userId]);
    expect(entries).toEqual([
      { date: "2026-01-05", weight_kg: 82.5 },
      { date: "2026-01-06", weight_kg: 81.6 },
    ]);

    await table.getByRole("button", { name: "Delete entry for Jan 6" }).click();
    await page.getByRole("dialog", { name: "Delete this entry?" }).getByRole("button", { name: "Delete entry" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Entry deleted" })).toBeVisible();
    await expect(table.getByRole("row").filter({ hasText: "Jan 6" })).toHaveCount(0);
    entries = await rows("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null order by date", [userId]);
    expect(entries).toEqual([{ date: "2026-01-05", weight_kg: 82.5 }]);
    const deleted = await rows<{ n: number }>("select count(*) as n from body_metrics where user_id = ? and deleted_at is not null", [userId]);
    expect(deleted[0].n).toBe(1);
  });

  await test.step("nutrition: quick-add a food, change servings, delete", async () => {
    await page.goto("/nutrition");
    await expect(page.getByText("Tuesday, January 6")).toBeVisible();
    await page.getByRole("button", { name: "Add food to Breakfast" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Add to Breakfast" });
    await sheet.getByRole("tab", { name: "Quick add" }).click();
    await sheet.getByRole("textbox", { name: "Name" }).fill("Oats with milk");
    await sheet.getByRole("spinbutton", { name: /Calories/ }).fill("380");
    await sheet.getByRole("spinbutton", { name: /Protein/ }).fill("13");
    await sheet.getByRole("spinbutton", { name: /Carbs/ }).fill("66");
    await sheet.getByRole("spinbutton", { name: /Fat/ }).fill("7");
    await sheet.getByRole("button", { name: "Add to Breakfast" }).click();
    await expect(sheet).toBeHidden();
    const breakfast = page.getByRole("region", { name: "Breakfast" });
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText("380 kcal");
    await expect(breakfast.getByLabel(/^Meal total: 380 kilocalories, 13 grams protein, 66 grams carbs, 7 grams fat/)).toBeVisible();
    const entry = breakfast.getByRole("button", { name: /^Oats with milk, 1 serving/ });
    await expect(entry).toBeVisible();
    const summary = page.getByRole("region", { name: "Today so far" });
    await expect(summary).toContainText(/Calories\s*380\s*kcal/);
    await expect(summary).toContainText(/Protein\s*13\s*g/);
    let dbEntries = await rows<{ name: string; servings: number; calories: number; protein_g: number; deleted_at: number | null }>(
      "select name, servings, calories, protein_g, deleted_at from nutrition_entries where user_id = ? order by created_at",
      [userId],
    );
    expect(dbEntries).toEqual([{ name: "Oats with milk", servings: 1, calories: 380, protein_g: 13, deleted_at: null }]);

    await entry.click();
    const edit = page.getByRole("dialog", { name: "Oats with milk" });
    await edit.getByRole("spinbutton", { name: /Servings/ }).fill("1.5");
    await expect(edit).toContainText("570");
    await edit.getByRole("button", { name: "Save servings" }).click();
    await expect(edit).toBeHidden();
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText("570 kcal");
    await expect(breakfast.getByRole("button", { name: /^Oats with milk, 1\.5 servings/ })).toBeVisible();
    await expect(summary).toContainText(/Calories\s*570\s*kcal/);
    dbEntries = await rows("select name, servings, calories, protein_g, deleted_at from nutrition_entries where user_id = ? order by created_at", [userId]);
    expect(dbEntries).toEqual([{ name: "Oats with milk", servings: 1.5, calories: 570, protein_g: 19.5, deleted_at: null }]);

    await test.step("navigate away and back: totals unchanged", async () => {
      await page.goto("/");
      await page.goto("/nutrition");
      await expect(page.getByRole("region", { name: "Breakfast" }).getByRole("heading", { level: 3 })).toContainText("570 kcal");
    });

    await page.getByRole("region", { name: "Breakfast" }).getByRole("button", { name: /^Oats with milk/ }).click();
    await page.getByRole("dialog", { name: "Oats with milk" }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("dialog", { name: "Oats with milk" })).toBeHidden();
    await expect(page.getByRole("region", { name: "Breakfast" }).getByText("Nothing logged yet.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Today so far" })).toContainText(/Calories\s*0\s*kcal/);
    dbEntries = await rows("select name, servings, calories, protein_g, deleted_at from nutrition_entries where user_id = ? order by created_at", [userId]);
    expect(dbEntries.length).toBe(1);
    expect(dbEntries[0].deleted_at).not.toBeNull();
  });
});
