/**
 * Production-only checks: the service worker registers and controls the page, the offline
 * fallback is served without a network, and the production security headers are present.
 * Run against `next start` with PROD_CHECK=1 E2E_BASE_URL=http://localhost:3001.
 */
import { expect, test } from "@playwright/test";
import { demoCredentials, signIn } from "./helpers";

test.describe("production build", () => {
  test.skip(!process.env.PROD_CHECK, "set PROD_CHECK=1 against a `next start` server");

  test("service worker registers, controls the page and serves the offline fallback", async ({ page, context }) => {
    const { email, password } = demoCredentials();
    await signIn(page, email, password);
    await page.goto("/history");
    // Registration happens after hydration; wait until a worker controls the page.
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      return !!reg?.active;
    }, null, { timeout: 30_000 });
    await page.reload();
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    expect(controlled).toBe(true);

    await context.setOffline(true);
    // A page never visited is not cached: the worker must answer with the offline page.
    await page.goto("/progress/records").catch(() => undefined);
    await expect(page.getByRole("heading", { name: /no\s*connection/i })).toBeVisible({ timeout: 15_000 });
    await context.setOffline(false);
  });

  test("production security headers", async ({ request }) => {
    const res = await request.get("/login");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
  });
});
