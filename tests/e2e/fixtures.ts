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
import { test as base, type BrowserContext, type Page } from "@playwright/test";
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

export const test = base.extend<{ clock: Clock }>({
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
});

test.use({ timezoneId: "UTC", locale: "en-US" });

export { expect, type Page } from "@playwright/test";
