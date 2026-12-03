/**
 * Barcode scan: a packaged food is looked up by its code (typed here — Playwright has no camera),
 * logged in the maker's serving, and shows up in the meal with its serving label and calories.
 * The product is a cached row for this account, so no product database is called.
 */
import { test, expect } from "./fixtures";
import { dbClient, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { onboard } from "./flows";

const CODE = "5000112637922";

test("scan a barcode: typed code, found product, two pots added to Breakfast", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile"), "phone flow (Chromium or WebKit)");
  const email = uniqueEmail("scan");
  await signUp(page, { email, name: "Mia Ortiz" });
  await onboard(page, { units: "metric" });
  const userId = await userIdByEmail(email);

  // A product this account scanned before: per 100 g, with the maker's serving.
  await dbClient().execute({
    sql: `insert into foods (id, owner_user_id, name, brand, serving_label, calories, protein_g, carbs_g, fat_g, barcode, source, external_ref, product_serving_label, product_serving_grams, created_at)
          values (?, ?, 'Greek yogurt, 0% fat', null, '100 g', 59, 10.6, 3.5, 0.2, ?, 'barcode', ?, '1 pot (170 g)', 170, ?)`,
    args: [crypto.randomUUID(), userId, CODE, CODE, Date.now()],
  });

  await test.step("the add sheet leads to the scan screen", async () => {
    await page.goto("/nutrition");
    await page.getByRole("button", { name: "Add food to Breakfast" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Add to Breakfast" });
    await sheet.getByRole("link", { name: /Scan a barcode/ }).click();
    await expect(page).toHaveURL(/\/nutrition\/scan\?/);
    await expect(page.getByRole("heading", { level: 1, name: /Scan a\s*barcode/i })).toBeVisible();
    await expect(page.getByRole("region", { name: /Scan a\s*barcode/i }).getByText("Add to Breakfast")).toBeVisible();
  });

  await test.step("type the code: the product card shows one pot", async () => {
    await page.getByRole("textbox", { name: "Barcode number" }).fill(CODE);
    await page.getByRole("button", { name: "Look up" }).click();
    const card = page.getByRole("form", { name: "Greek yogurt, 0% fat" });
    await expect(card).toBeVisible();
    await expect(card.getByText(/^100/)).toBeVisible();
    await expect(card.getByText("for 1 pot (170 g)")).toBeVisible();
    await expect(card.getByRole("button", { name: /Serving size: 1 pot \(170 g\)/ })).toBeVisible();
    await expect(card.getByRole("img", { name: "Protein 18 g, carbs 6 g, fat 0.3 g" })).toBeVisible();
  });

  await test.step("two servings, add: the meal shows the entry and its calories", async () => {
    const card = page.getByRole("form", { name: "Greek yogurt, 0% fat" });
    await card.getByRole("button", { name: "More servings" }).click();
    await expect(card.getByRole("spinbutton", { name: "Number of servings" })).toHaveValue("1.5");
    await card.getByRole("button", { name: "More servings" }).click();
    await expect(card.getByText("for 2 × 1 pot (170 g)")).toBeVisible();
    await card.getByRole("button", { name: "Add" }).click();
    await expect(page).toHaveURL(/\/nutrition\?date=/);
    const breakfast = page.getByRole("region", { name: "Breakfast" });
    await expect(breakfast.getByRole("heading", { level: 3 })).toContainText("201 kcal");
    await expect(breakfast.getByText(/^2 × 1 pot$/)).toBeVisible(); // the meal list drops the weight to fit
    const rows = await dbClient().execute({ sql: "select name, servings, serving_label, calories, source from nutrition_entries where user_id = ?", args: [userId] });
    expect(rows.rows.map((r) => [r.name, r.servings, r.serving_label, r.calories, r.source])).toEqual([["Greek yogurt, 0% fat", 2, "1 pot (170 g)", 201, "barcode"]]);
  });

  await test.step("a code that is not a barcode explains itself and offers to type it in", async () => {
    // A wrong check digit never reaches the product database.
    await page.goto("/nutrition/scan?meal=Lunch&code=5000112637921");
    const alert = page.locator("section[role=alert]");
    await expect(alert).toContainText(/not a product barcode/i);
    await alert.getByRole("button", { name: "Type it in" }).click();
    await expect(page.getByRole("dialog", { name: "Add to Lunch" }).getByRole("tab", { name: "Quick add" })).toHaveAttribute("aria-selected", "true");
  });
});
