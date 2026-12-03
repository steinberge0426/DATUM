/**
 * Shared test fixture for the journey specs.
 *
 * - Every test gets its own client identity (x-forwarded-for) so the sign-up / login rate
 *   limiters (5 sign-ups per hour per IP) never throttle a run that creates 20+ accounts.
 * - `clock` is a monotonic simulated "now" that drives the server (datum_test_now cookie)
 *   and the browser (Playwright clock). Tests advance it explicitly, so timestamps stay
 *   ordered and durations / rest timers are deterministic.
 * - The browser runs in UTC so "today" never straddles a date boundary.
 */
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { setClock } from "./helpers";

let ipCounter = Math.floor(Math.random() * 200);
function uniqueIp() {
  ipCounter = (ipCounter + 1) % 250;
  return `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${ipCounter + 1}`;
}

export class Clock {
  /** Current simulated time (ms since epoch). */
  now: number;
  constructor(
    private context: BrowserContext,
    private page: Page,
    startIso: string,
  ) {
    this.now = Date.parse(startIso);
  }
  /** Jump to an absolute instant (ISO). */
  async set(iso: string, page: Page = this.page) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) throw new Error(`Bad clock value: ${iso}`);
    this.now = ms;
    await setClock(this.context, page, new Date(ms).toISOString());
  }
  /** Move forward by a number of seconds. */
  async advance(seconds: number, page: Page = this.page) {
    this.now += seconds * 1000;
    await setClock(this.context, page, new Date(this.now).toISOString());
  }
  /** Apply the current time to another page of the same context (new tab). */
  async apply(page: Page) {
    await setClock(this.context, page, new Date(this.now).toISOString());
  }
  get iso() {
    return new Date(this.now).toISOString();
  }
  get date() {
    return this.iso.slice(0, 10);
  }
}

/**
 * Page health, recorded for the whole test: console errors, uncaught page errors, failed requests
 * and the same GET fired several times on one page (section 14 of the brief). Steps that go
 * offline or abort /api/sync on purpose wrap themselves in `pause()` / `resume()`.
 */
export class Health {
  consoleErrors: string[] = [];
  pageErrors: string[] = [];
  failedRequests: string[] = [];
  /** `${url} ×n` for GETs repeated on one page view. */
  repeated: string[] = [];
  private paused = false;
  private gets = new Map<string, number>();

  constructor(page: Page) {
    page.on("console", (m) => {
      if (this.paused || m.type() !== "error") return;
      const t = m.text();
      // Next dev tooling noise and the favicon are not product errors; everything else is.
      if (/favicon|Download the React DevTools/i.test(t)) return;
      this.consoleErrors.push(`${new URL(page.url()).pathname}: ${t}`);
    });
    page.on("pageerror", (e) => {
      if (!this.paused) this.pageErrors.push(`${new URL(page.url()).pathname}: ${String(e)}`);
    });
    page.on("requestfailed", (r) => {
      if (this.paused) return;
      // A navigation cancelled by the next one is not a failure.
      if (/net::ERR_ABORTED|NS_BINDING_ABORTED/i.test(r.failure()?.errorText ?? "")) return;
      this.failedRequests.push(`${r.method()} ${r.url()} — ${r.failure()?.errorText}`);
    });
    page.on("response", (res) => {
      if (this.paused) return;
      const req = res.request();
      if (res.status() >= 400 && !/\/_next\//.test(req.url())) this.failedRequests.push(`${req.method()} ${req.url()} — HTTP ${res.status()}`);
      if (req.method() === "GET" && req.resourceType() === "fetch") {
        const key = `${new URL(page.url()).pathname} ${req.url()}`;
        const n = (this.gets.get(key) ?? 0) + 1;
        this.gets.set(key, n);
        if (n === 3) this.repeated.push(key);
      }
    });
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) this.gets.clear();
    });
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
  }
  /** Everything recorded so far, as the findings quote it. */
  report() {
    return { consoleErrors: this.consoleErrors, pageErrors: this.pageErrors, failedRequests: this.failedRequests, repeated: this.repeated };
  }
}

export const test = base.extend<{ clock: Clock; health: Health }>({
  context: async ({ context }, provide) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
    await provide(context);
  },
  clock: async ({ context, page }, provide) => {
    // Journeys start on Monday 5 January 2026 at 09:00 UTC unless the test moves it.
    const clock = new Clock(context, page, "2026-01-05T09:00:00Z");
    await clock.set(clock.iso);
    await provide(clock);
  },
  health: async ({ page }, provide) => {
    await provide(new Health(page));
  },
});

test.use({ timezoneId: "UTC", locale: "en-US" });

// E2E_VIEWPORT=1024x900 runs the same journeys at another size (the project's device stays as it is).
const vpOverride = /^(\d+)x(\d+)$/.exec(process.env.E2E_VIEWPORT ?? "");
if (vpOverride) test.use({ viewport: { width: Number(vpOverride[1]), height: Number(vpOverride[2]) } });

/** Fail the test if the page recorded errors; attaches the full report either way. */
export async function expectHealthy(health: Health, testInfo: import("@playwright/test").TestInfo, what = "page health") {
  const r = health.report();
  await testInfo.attach(`${what}.json`, { body: JSON.stringify(r, null, 2), contentType: "application/json" });
  expect.soft(r.pageErrors, `${what}: uncaught page errors`).toEqual([]);
  expect.soft(r.consoleErrors, `${what}: console errors`).toEqual([]);
  expect.soft(r.failedRequests, `${what}: failed requests`).toEqual([]);
  expect.soft(r.repeated, `${what}: the same GET three or more times on one page`).toEqual([]);
}

export { expect, type Page } from "@playwright/test";
