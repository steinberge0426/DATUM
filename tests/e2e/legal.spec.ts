/*
 * Legal pages and credits (docs/LEGAL_REVIEW.md): Privacy, Terms and Data & credits open signed out,
 * sign-up states the age and the agreement, programs credit their origin instead of a made-up coach,
 * and nutrition carries the health note.
 */
import { expect, test } from "@playwright/test";
import { demoCredentials, signIn } from "./helpers";

test("signed out: the three legal pages open, and sign-up links to them with the age line", async ({ page }) => {
  for (const [path, title] of [
    ["/privacy", "Privacy"],
    ["/terms", "Terms"],
    ["/credits", "Data & credits"],
  ] as const) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  await page.goto("/terms#health");
  await expect(page.getByRole("heading", { name: "Health note" })).toBeVisible();
  await page.goto("/credits");
  await expect(page.getByRole("link", { name: "Open Database License" })).toHaveAttribute("href", /opendatacommons\.org\/licenses\/odbl/);
  await expect(page.getByRole("link", { name: "USDA FoodData Central" })).toBeVisible();

  await page.goto("/signup");
  await expect(page.getByText("By creating an account you confirm you are 16 or older")).toBeVisible();
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await page.goto("/login");
  await expect(page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Terms" })).toBeVisible();
});

test("programs credit their origin, with no coach card; nutrition and Settings link the policies", async ({ page }) => {
  const { email, password } = demoCredentials();
  await signIn(page, email, password);

  await page.goto("/programs/blood-and-guts");
  await expect(page.getByRole("heading", { level: 1, name: "One Hard Set" })).toBeVisible();
  const about = page.getByRole("region", { name: "About this program" });
  await expect(about).toContainText("Based on Dorian Yates's one-set training.");
  await expect(about).toContainText("not affiliated with or endorsed by");
  await expect(page.getByRole("heading", { name: "Coach" })).toHaveCount(0);
  await expect(page.getByText("Mara Okafor")).toHaveCount(0);

  await page.goto("/nutrition");
  await expect(page.getByText("Targets and food values are estimates, not medical or dietary advice.")).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByRole("link", { name: "Data & credits" })).toBeVisible();
});
