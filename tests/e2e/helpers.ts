/**
 * Shared helpers for the end-to-end suite: accounts, sign-in, the simulated clock, and
 * read-only database checks so a test can prove an action really persisted.
 */
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createClient, type Client } from "@libsql/client";
import path from "node:path";

export const PASSWORD = "correct horse battery";

export function uniqueEmail(tag = "qa") {
  return `${tag}+${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@datum.test`;
}

/* ---------- simulated clock ---------- */

/** Make the server (cookie) and the browser (Playwright clock) agree on "now". */
export async function setClock(context: BrowserContext, page: Page, iso: string) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new Error(`Bad clock value: ${iso}`);
  const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3000");
  await context.addCookies([{ name: "datum_test_now", value: String(ms), domain: base.hostname, path: "/" }]);
  await page.clock.setFixedTime(ms);
}

/** A time on the given ISO date (local-ish midday so timezone edges don't matter). */
export const at = (date: string, time = "12:00:00") => `${date}T${time}Z`;

/* ---------- accounts ---------- */

export async function signUp(page: Page, opts: { name?: string; email?: string; password?: string } = {}) {
  const email = opts.email ?? uniqueEmail();
  const password = opts.password ?? PASSWORD;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(opts.name ?? "QA Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signup"), { timeout: 20_000 });
  return { email, password };
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}

export async function signOut(page: Page) {
  await page.goto("/settings");
  const btn = page.getByRole("button", { name: /sign out/i }).first();
  await btn.click();
  await page.waitForURL(/\/login/, { timeout: 20_000 });
}

/** Demo account from .env.local (seeded). */
export function demoCredentials() {
  const email = process.env.DEMO_EMAIL ?? "demo@strng.test";
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error("DEMO_PASSWORD is not set; load .env.local");
  return { email, password };
}

/* ---------- database (read-only) ---------- */

let client: Client | null = null;
export function dbClient(): Client {
  if (!client) {
    const url = process.env.DATABASE_URL ?? `file:${path.resolve(process.cwd(), "data/strng.db").replace(/\\/g, "/")}`;
    client = createClient({ url });
  }
  return client;
}

export async function rows<T = Record<string, unknown>>(sql: string, args: (string | number | null)[] = []): Promise<T[]> {
  const res = await dbClient().execute({ sql, args });
  return res.rows as unknown as T[];
}

export async function userIdByEmail(email: string): Promise<string> {
  const r = await rows<{ id: string }>("select id from users where email = ?", [email.toLowerCase()]);
  expect(r.length, `user ${email} exists`).toBe(1);
  return r[0].id;
}

/* ---------- small UI helpers ---------- */

export async function expectNoConsoleErrors(page: Page, run: () => Promise<void>) {
  const errors: string[] = [];
  const onConsole = (m: { type(): string; text(): string }) => {
    if (m.type() === "error" && !/favicon|hydrat|Download the React DevTools/i.test(m.text())) errors.push(m.text());
  };
  page.on("console", onConsole);
  await run();
  page.off("console", onConsole);
  expect(errors, "console errors").toEqual([]);
}
