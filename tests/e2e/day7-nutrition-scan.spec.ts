/**
 * Day 7 on the new design: a rest-day lifter logs bodyweight and food. The barcode flow with a
 * typed code (Playwright has no camera, which is also the "no camera" fallback), two servings
 * ("2 × 1 pot" in the meal list, "1 pot (170 g)" in the sheet), totals that add up, editing servings, deleting (with undo), copying a
 * meal from yesterday, the offline notice and a code that is not a barcode.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { enroll, onboard, runSession, seedScannedProduct, startTodaysWorkout, YOGURT } from "./flows";

test.setTimeout(300_000);

const r1 = (n: number) => Math.round(n * 10) / 10;
/** Grams as the app prints them: whole from 10 g up, one decimal below. */
const g = (n: number) => (Math.abs(n) >= 10 ? String(Math.round(n)) : String(r1(n)));

test("bodyweight, a scanned yogurt (typed code), servings, delete and undo, copy from yesterday, offline and invalid codes", async ({ page, context, clock, health }, testInfo) => {
  const email = uniqueEmail("day7b");
  await signUp(page, { email, name: "Lena Baptiste" });
  await onboard(page, { goal: /build muscle/i, level: /advanced/i, days: 4, location: /commercial gym/i, units: "metric", bodyweight: "64" });
  await enroll(page, "blood-and-guts");
  const userId = await userIdByEmail(email);
  await seedScannedProduct(userId);
  // Monday and Tuesday trained, so Wednesday is a real rest day (a missed day would be offered as a make-up).
  await startTodaysWorkout(page, "Incline Barbell Bench Press");
  await runSession(page, clock, [{ name: "Incline Barbell Bench Press", sets: 1, weight: "40", reps: "8", rir: "1" }]);
  await clock.set("2026-01-06T18:00:00Z");
  await startTodaysWorkout(page, "Lat Pulldown");
  await runSession(page, clock, [{ name: "Lat Pulldown", sets: 1, weight: "45", reps: "12", rir: "1" }]);
  const kcal2 = Math.round((YOGURT.per100.calories * YOGURT.grams * 2) / 100); // 201
  const prot2 = r1((YOGURT.per100.protein * YOGURT.grams * 2) / 100); // 36
  const carb2 = r1((YOGURT.per100.carbs * YOGURT.grams * 2) / 100); // 11.9
  const fat2 = r1((YOGURT.per100.fat * YOGURT.grams * 2) / 100); // 0.7

  await test.step("Wed 7 Jan: rest day; a weigh-in", async () => {
    await clock.set("2026-01-07T08:00:00Z");
    await page.goto("/");
    await expect(page.getByText("Rest day", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/recover today/i);
    await page.goto("/body");
    await page.getByRole("textbox", { name: /^Weight in kg/i }).fill("63.4");
    await page.getByRole("button", { name: "Save weigh-in" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(page.getByRole("table").first().getByRole("row").filter({ hasText: "Jan 7" })).toContainText(/63\.4\s*kg/i);
    expect(await rows("select date, weight_kg from body_metrics where user_id = ? and deleted_at is null order by date", [userId])).toEqual([
      { date: "2026-01-05", weight_kg: 64 },
      { date: "2026-01-07", weight_kg: 63.4 },
    ]);
  });

  await test.step("the add sheet leads to the scan screen; without a camera the typed field is the way in", async () => {
    await page.goto("/nutrition");
    await expect(page.getByText("Wednesday, January 7")).toBeVisible();
    await page.getByRole("button", { name: "Add food to Breakfast" }).click();
    const sheet = page.getByRole("dialog", { name: "Add to Breakfast" });
    await sheet.getByRole("link", { name: /Scan a barcode/ }).click();
    await expect(page).toHaveURL(/\/nutrition\/scan\?date=2026-01-07&meal=Breakfast/);
    await expect(page.getByRole("heading", { level: 1, name: /Scan a\s*barcode/i })).toBeVisible();
    await expect(page.getByRole("region", { name: /Scan a\s*barcode/i })).toContainText("Add to Breakfast");
    const camera = page.getByRole("region", { name: "Camera" });
    await expect(camera.getByRole("img", { name: /Camera is off\. Type the barcode number below\./ })).toBeVisible();
    await expect(camera).toContainText("Type the digits printed under the barcode.");
    await expect(camera.getByRole("textbox", { name: "Barcode number" })).toBeVisible();
    await expect(camera.getByRole("button", { name: "Look up" })).toBeVisible();
  });

  await test.step("two pots: the card, the entry row, the meal and the day totals all agree", async () => {
    await page.getByRole("textbox", { name: "Barcode number" }).fill(YOGURT.code);
    await page.getByRole("button", { name: "Look up" }).click();
    const card = page.getByRole("form", { name: YOGURT.name });
    await expect(card).toBeVisible();
    await expect(card).toContainText(/100\s*kcal/);
    await expect(card).toContainText(`for ${YOGURT.serving}`);
    await card.getByRole("button", { name: "More servings" }).click();
    await card.getByRole("button", { name: "More servings" }).click();
    await expect(card.getByRole("spinbutton", { name: "Number of servings" })).toHaveValue("2");
    await expect(card).toContainText(`for 2 × ${YOGURT.serving}`);
    await expect(card).toContainText(new RegExp(`${kcal2}\\s*kcal`));
    await expect(card.getByRole("img", { name: `Protein ${prot2} g, carbs ${carb2} g, fat ${fat2} g` })).toBeVisible();
    await card.getByRole("button", { name: "Add" }).click();
    await expect(page).toHaveURL(/\/nutrition\?date=2026-01-07/);
    const breakfast = page.getByRole("region", { name: "Breakfast" });
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText(`${kcal2} kcal`);
    const entry = breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}, 2 servings, ${kcal2} kilocalories, ${g(prot2)} grams protein, ${g(carb2)} grams carbs, ${g(fat2)} grams fat`) });
    await expect(entry).toBeVisible();
    // The meal list drops the weight to fit ("2 × 1 pot"); the edit sheet still gives the full serving.
    await expect(entry).toContainText(`2 × ${YOGURT.serving.replace(/\s*\(.*\)$/, "")}`);
    const summary = page.getByRole("region", { name: "Today so far" });
    await expect(summary).toContainText(new RegExp(`Calories\\s*${kcal2}\\s*kcal`));
    await expect(summary).toContainText(new RegExp(`Protein\\s*${g(prot2)}\\s*g`));
    await expect(summary).toContainText(new RegExp(`Carbs\\s*${g(carb2)}\\s*g`));
    await expect(summary).toContainText(new RegExp(`Fat\\s*${g(fat2)}\\s*g`));
    expect(await rows("select date, name, servings, serving_label, calories, protein_g, carbs_g, fat_g, source from nutrition_entries where user_id = ? and deleted_at is null", [userId])).toEqual([
      { date: "2026-01-07", name: YOGURT.name, servings: 2, serving_label: YOGURT.serving, calories: kcal2, protein_g: prot2, carbs_g: carb2, fat_g: fat2, source: "barcode" },
    ]);
  });

  await test.step("edit the servings to 1.5, then delete and undo, then delete", async () => {
    const breakfast = page.getByRole("region", { name: "Breakfast" });
    await breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}`) }).click();
    const edit = page.getByRole("dialog", { name: YOGURT.name });
    await expect(edit).toContainText(`One serving is ${YOGURT.serving}.`);
    await edit.getByRole("spinbutton", { name: /Servings/ }).fill("1.5");
    // The preview runs the save's own calculation: 59 kcal/100 g x 170 g x 1.5 = 150.45 -> 150, not the
    // stored 2-pot total rescaled (201 x 0.75 = 150.75 -> 151) (E-18).
    const kcal15 = Math.round((YOGURT.per100.calories * YOGURT.grams * 1.5) / 100); // 150
    await expect(edit).toContainText(new RegExp(`Calories\\s*${kcal15}`));
    await edit.getByRole("button", { name: "Save servings" }).click();
    await expect(edit).toBeHidden();
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText(`${kcal15} kcal`);
    await expect(breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}, 1\\.5 servings`) })).toContainText(`1.5 × ${YOGURT.serving.replace(/\s*\(.*\)$/, "")}`);
    // The row is recomputed from the product's per-100 g values (S-32): exactly what the preview showed.
    const [edited] = await rows<{ servings: number; calories: number }>("select servings, calories from nutrition_entries where user_id = ? and deleted_at is null", [userId]);
    expect(edited.servings).toBe(1.5);
    expect(edited.calories).toBe(kcal15);

    await breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}`) }).click();
    await page.getByRole("dialog", { name: YOGURT.name }).getByRole("button", { name: "Remove" }).click();
    await expect(breakfast.getByText("Nothing logged yet.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Today so far" })).toContainText(/Calories\s*0\s*kcal/);
    // Undo from the toast restores the very same row.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}, 1\\.5 servings`) })).toBeVisible();
    expect((await rows<{ n: number }>("select count(*) as n from nutrition_entries where user_id = ? and deleted_at is null", [userId]))[0].n).toBe(1);
    expect((await rows<{ n: number }>("select count(*) as n from nutrition_entries where user_id = ?", [userId]))[0].n).toBe(1);
  });

  await test.step("Thu 8 Jan: copy yesterday's breakfast", async () => {
    await clock.set("2026-01-08T07:30:00Z");
    await page.goto("/nutrition");
    await expect(page.getByText("Thursday, January 8")).toBeVisible();
    const breakfast = page.getByRole("region", { name: "Breakfast" });
    const kcal15 = Math.round((YOGURT.per100.calories * YOGURT.grams * 1.5) / 100); // 150 (E-18)
    await expect(breakfast.getByRole("button", { name: /Copy from yesterday/ })).toContainText(`1 item, ${kcal15} kcal`);
    await breakfast.getByRole("button", { name: /Copy from yesterday/ }).click();
    await expect(breakfast.getByRole("button", { name: new RegExp(`^${YOGURT.name}, 1\\.5 servings`) })).toBeVisible();
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText(`${kcal15} kcal`);
    const entries = await rows<{ date: string; servings: number; calories: number }>("select date, servings, calories from nutrition_entries where user_id = ? and deleted_at is null order by date", [userId]);
    expect(entries.map((e) => [e.date, e.servings, Math.round(e.calories)])).toEqual([
      ["2026-01-07", 1.5, kcal15],
      ["2026-01-08", 1.5, kcal15],
    ]);
    // Yesterday is untouched when navigating back.
    await page.getByRole("link", { name: /Previous day, Wednesday, January 7/ }).click();
    await expect(page.getByRole("region", { name: "Breakfast" }).getByRole("heading", { level: 3 })).toContainText(`${kcal15} kcal`);
    await expect(page.getByRole("region", { name: "Last 7 days" })).toContainText("2 of 7 days logged");
  });

  await test.step("offline and invalid codes explain themselves", async () => {
    await page.goto("/nutrition/scan?date=2026-01-08&meal=Lunch");
    health.pause();
    await context.setOffline(true);
    await page.getByRole("textbox", { name: "Barcode number" }).fill(YOGURT.code);
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByText("You're offline.")).toBeVisible();
    await expect(page.getByText(`Barcode ${YOGURT.code} is noted.`)).toBeVisible();
    await context.setOffline(false);
    health.resume();
    // Back online, the noted code is looked up on its own.
    await expect(page.getByRole("form", { name: YOGURT.name })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "scan again" }).click();
    await page.getByRole("textbox", { name: "Barcode number" }).fill("1234");
    await page.getByRole("button", { name: "Look up" }).click();
    const alert = page.getByRole("alert").filter({ hasText: /not a product barcode/i });
    await expect(alert).toContainText("Enter the 8, 12 or 13 digits printed under the barcode.");
    await alert.getByRole("button", { name: "Type it in" }).click();
    await expect(page.getByRole("dialog", { name: "Add to Lunch" }).getByRole("tab", { name: "Quick add" })).toHaveAttribute("aria-selected", "true");
  });

  await expectHealthy(health, testInfo, "day7-nutrition-scan");
});
