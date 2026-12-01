import { expect, test } from "@playwright/test";
import { demoCredentials, signIn } from "./helpers";

test.describe("smoke", () => {
  test("sign in as the demo account and see today's session", async ({ page }) => {
    const { email, password } = demoCredentials();
    await signIn(page, email, password);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).first()).toBeVisible();
  });

  test("unauthenticated users are sent to sign in", async ({ page }) => {
    const res = await page.goto("/history");
    expect(res?.status()).toBeLessThan(400);
    await expect(page).toHaveURL(/\/login/);
  });
});
