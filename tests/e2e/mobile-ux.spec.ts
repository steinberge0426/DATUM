/**
 * Mobile UX in training mode and across the main pages at 375, 390 and 430 pt widths and in
 * landscape (812×375): tap targets of at least 44 px, usable number inputs, the log button
 * still reachable when the keyboard eats half the screen, sheets that fit, a working bottom
 * nav, and no horizontal overflow anywhere.
 */
import { test, expect, type Page } from "./fixtures";
import { signUp, uniqueEmail } from "./helpers";
import { completeButton, completedButton, completeSet, enroll, exerciseCard, fillSet, onboard, repsInput, restTimer, startTodaysWorkout, weightInput } from "./flows";

test.setTimeout(300_000);

const VIEWPORTS = [
  { name: "375×667 (iPhone SE)", width: 375, height: 667 },
  { name: "390×844 (iPhone 14)", width: 390, height: 844 },
  { name: "430×932 (iPhone 15 Pro Max)", width: 430, height: 932 },
  { name: "812×375 landscape", width: 812, height: 375 },
];

const PAGES = ["/", "/workout", "/programs", "/programs/first-barbell", "/exercises", "/exercises/back-squat", "/progress", "/progress/records", "/history", "/nutrition", "/body", "/profile", "/settings", "/search", "/notifications"];

const SQUAT = "Back Squat";
const MIN_TAP = 44;

async function expectTapTarget(locator: ReturnType<Page["locator"]>, what: string) {
  const box = await locator.boundingBox();
  expect(box, `${what} is rendered`).not.toBeNull();
  expect.soft(box!.height, `${what} height`).toBeGreaterThanOrEqual(MIN_TAP - 0.5);
  expect.soft(box!.width, `${what} width`).toBeGreaterThanOrEqual(MIN_TAP - 0.5);
}

async function expectNoHorizontalOverflow(page: Page, what: string) {
  const r = await page.evaluate(() => ({
    docWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    inner: window.innerWidth,
  }));
  expect.soft(r.docWidth, `${what}: document.scrollWidth <= innerWidth (${r.docWidth} vs ${r.inner})`).toBeLessThanOrEqual(r.inner);
  expect.soft(r.bodyWidth, `${what}: body.scrollWidth <= innerWidth (${r.bodyWidth} vs ${r.inner})`).toBeLessThanOrEqual(r.inner);
}

async function expectSheetFits(page: Page, name: string | RegExp, what: string) {
  const dialog = page.getByRole("dialog", { name });
  await expect(dialog).toBeVisible();
  // Let the 220 ms rise animation (translateY 6px → 0) finish before measuring.
  await page.waitForTimeout(500);
  const box = await dialog.boundingBox();
  const vp = page.viewportSize()!;
  expect(box, `${what} dialog box`).not.toBeNull();
  expect.soft(box!.x, `${what} left edge`).toBeGreaterThanOrEqual(-0.5);
  expect.soft(box!.x + box!.width, `${what} right edge`).toBeLessThanOrEqual(vp.width + 0.5);
  expect.soft(box!.y, `${what} top edge`).toBeGreaterThanOrEqual(-0.5);
  expect.soft(box!.y + box!.height, `${what} bottom edge`).toBeLessThanOrEqual(vp.height + 0.5);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
}

test("training mode and the main pages work on phones in portrait and landscape", async ({ page, clock }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile"), "phone viewports only (Chromium or WebKit)");
  const email = uniqueEmail("mobile");
  await signUp(page, { email, name: "Priya Nair" });
  await onboard(page, { units: "metric", bodyweight: "64" });
  await enroll(page, "first-barbell");
  const workoutId = await startTodaysWorkout(page, SQUAT);
  const workoutUrl = `/workout/${workoutId}`;

  // One set logged with the timer left running: the dock then shows everything it can show.
  await fillSet(page, SQUAT, 1, { weight: "60", reps: "5" });
  await completeSet(page, SQUAT, 1, { skipRest: false });
  await expect(restTimer(page)).toBeVisible();

  for (const vp of VIEWPORTS) {
    await test.step(`${vp.name}: training mode`, async () => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(workoutUrl);
      await expect(page.getByRole("heading", { level: 2, name: SQUAT })).toBeVisible();
      await expect(restTimer(page)).toBeVisible();
      await expectNoHorizontalOverflow(page, `${vp.name} workout`);

      // Tap targets: log buttons, dock controls, timer controls, card actions.
      await expectTapTarget(completedButton(page, SQUAT, 1), `${vp.name} logged set button`);
      await expectTapTarget(completeButton(page, SQUAT, 2), `${vp.name} complete set 2`);
      await expectTapTarget(page.getByRole("button", { name: /^Prev$/ }), `${vp.name} Prev`);
      await expectTapTarget(page.getByRole("button", { name: /^Next$/ }), `${vp.name} Next`);
      await expectTapTarget(page.getByRole("button", { name: /^\d+ of \d+$/ }), `${vp.name} pager`);
      await expectTapTarget(restTimer(page).getByRole("button", { name: "Skip rest" }), `${vp.name} Skip rest`);
      await expectTapTarget(restTimer(page).getByRole("button", { name: "Add 30 seconds" }), `${vp.name} +30`);
      await expectTapTarget(restTimer(page).getByRole("button", { name: "Subtract 30 seconds" }), `${vp.name} −30`);
      await expectTapTarget(restTimer(page).getByRole("button", { name: "Pause timer" }), `${vp.name} Pause`);
      await expectTapTarget(page.locator("header").getByRole("button", { name: "Finish" }), `${vp.name} Finish`);
      await expectTapTarget(page.getByRole("link", { name: /Leave workout mode/ }), `${vp.name} Leave`);
      await expectTapTarget(exerciseCard(page, SQUAT).getByRole("button", { name: `How to do ${SQUAT}` }), `${vp.name} info`);
      await expectTapTarget(exerciseCard(page, SQUAT).getByRole("button", { name: "Exercise options" }), `${vp.name} options`);
      await expectTapTarget(exerciseCard(page, SQUAT).getByRole("button", { name: "Add set" }), `${vp.name} Add set`);
      await expectTapTarget(page.getByRole("button", { name: "Set 2 options" }), `${vp.name} set options`);

      // Weight and rep inputs are usable: tall enough, typing works, value readable.
      const w = weightInput(page, SQUAT, 2, "kg");
      const r = repsInput(page, SQUAT, 2);
      await expectTapTarget(w, `${vp.name} weight input`);
      await expectTapTarget(r, `${vp.name} reps input`);
      await w.click();
      await w.fill("62.5");
      await w.press("Enter");
      await expect(w).toHaveValue("62.5");
      await r.click();
      await r.fill("6");
      await r.press("Enter");
      await expect(r).toHaveValue("6");
      // Portrait phones get floating quick steppers above the focused field; from 640 px up
      // (landscape) the inline −/+ buttons beside the field are used instead.
      await w.focus();
      const bump = vp.width < 640 ? page.getByRole("button", { name: "Increase Set 2 weight in kg by 2.5" }) : page.getByRole("button", { name: "Increase Set 2 weight in kg", exact: true });
      await expect(bump).toBeInViewport();
      await expectTapTarget(bump, `${vp.name} weight stepper`);
      await bump.click();
      await expect(w).toHaveValue("65");
      await w.blur();

      // Keyboard: the on-screen keyboard leaves about 487 px of an 812-px screen (owner's measure),
      // less on an SE. The row being edited, its log button and the rest band must all fit in what is left.
      const kbHeight = Math.min(487, Math.round(vp.height * 0.6));
      await page.setViewportSize({ width: vp.width, height: kbHeight });
      const r3 = repsInput(page, SQUAT, 3);
      await r3.click();
      await expect(r3).toBeFocused();
      await expect(r3, `${vp.name} focused reps input visible above the keyboard`).toBeInViewport();
      const log3 = completeButton(page, SQUAT, 3);
      await log3.scrollIntoViewIfNeeded();
      await expect(log3, `${vp.name} log button reachable above the keyboard`).toBeInViewport();
      await expect(restTimer(page), `${vp.name} rest band still visible with the keyboard up`).toBeInViewport();
      await expect(restTimer(page).getByRole("button", { name: "Skip rest" }), `${vp.name} Skip rest reachable with the keyboard up`).toBeInViewport();
      const hit = await page.evaluate(() => {
        const btn = document.querySelector<HTMLElement>('[aria-label="Complete set 3"]');
        if (!btn) return "missing";
        const b = btn.getBoundingClientRect();
        const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return el && (el === btn || btn.contains(el)) ? "ok" : `covered by ${el?.tagName}.${(el as HTMLElement | null)?.className?.toString().slice(0, 60)}`;
      });
      expect.soft(hit, `${vp.name}: log button not covered by the dock when the keyboard is up`).toBe("ok");
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Sheets fit the screen.
      await page.getByRole("button", { name: /^\d+ of \d+$/ }).click();
      await expectSheetFits(page, "Exercises", `${vp.name} exercise list`);
      await exerciseCard(page, SQUAT).getByRole("button", { name: `How to do ${SQUAT}` }).click();
      await expectSheetFits(page, SQUAT, `${vp.name} info sheet`);
      await page.getByRole("button", { name: "Set 2 options" }).click();
      await expectSheetFits(page, "Set options", `${vp.name} set options`);
    });

    await test.step(`${vp.name}: bottom nav and main pages`, async () => {
      await page.goto("/");
      const nav = page.getByRole("navigation", { name: "Main" }).filter({ has: page.getByRole("button", { name: "More" }) });
      await expect(nav).toBeVisible();
      for (const label of ["Home", "Workout", "Programs", "Progress"]) await expectTapTarget(nav.getByRole("link", { name: label }), `${vp.name} nav ${label}`);
      await expectTapTarget(nav.getByRole("button", { name: "More" }), `${vp.name} nav More`);
      await nav.getByRole("link", { name: "Programs" }).click();
      await expect(page).toHaveURL(/\/programs$/);
      await expect(nav.getByRole("link", { name: "Programs" })).toHaveAttribute("aria-current", "page");
      await nav.getByRole("link", { name: "Progress" }).click();
      await expect(page).toHaveURL(/\/progress$/);
      await nav.getByRole("button", { name: "More" }).click();
      const more = page.getByRole("dialog", { name: "More" });
      await expect(more).toBeVisible();
      await more.getByRole("link", { name: "History" }).click();
      await expect(page).toHaveURL(/\/history$/);
      await expect(more).toBeHidden();

      for (const path of PAGES) {
        await page.goto(path);
        // With a workout open, /workout shows the plan under a Resume card (V-23) and every other
        // page but Home carries the "Workout in progress" bar.
        if (path === "/workout") await expect(page.locator("main").getByRole("link", { name: "Resume workout" })).toBeVisible();
        await expect(page.locator("main")).toBeVisible();
        await page.waitForLoadState("networkidle").catch(() => {});
        await expectNoHorizontalOverflow(page, `${vp.name} ${path}`);
      }
    });
  }
  expect(clock.date).toBe("2026-01-05");
});
