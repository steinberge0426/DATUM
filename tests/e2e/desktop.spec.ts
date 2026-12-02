/**
 * Desktop at 1024 / 1280 / 1440 / 1920: the sidebar replaces the bottom nav, the dashboard
 * is two columns, charts render, program pages lay out, training mode stays readable and
 * nothing overflows. Page load times (dev server, Turbopack) and console errors are collected
 * per page and attached to the report.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect, type Page } from "./fixtures";
import { signUp, uniqueEmail } from "./helpers";
import { enroll, onboard, runSession, startTodaysWorkout } from "./flows";

test.setTimeout(420_000);

const WIDTHS = [1024, 1280, 1440, 1920];
const PAGES = ["/", "/workout", "/programs", "/programs/first-barbell", "/exercises", "/exercises/back-squat", "/progress", "/progress/records", "/history", "/nutrition", "/body", "/profile", "/settings"];

type Timing = { width: number; path: string; ms: number; errors: string[] };

async function noOverflow(page: Page, what: string) {
  const r = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect.soft(r.doc, `${what}: no horizontal overflow (${r.doc} vs ${r.inner})`).toBeLessThanOrEqual(r.inner);
}

test("sidebar, two-column dashboard, charts, program pages and training mode at four widths", async ({ page, clock }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop viewports only");
  const timings: Timing[] = [];
  const pageErrors: string[] = [];
  let consoleErrors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Download the React DevTools/i.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  const email = uniqueEmail("desktop");
  await signUp(page, { email, name: "Theo Lind" });
  await onboard(page, { units: "metric", bodyweight: "80" });
  await enroll(page, "first-barbell");
  // One finished session so history, progress and charts have something to draw.
  await startTodaysWorkout(page, "Back Squat");
  await runSession(page, clock, [
    { name: "Back Squat", sets: 3, weight: "60", reps: "5", rir: "2" },
    { name: "Barbell Bench Press", sets: 3, weight: "40", reps: "5", rir: "2" },
  ]);
  // Warm every route once: the first hit of a route in dev is a Turbopack compile, not a page load.
  for (const p of PAGES) await page.goto(p);

  for (const width of WIDTHS) {
    await test.step(`${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });

      for (const path of PAGES) {
        consoleErrors = [];
        const t0 = Date.now();
        await page.goto(path, { waitUntil: "load" });
        await expect(page.locator("main")).toBeVisible();
        await page.waitForLoadState("networkidle").catch(() => {});
        const ms = Date.now() - t0;
        timings.push({ width, path, ms, errors: [...consoleErrors] });
        await noOverflow(page, `${width} ${path}`);
      }

      await test.step("sidebar navigation", async () => {
        await page.goto("/");
        const rail = page.getByRole("complementary").filter({ has: page.getByRole("navigation", { name: "Main" }) });
        await expect(rail).toBeVisible();
        const box = await rail.boundingBox();
        expect(box!.x).toBe(0);
        expect(box!.width).toBeGreaterThanOrEqual(200);
        for (const label of ["Home", "Workout", "Programs", "Exercises", "Progress", "Nutrition", "History", "Profile", "Search", "Notifications", "Body", "Settings"]) {
          await expect(rail.getByRole("link", { name: label, exact: true })).toBeVisible();
        }
        await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
        // No bottom nav on desktop.
        await expect(page.getByRole("button", { name: "More" })).toBeHidden();
        await rail.getByRole("link", { name: "History" }).click();
        await expect(page).toHaveURL(/\/history$/);
        await expect(rail.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");
      });

      await test.step("dashboard is two columns", async () => {
        await page.goto("/");
        const week = page.getByRole("list", { name: "This week" });
        const activity = page.getByRole("heading", { level: 2, name: "First Barbell" });
        await expect(week).toBeVisible();
        await expect(activity).toBeVisible();
        const [w, a] = await Promise.all([week.boundingBox(), activity.boundingBox()]);
        expect(a!.x, `${width}: recent activity sits to the right of the week strip`).toBeGreaterThan(w!.x + w!.width - 1);
        expect(Math.abs(a!.y - w!.y), `${width}: the two columns start at the same height`).toBeLessThan(200);
        // The session card shows its exercise table beside the hero.
        const hero = page.getByRole("heading", { level: 1 });
        const table = page.getByRole("region", { name: "Exercises today" }).or(page.getByRole("heading", { level: 2, name: /Day B/ }));
        await expect(table.first()).toBeVisible();
        expect((await hero.boundingBox())!.x).toBeGreaterThanOrEqual(240);
      });

      await test.step("charts render", async () => {
        await page.goto("/progress");
        const charts = page.locator("main svg[role='img']");
        await expect(charts.first()).toBeVisible();
        // Strength and volume; bodyweight and workouts-per-week left this page for Body and the consistency row.
        expect(await charts.count()).toBeGreaterThanOrEqual(2);
        for (const svg of await charts.all()) {
          const b = await svg.boundingBox();
          expect(b!.width).toBeGreaterThan(200);
          expect(b!.height).toBeGreaterThan(100);
        }
        await expect(page.getByRole("img", { name: /Back Squat, estimated 1-rep max/ })).toBeVisible();
        await expect(page.getByRole("img", { name: /Weight lifted in working sets per week/ })).toBeVisible();
        await page.goto("/exercises/back-squat");
        await expect(page.locator("main svg[role='img']").first()).toBeVisible();
        await page.goto("/body");
        await expect(page.getByRole("img", { name: /Bodyweight/ })).toBeVisible();
      });

      await test.step("program pages", async () => {
        await page.goto("/programs");
        const filters = page.getByRole("link", { name: /Up to 12 weeks/ });
        await expect(filters).toBeVisible();
        await expect(page.getByRole("link", { name: /First Barbell/ }).first()).toBeVisible();
        await page.goto("/programs/first-barbell?week=2");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("First Barbell");
        const aside = page.getByRole("complementary").filter({ hasText: /training days/i });
        const main = page.locator("#week-2");
        const [ab, mb] = await Promise.all([aside.boundingBox(), main.boundingBox()]);
        expect(ab!.x, `${width}: the enrol panel sits beside the weeks`).toBeGreaterThan(mb!.x + mb!.width - 1);
        await expect(page.locator("#week-2").getByRole("heading", { level: 3, name: "Day B — Squat & Press" }).first()).toBeVisible();
      });

      await test.step("training mode is readable", async () => {
        await page.goto("/");
        await page.getByRole("button", { name: "Start next workout early" }).click();
        await page.waitForURL(/\/workout\/[0-9a-f-]{36}$/);
        const card = page.getByRole("article", { name: "Back Squat" });
        await expect(card).toBeVisible();
        const b = await card.boundingBox();
        expect(b!.width, `${width}: the set table is not stretched across the screen`).toBeLessThanOrEqual(800);
        expect(b!.x, `${width}: training mode is centred`).toBeGreaterThan((width - 820) / 2);
        await expect(page.getByRole("heading", { level: 2, name: "Back Squat" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Decrease Set 1 weight in kg" })).toBeVisible();
        await expect(page.getByRole("textbox", { name: "Set 1 weight in kg" })).toHaveValue("65");
        await noOverflow(page, `${width} workout mode`);
        // Leave it in progress; discard so the next width starts from a clean dashboard.
        await page.locator("header").getByRole("button", { name: "Finish" }).click();
        const dialog = page.getByRole("dialog", { name: "Finish workout?" });
        await dialog.getByRole("button", { name: "Discard workout" }).click();
        await dialog.getByRole("button", { name: "Discard", exact: true }).click();
        await page.waitForURL((u) => u.pathname === "/");
      });
    });
  }

  const slow = timings.filter((t) => t.ms > 2000);
  const withErrors = timings.filter((t) => t.errors.length);
  const report = JSON.stringify({ timings, slow, withErrors, pageErrors }, null, 2);
  await testInfo.attach("page-timings.json", { body: report, contentType: "application/json" });
  // Also kept on disk (the attachment lives only in the reporter) so the QA findings can quote it.
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/desktop-page-timings.json", report);
  testInfo.annotations.push({ type: "slow-pages", description: slow.map((t) => `${t.width} ${t.path} ${t.ms}ms`).join("; ") || "none over 2 s" });
  testInfo.annotations.push({ type: "console-errors", description: withErrors.map((t) => `${t.width} ${t.path}: ${t.errors.join(" | ")}`).join("; ") || "none" });
  expect(pageErrors, "uncaught page errors").toEqual([]);
});
