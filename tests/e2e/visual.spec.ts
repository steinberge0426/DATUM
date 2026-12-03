/**
 * Visual / responsive inspection capture. REPORT ONLY: this spec signs in as the seeded demo and
 * admin accounts, reads pages, screenshots them at eight viewports and records layout metrics
 * (horizontal overflow, oversized elements, small tap targets, off-token colours, console errors)
 * to test-results/visual/<w>x<h>/. It never logs sets, changes settings or deletes anything.
 *
 * Run: npx playwright test tests/e2e/visual.spec.ts --project=desktop
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { demoCredentials, rows, signIn, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { onboard } from "./flows";

const OUT = path.resolve(process.cwd(), "test-results/visual");
/* The demo's open workout is discovered from the database in beforeAll (the seed assigns random ids). */
let openWorkoutId = "c1f2fb6a-dcc8-497d-b06a-480e1d65b43c";
let summaryWorkoutId = "";
/* The design boards are drawn for Tuesday 1 December 2026 (a session-due day); pin the clock so
 * captures show the same state as the boards. */
const VISUAL_NOW = "2026-12-01T10:00:00Z";
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const BASE_HOST = new URL(BASE_URL).hostname;

async function pinClock(ctx: BrowserContext) {
  await ctx.addCookies([{ name: "datum_test_now", value: String(Date.parse(VISUAL_NOW)), domain: BASE_HOST, path: "/" }]);
}

const VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 812, height: 375 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const PHONE_WIDTHS = new Set([375, 390, 430]);
const isPhone = (w: number) => w < 768;

/* "newcomer" is a throwaway account that has answered onboarding but started nothing: the
 * onboarding and recommendation screens as a new lifter sees them. */
type Role = "demo" | "admin" | "anon" | "newcomer";
type PageSpec = { name: string; url: string; role: Role; expectPath?: RegExp };

/* Colours we accept as "on token": the brief's list, status colours, chart series and the
 * remaining greys defined in globals.css. Everything else is reported. */
const TOKEN_HEX = new Set(
  [
    "#0a0a0a", "#111111", "#151515", "#1b1b1b", "#292929", "#f2f2f2", "#9a9a9a", "#7e7e7e", "#3d7eff",
    "#3a3a3a", "#555555", "#c4c4c4", "#5b91ff", "#6f9bff",
    "#8fcf9c", "#e3a25b", "#e5736b",
    "#d95926", "#199e70", "#c98500", "#d55181",
    "#000000", "#ffffff",
    // Plasma-glow additions: the sunk / faint / easy greys, the white-hot core, the pulse peak, the macros.
    "#0f0f0f", "#1f1f1f", "#222222", "#2a2a2a", "#5a5a5a", "#dce8ff", "#8fb1ff", "#1b2a6b", "#8fd3a5", "#e8c547",
  ].map((s) => s.toLowerCase()),
);

/* ---------- shared state discovered once ---------- */

let demoState: string;
let adminState: string;
let newcomerState: string;
let programSlug = "five-three-one";
let historyDetail = "/history";
let adminProgramId: string | null = null;
let adminExerciseId: string | null = null;
let recipeId: string | null = null;
const runLog: Record<string, unknown>[] = [];

test.describe.configure({ mode: "serial" });

// This spec produces its own evidence; Playwright tracing of many short-lived contexts is not needed.
test.use({ trace: "off", screenshot: "off", video: "off" });

test.describe("visual capture", () => {
  test.beforeAll(async ({ browser }) => {
    test.skip(test.info().project.name !== "desktop", "capture runs once, under the desktop project");
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });

    // Demo sign-in, then discover links we need.
    const demo = demoCredentials();
    const dctx = await browser.newContext({ baseURL: BASE_URL, colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    await pinClock(dctx);
    const dpage = await dctx.newPage();
    await signIn(dpage, demo.email, demo.password);
    const demoId = await userIdByEmail(demo.email).catch(() => null);
    if (demoId) {
      const open = await rows<{ id: string }>("select id from workouts where user_id = ? and status = 'in_progress' order by started_at desc limit 1", [demoId]).catch(() => []);
      if (open[0]?.id) openWorkoutId = open[0].id;
      else {
        // Nothing open (the seed leaves none on a rest day): start the pinned day's workout so the
        // workout-open capture and the overlays have one. It stays open for the demo.
        await dpage.goto("/");
        const start = dpage.locator("main").getByRole("button", { name: /^(Start workout|Start make-up workout|Start next workout early|Train .* today instead)$/ });
        // Home streams in; wait for the button rather than counting it straight away.
        const canStart = await start.first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
        if (canStart) {
          await start.first().click();
          await dpage.waitForURL(/\/workout\/[0-9a-f-]{36}$/, { timeout: 20_000 }).catch(() => undefined);
          const m = /\/workout\/([0-9a-f-]{36})$/.exec(new URL(dpage.url()).pathname);
          if (m) openWorkoutId = m[1];
        }
      }
      const done = await rows<{ id: string }>("select id from workouts where user_id = ? and status = 'completed' order by completed_at desc limit 1", [demoId]).catch(() => []);
      if (done[0]?.id) summaryWorkoutId = done[0].id;
      // The recipe editor needs one of the demo's own dishes; the seed makes none, so add one once.
      const dish = await rows<{ id: string }>("select id from recipes where owner_user_id = ? and kind = 'dish' and deleted_at is null limit 1", [demoId]).catch(() => []);
      recipeId = dish[0]?.id ?? null;
      if (!recipeId) {
        recipeId = crypto.randomUUID();
        await rows("insert into recipes (id, owner_user_id, kind, name, portions, cooked_grams) values (?, ?, 'dish', 'Chicken chili', 4, 1600)", [recipeId, demoId]);
        const items: [string, number, string, number, number, number, number][] = [
          ["Chicken breast, raw", 4, "100 g", 120, 22.5, 0, 2.6],
          ["Kidney beans, canned", 2, "1 cup", 215, 13.4, 37.6, 1.5],
          ["Crushed tomatoes", 2, "1 cup", 82, 4, 18.5, 0.7],
          ["Olive oil", 1, "1 tbsp", 119, 0, 0, 13.5],
        ];
        for (const [i, [name, servings, label, kcal, p, c, f]] of items.entries())
          await rows("insert into recipe_items (id, recipe_id, position, name, servings, serving_label, calories, protein_g, carbs_g, fat_g, source) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')", [crypto.randomUUID(), recipeId, i, name, servings, label, kcal, p, c, f]);
      }
    }
    await dpage.goto("/");
    const progHref = await dpage
      .locator('a[href^="/programs/"]')
      .first()
      .getAttribute("href")
      .catch(() => null);
    if (progHref) programSlug = progHref.replace(/^\/programs\//, "").split(/[?#]/)[0];
    else {
      await dpage.goto("/programs");
      const h = await dpage.locator('a[href^="/programs/"]').first().getAttribute("href").catch(() => null);
      if (h) programSlug = h.replace(/^\/programs\//, "").split(/[?#]/)[0];
    }
    await dpage.goto("/history");
    const hist = await dpage.locator('a[href^="/history/"]').first().getAttribute("href").catch(() => null);
    if (hist) historyDetail = hist;
    demoState = path.join(OUT, "state-demo.json");
    await dctx.storageState({ path: demoState });
    await dctx.close();

    // Admin sign-in and discovery (view only).
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    expect(adminEmail && adminPassword, "ADMIN_EMAIL / ADMIN_PASSWORD in .env.local").toBeTruthy();
    const actx = await browser.newContext({ baseURL: BASE_URL, colorScheme: "dark", viewport: { width: 1440, height: 900 } });
    const apage = await actx.newPage();
    await signIn(apage, adminEmail!, adminPassword!);
    await apage.goto("/admin/programs");
    const ap = await apage
      .locator('a[href^="/admin/programs/"]:not([href$="/new"])')
      .first()
      .getAttribute("href")
      .catch(() => null);
    if (ap) adminProgramId = ap.replace(/^\/admin\/programs\//, "").split(/[?#/]/)[0];
    await apage.goto("/admin/exercises");
    const ae = await apage
      .locator('a[href^="/admin/exercises/"]:not([href$="/new"])')
      .first()
      .getAttribute("href")
      .catch(() => null);
    if (ae) adminExerciseId = ae.replace(/^\/admin\/exercises\//, "").split(/[?#/]/)[0];
    adminState = path.join(OUT, "state-admin.json");
    await actx.storageState({ path: adminState });
    await actx.close();

    // A new lifter: registered and onboarded (get stronger, intermediate, 4 days, commercial gym), nothing started.
    // Its own client address, like the journeys' fixture: sign-ups are limited to 5 an hour per network.
    const nctx = await browser.newContext({
      baseURL: BASE_URL,
      colorScheme: "dark",
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}` },
    });
    await pinClock(nctx);
    const npage = await nctx.newPage();
    await signUp(npage, { email: uniqueEmail("qa+visual"), name: "Jordan Reyes" });
    await onboard(npage, { goal: /get stronger/i, level: /intermediate/i, days: 4, location: /commercial gym/i, units: "imperial" });
    newcomerState = path.join(OUT, "state-newcomer.json");
    await nctx.storageState({ path: newcomerState });
    await nctx.close();

    runLog.push({ recipeId, programSlug, historyDetail, adminProgramId, adminExerciseId, openWorkoutId, summaryWorkoutId, demoId });
  });

  test.afterAll(() => {
    writeFileSync(path.join(OUT, "discovery.json"), JSON.stringify(runLog, null, 2));
  });

  for (const vp of VIEWPORTS) {
    test(`capture ${vp.width}x${vp.height}`, async ({ browser }) => {
      test.setTimeout(600_000);
      const dir = path.join(OUT, `${vp.width}x${vp.height}`);
      mkdirSync(dir, { recursive: true });

      const contexts = await openContexts(browser, vp);
      const results: Record<string, unknown>[] = [];
      try {
        for (const spec of pageSpecs()) {
          const ctx = contexts[spec.role];
          const page = await ctx.newPage();
          const collector = attachCollectors(page);
          let status: number | null = null;
          let finalPath = "";
          let error: string | null = null;
          try {
            const res = await page.goto(spec.url, { waitUntil: "load", timeout: 60_000 });
            status = res?.status() ?? null;
            await settle(page);
            finalPath = new URL(page.url()).pathname + new URL(page.url()).search;
            await page.screenshot({ path: path.join(dir, `${spec.name}.png`), fullPage: true });
            // Viewport-height slices for legible review (top, and bottom when the page is taller).
            await page.screenshot({ path: path.join(dir, `${spec.name}.top.png`), fullPage: false });
            const tall = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 40);
            if (tall) {
              // Intermediate viewport-height steps (.v2, .v3, …) so a long phone page can be read at
              // full resolution instead of from the downscaled full-page PNG; capped at six steps.
              const steps = await page.evaluate(() => Math.min(6, Math.ceil(document.documentElement.scrollHeight / window.innerHeight)));
              for (let s = 2; s < steps; s++) {
                await page.evaluate((k) => window.scrollTo(0, (k - 1) * window.innerHeight), s);
                await page.waitForTimeout(150);
                await page.screenshot({ path: path.join(dir, `${spec.name}.v${s}.png`), fullPage: false });
              }
              await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
              await page.waitForTimeout(250);
              await page.screenshot({ path: path.join(dir, `${spec.name}.bottom.png`), fullPage: false });
              await page.evaluate(() => window.scrollTo(0, 0));
            }
          } catch (e) {
            error = String(e);
          }
          let metrics: Record<string, unknown> = {};
          try {
            // Tap targets are audited on every touch layout (anything under the lg rail), landscape and tablet included.
            metrics = await measure(page, vp.width < 1024);
          } catch (e) {
            metrics = { measureError: String(e) };
          }
          results.push({
            page: spec.name,
            url: spec.url,
            role: spec.role,
            status,
            finalPath,
            expectedPathOk: spec.expectPath ? spec.expectPath.test(finalPath) : finalPath.split("?")[0] === spec.url.split("?")[0],
            error,
            ...metrics,
            consoleErrors: collector.errors(),
            failedRequests: collector.failed(),
          });
          await page.close();
        }
      } finally {
        writeFileSync(path.join(dir, "metrics.json"), JSON.stringify({ viewport: vp, pages: results }, null, 2));
        for (const c of Object.values(contexts)) await c.close().catch(() => {});
      }
      const captured = results.filter((r) => !r.error).length;
      expect(captured, `captured ${captured}/${results.length} pages at ${vp.width}x${vp.height}`).toBe(results.length);
    });
  }

  test("mobile overlays: More sheet, substitute sheet, exercise info sheet", async ({ browser }) => {
    test.setTimeout(300_000);
    const out: Record<string, unknown>[] = [];
    for (const vp of VIEWPORTS.filter((v) => PHONE_WIDTHS.has(v.width))) {
      const dir = path.join(OUT, `${vp.width}x${vp.height}`);
      mkdirSync(dir, { recursive: true });
      const ctx = await browser.newContext({ ...ctxOptions(vp), storageState: demoState });
      const page = await ctx.newPage();
      const collector = attachCollectors(page);

      // 1. "More" sheet from the bottom nav on the home page.
      await page.goto("/", { waitUntil: "load" });
      await settle(page);
      await page.getByRole("button", { name: /^more$/i }).click();
      const moreDialog = page.locator("dialog[open]");
      await expect(moreDialog).toBeVisible();
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(dir, "overlay-more-sheet.png") });
      out.push({ viewport: vp, overlay: "more", ...(await measureOverlay(page)) });
      await page.keyboard.press("Escape");
      await expect(moreDialog).toHaveCount(0);

      // 2. Workout: substitute sheet (opened, measured, closed without choosing).
      await page.goto(`/workout/${openWorkoutId}`, { waitUntil: "load" });
      await settle(page);
      const headingBefore = await page.locator("article h2").first().textContent();
      const substitute = page.getByRole("button", { name: /^substitute /i }).first();
      await substitute.scrollIntoViewIfNeeded();
      await substitute.click();
      const subDialog = page.locator("dialog[open]");
      await expect(subDialog).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(dir, "overlay-substitute-sheet.png") });
      out.push({ viewport: vp, overlay: "substitute", ...(await measureOverlay(page)) });
      await page.getByRole("button", { name: /^close$/i }).last().click();
      await expect(subDialog).toHaveCount(0);
      const headingAfter = await page.locator("article h2").first().textContent();
      expect(headingAfter, "substitute sheet closed without substituting").toBe(headingBefore);

      // 3. Exercise info sheet ("How to do <exercise>").
      const info = page.getByRole("button", { name: /^how to do /i }).first();
      await info.scrollIntoViewIfNeeded();
      await info.click();
      const infoDialog = page.locator("dialog[open]");
      await expect(infoDialog).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(dir, "overlay-info-sheet.png") });
      out.push({ viewport: vp, overlay: "info", ...(await measureOverlay(page)) });
      await page.keyboard.press("Escape");
      await expect(infoDialog).toHaveCount(0);

      // 4. Dock check: scroll to the bottom and record where the last content sits vs the dock.
      await page.goto("/", { waitUntil: "load" });
      await settle(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(dir, "home.dock-check.png") });
      out.push({ viewport: vp, overlay: "dock-check", ...(await dockCheck(page)), consoleErrors: collector.errors() });
      await ctx.close();
    }
    writeFileSync(path.join(OUT, "overlays.json"), JSON.stringify(out, null, 2));
  });

  test("focus states: tab through home and workout", async ({ browser }) => {
    test.setTimeout(300_000);
    const out: Record<string, unknown>[] = [];
    for (const vp of VIEWPORTS.filter((v) => v.width === 390 || v.width === 1440)) {
      const dir = path.join(OUT, `${vp.width}x${vp.height}`, "focus");
      mkdirSync(dir, { recursive: true });
      const ctx = await browser.newContext({ ...ctxOptions(vp), storageState: demoState });
      const page = await ctx.newPage();
      // Read-only guard for the workout page: focusing a set input selects its text and blurring it
      // commits the (unchanged) value through the sync store, which touches updated_at on the demo's
      // set rows. So on the workout page we stop tabbing before the first set input (6 stops: leave,
      // finish, info, history, options, set menu) and, belt and braces, refuse any non-GET request.
      await page.route("**/*", (route) => (route.request().method() === "GET" ? route.continue() : route.abort()));
      for (const [name, url, maxTabs] of [
        ["home", "/", 12],
        ["workout", `/workout/${openWorkoutId}`, 6],
      ] as const) {
        await page.goto(url, { waitUntil: "load" });
        await settle(page);
        await page.mouse.click(2, 2); // give the document focus without activating anything
        for (let i = 1; i <= maxTabs; i++) {
          await page.keyboard.press("Tab"); // Tab only: never Enter/Space, never type
          await page.waitForTimeout(120);
          const info = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            if (!el || el === document.body) return null;
            el.scrollIntoView({ block: "center", inline: "nearest" });
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return {
              tag: el.tagName.toLowerCase(),
              name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").trim().slice(0, 60),
              outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
              outlineOffset: cs.outlineOffset,
              boxShadow: cs.boxShadow,
              matchesFocusVisible: el.matches(":focus-visible"),
              rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
            };
          });
          await page.waitForTimeout(80);
          await page.screenshot({ path: path.join(dir, `${name}-tab-${String(i).padStart(2, "0")}.png`) });
          out.push({ viewport: vp, page: name, tab: i, ...info });
        }
      }
      await ctx.close();
    }
    writeFileSync(path.join(OUT, "focus.json"), JSON.stringify(out, null, 2));
  });
});

/* ---------- helpers ---------- */

function pageSpecs(): PageSpec[] {
  const specs: PageSpec[] = [
    { name: "home", url: "/", role: "demo" },
    { name: "workout-picker", url: "/workout", role: "demo" },
    { name: "workout-open", url: `/workout/${openWorkoutId}`, role: "demo" },
    { name: "summary", url: `/workout/${summaryWorkoutId}/summary`, role: "demo" },
    { name: "programs", url: "/programs", role: "demo" },
    { name: "onboarding", url: "/onboarding", role: "newcomer" },
    { name: "recommendations", url: "/onboarding/recommendations", role: "newcomer" },
    { name: "program-detail", url: `/programs/${programSlug}`, role: "demo" },
    { name: "exercises", url: "/exercises", role: "demo" },
    { name: "exercise-bench", url: "/exercises/barbell-bench-press", role: "demo" },
    { name: "exercise-new", url: "/exercises/new", role: "demo" },
    { name: "history", url: "/history", role: "demo" },
    { name: "history-detail", url: historyDetail, role: "demo" },
    { name: "progress", url: "/progress", role: "demo" },
    { name: "progress-records", url: "/progress/records", role: "demo" },
    { name: "body", url: "/body", role: "demo" },
    { name: "nutrition", url: "/nutrition", role: "demo" },
    { name: "nutrition-add", url: "/nutrition?add=Breakfast", role: "demo" },
    { name: "nutrition-add-quick", url: "/nutrition?add=Breakfast&tab=quick", role: "demo" },
    { name: "recipes", url: "/nutrition/recipes", role: "demo" },
    { name: "recipe-new", url: "/nutrition/recipes/new", role: "demo" },
    { name: "program-power-and-size", url: "/programs/power-and-size", role: "demo" },
    { name: "program-volume-ramp", url: "/programs/volume-ramp", role: "demo" },
    { name: "nutrition-scan", url: `/nutrition/scan?date=${VISUAL_NOW.slice(0, 10)}&meal=Breakfast&code=5000112637922`, role: "demo" },
    { name: "notifications", url: "/notifications", role: "demo" },
    { name: "search", url: "/search?q=bench", role: "demo" },
    { name: "profile", url: "/profile", role: "demo" },
    { name: "settings", url: "/settings", role: "demo" },
    { name: "login", url: "/login", role: "anon" },
    { name: "signup", url: "/signup", role: "anon" },
    { name: "forgot-password", url: "/forgot-password", role: "anon" },
    { name: "offline", url: "/offline", role: "anon" },
    { name: "admin", url: "/admin", role: "admin" },
    { name: "admin-programs", url: "/admin/programs", role: "admin" },
    { name: "admin-exercises", url: "/admin/exercises", role: "admin" },
    { name: "admin-program-new", url: "/admin/programs/new", role: "admin" },
    { name: "admin-accounts", url: "/admin/accounts", role: "admin" },
  ];
  if (adminProgramId) specs.push({ name: "admin-program-builder", url: `/admin/programs/${adminProgramId}`, role: "admin" });
  if (recipeId) specs.push({ name: "recipe-detail", url: `/nutrition/recipes/${recipeId}`, role: "demo" });
  if (adminExerciseId) specs.push({ name: "admin-exercise-detail", url: `/admin/exercises/${adminExerciseId}`, role: "admin" });
  // VISUAL_PAGES=home,login narrows a run to the pages being worked on.
  const only = process.env.VISUAL_PAGES?.split(",").map((s) => s.trim()).filter(Boolean);
  return only?.length ? specs.filter((s) => only.includes(s.name)) : specs;
}

function ctxOptions(vp: { width: number; height: number }) {
  const mobile = isPhone(vp.width);
  return {
    baseURL: BASE_URL,
    colorScheme: "dark" as const,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "reduce" as const,
  };
}

async function openContexts(browser: Browser, vp: { width: number; height: number }): Promise<Record<Role, BrowserContext>> {
  const base = ctxOptions(vp);
  const contexts = {
    demo: await browser.newContext({ ...base, storageState: demoState }),
    admin: await browser.newContext({ ...base, storageState: adminState }),
    anon: await browser.newContext(base),
    newcomer: await browser.newContext({ ...base, storageState: newcomerState }),
  };
  await Promise.all(Object.values(contexts).map(pinClock));
  return contexts;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  await page
    .evaluate(async () => {
      await (document as unknown as { fonts: { ready: Promise<unknown> } }).fonts.ready;
      return true;
    })
    .catch(() => {});
  // Let Suspense boundaries resolve: wait until no [aria-busy="true"] remains (bounded).
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(400);
}

function attachCollectors(page: Page) {
  const errors: string[] = [];
  const failed: { url: string; status: number }[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/Download the React DevTools/i.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && !/_next\/webpack-hmr|\/favicon/.test(r.url())) failed.push({ url: r.url().replace(BASE_URL, ""), status: r.status() });
  });
  return { errors: () => errors.slice(), failed: () => failed.slice() };
}

async function measure(page: Page, phone: boolean) {
  return page.evaluate(
    ({ phone, tokens }) => {
      const innerWidth = window.innerWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const bodyScrollWidth = document.body.scrollWidth;

      const skip = (el: Element) => {
        if (el.closest("nextjs-portal, [data-nextjs-toast], [data-nextjs-dialog-overlay]")) return true;
        if (el.tagName === "NEXTJS-PORTAL" || el.tagName === "SCRIPT" || el.tagName === "STYLE") return true;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return true;
        if (el.classList.contains("sr-only")) return true;
        return false;
      };
      const describe = (el: Element) => {
        const cls = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean).slice(0, 3).join(".");
        return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${cls ? `.${cls}` : ""}`;
      };
      const inScroller = (el: Element) => {
        let p = el.parentElement;
        while (p && p !== document.body) {
          const o = getComputedStyle(p).overflowX;
          if (o === "auto" || o === "scroll") return true;
          p = p.parentElement;
        }
        return false;
      };

      const all = Array.from(document.body.querySelectorAll("*"));
      const overflowing: { el: string; left: number; right: number; inScroller: boolean }[] = [];
      for (const el of all) {
        if (skip(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > innerWidth + 1 || r.left < -1) {
          overflowing.push({ el: describe(el), left: Math.round(r.left), right: Math.round(r.right), inScroller: inScroller(el) });
        }
      }

      const accName = (el: Element) => {
        const aria = el.getAttribute("aria-label");
        if (aria) return aria;
        const labelled = el.getAttribute("aria-labelledby");
        if (labelled) {
          const t = labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim() || "").join(" ").trim();
          if (t) return t;
        }
        if (el.id) {
          const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lab?.textContent?.trim()) return lab.textContent.trim();
        }
        const img = el.querySelector("img[alt], svg[aria-label]");
        if (img) return img.getAttribute("alt") || img.getAttribute("aria-label") || "";
        return (el.textContent || el.getAttribute("title") || el.getAttribute("placeholder") || "").trim();
      };

      const smallTargets: { el: string; name: string; w: number; h: number }[] = [];
      if (phone) {
        const interactive = Array.from(
          document.body.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="link"], [tabindex]:not([tabindex="-1"]), summary'),
        );
        for (const el of interactive) {
          if (skip(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if ((el as HTMLElement).tagName === "INPUT" && (el as HTMLInputElement).type === "range") continue;
          if (r.width < 44 || r.height < 44) {
            smallTargets.push({ el: describe(el), name: accName(el).replace(/\s+/g, " ").slice(0, 60), w: Math.round(r.width), h: Math.round(r.height) });
          }
        }
      }

      // Style sweep: colours, radii, gradients.
      const toHex = (c: string): { hex: string; alpha: number } | null => {
        const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c) || /^rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.%]+)\s*)?\)$/.exec(c);
        if (!m) return null;
        const h = "#" + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("");
        const a = m[4] == null ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
        return { hex: h, alpha: a };
      };
      const offToken: Record<string, { count: number; sample: string; props: string[] }> = {};
      const radii: { el: string; radius: string }[] = [];
      const gradients: { el: string; image: string }[] = [];
      let n = 0;
      for (const el of all) {
        if (n++ > 6000) break;
        if (skip(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        const note = (prop: string, value: string) => {
          const p = toHex(value);
          if (!p || p.alpha === 0) return;
          if (tokens.includes(p.hex)) return;
          const key = p.alpha < 1 ? `${p.hex}@${p.alpha.toFixed(2)}` : p.hex;
          const entry = (offToken[key] ||= { count: 0, sample: describe(el), props: [] });
          entry.count++;
          if (!entry.props.includes(prop)) entry.props.push(prop);
        };
        note("color", cs.color);
        note("background-color", cs.backgroundColor);
        if (parseFloat(cs.borderTopWidth) > 0) note("border-color", cs.borderTopColor);
        if (parseFloat(cs.borderLeftWidth) > 0) note("border-color", cs.borderLeftColor);
        // Plasma fields are the one sanctioned gradient (a blurred radial blob under an emitter).
        if (cs.backgroundImage && cs.backgroundImage.includes("gradient") && !el.hasAttribute("data-plasma")) gradients.push({ el: describe(el), image: cs.backgroundImage.slice(0, 120) });
        const maxR = Math.max(
          ...[cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].map((v) => {
            if (v.endsWith("%")) return parseFloat(v) >= 50 ? 999 : 0;
            return parseFloat(v) || 0;
          }),
        );
        // On-token radii (Round 3 addendum): 14 px for every rectangle, 1–2 px for thin bars; a radius of at
        // least half the shorter side is a dot or a round pill (rounded-full computes to a large px value).
        const round = maxR >= Math.min(r.width, r.height) / 2;
        const onTokenRadius = [0, 1, 2, 14, 999].includes(maxR) || round;
        if (!onTokenRadius && (parseFloat(cs.borderTopWidth) > 0 || cs.backgroundColor !== "rgba(0, 0, 0, 0)" || cs.boxShadow !== "none")) {
          radii.push({ el: describe(el), radius: `${cs.borderTopLeftRadius} (${Math.round(r.width)}x${Math.round(r.height)})` });
        }
      }

      const main = document.querySelector("main") || document.body;
      const mainRect = main.getBoundingClientRect();
      const images = Array.from(document.images).filter((i) => !skip(i));
      const brokenImages = images.filter((i) => i.complete && i.naturalWidth === 0).map((i) => (i.getAttribute("src") || "").slice(0, 120));

      return {
        innerWidth,
        scrollWidth,
        bodyScrollWidth,
        horizontalOverflowPx: Math.max(0, scrollWidth - innerWidth),
        scrollHeight: document.documentElement.scrollHeight,
        overflowingCount: overflowing.length,
        overflowing: overflowing.slice(0, 20),
        smallTargetCount: smallTargets.length,
        smallTargets: smallTargets.slice(0, 40),
        mainContentWidth: Math.round(mainRect.width),
        mainContentLeft: Math.round(mainRect.left),
        h1: (document.querySelector("h1")?.textContent || "").trim().slice(0, 80),
        offTokenColours: offToken,
        largeRadii: radii.slice(0, 20),
        gradients: gradients.slice(0, 10),
        brokenImages,
        imageCount: images.length,
      };
    },
    { phone, tokens: Array.from(TOKEN_HEX) },
  );
}

async function measureOverlay(page: Page) {
  return page.evaluate(() => {
    const d = document.querySelector("dialog[open]");
    if (!d) return { dialog: null };
    const r = d.getBoundingClientRect();
    const cs = getComputedStyle(d);
    const body = d.querySelector(".overflow-y-auto");
    const br = body?.getBoundingClientRect();
    const small: { name: string; w: number; h: number }[] = [];
    for (const el of Array.from(d.querySelectorAll('a[href], button, input, select, textarea, [role="button"]'))) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.width < 44 || b.height < 44) small.push({ name: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 50), w: Math.round(b.width), h: Math.round(b.height) });
    }
    return {
      dialog: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderTopLeftRadius, bottomGap: Math.round(window.innerHeight - r.bottom) },
      body: br ? { h: Math.round(br.height), scrollH: body!.scrollHeight, scrolls: body!.scrollHeight > br.height + 1 } : null,
      title: d.querySelector("h2")?.textContent?.trim().slice(0, 60),
      smallTargets: small,
    };
  });
}

async function dockCheck(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector('nav[aria-label="Main"].fixed') as HTMLElement | null;
    const main = document.querySelector("main") || document.body;
    const dockTop = dock ? dock.getBoundingClientRect().top : window.innerHeight;
    const dockH = dock ? dock.getBoundingClientRect().height : 0;
    // last visible content element inside main
    let lastBottom = 0;
    let lastEl = "";
    for (const el of Array.from(main.querySelectorAll("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom > lastBottom && getComputedStyle(el).position !== "fixed") {
        lastBottom = r.bottom;
        lastEl = el.tagName.toLowerCase() + "." + (el.getAttribute("class") || "").split(/\s+/).slice(0, 2).join(".");
      }
    }
    const mainPadBottom = getComputedStyle(main).paddingBottom;
    return { dockTop: Math.round(dockTop), dockHeight: Math.round(dockH), lastContentBottom: Math.round(lastBottom), lastContentEl: lastEl, mainPaddingBottom: mainPadBottom, hiddenPx: Math.round(Math.max(0, lastBottom - dockTop)) };
  });
}
