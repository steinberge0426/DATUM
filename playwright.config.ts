import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";

// Load .env.local (demo credentials, DATABASE_URL) without a dotenv dependency.
try {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    const v = m[2].replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
} catch {
  /* no .env.local: tests that need the demo account will say so */
}

/*
 * End-to-end tests run against the dev server (reused when already running on :3000) and the
 * local SQLite database. They create their own accounts (qa+<id>@datum.test) and never touch
 * the seeded demo/admin accounts' data except to sign in and read.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "test-results/html" }]],
  outputDir: "test-results/artifacts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    colorScheme: "dark",
  },
  projects: [
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    // Real WebKit (the engine behind iOS Safari): opt in with E2E_WEBKIT=1 so the default run is unchanged.
    ...(process.env.E2E_WEBKIT ? [{ name: "mobile-webkit", use: { ...devices["iPhone 13"] } }] : []),
  ],
  // A run pointed at another server (E2E_BASE_URL) must never start, or attach to, the :3000 dev server.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000/login",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
