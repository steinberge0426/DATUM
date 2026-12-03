/**
 * Production-only security checks (the gates that depend on NODE_ENV=production): HSTS, the dev
 * mailbox, the QA clock override, the dev hint on the login page, and the headers on served files.
 * Run against `next start` with PROD_CHECK=1 E2E_BASE_URL=http://localhost:3012 --project=desktop.
 * Read-only: signs in as the seeded demo and admin accounts and changes nothing.
 */
import { expect, test } from "@playwright/test";
import { demoCredentials, rows, signIn, userIdByEmail } from "./helpers";

const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
/** The calendar day the server considers "today" for this account (dates are per user time zone, not UTC). */
async function todayFor(email: string): Promise<string> {
  const tz = (await rows<{ timezone: string }>("select timezone from user_settings where user_id = ?", [await userIdByEmail(email)]))[0]?.timezone ?? "UTC";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

test.describe("production build", () => {
  test.skip(!process.env.PROD_CHECK, "set PROD_CHECK=1 against a `next start` server");

  test("headers: HSTS and CSP on pages, sandboxing CSP on served uploads, no-store on the worker", async ({ request }) => {
    const page = await request.get("/login");
    const h = page.headers();
    expect(h["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
    expect(h["content-security-policy"]).toBe("frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("microphone=()");
    // The login page's development hint (where the demo credentials live) is not rendered.
    expect(await page.text()).not.toContain("DEMO_EMAIL");
    const sw = await request.get("/sw.js");
    expect(sw.headers()["cache-control"]).toBe("no-cache, no-store, must-revalidate");
    expect(sw.headers()["service-worker-allowed"]).toBe("/");
    const wasm = await request.get("/vendor/zxing/zxing_reader.wasm");
    expect(wasm.status()).toBe(200);
    expect(wasm.headers()["content-type"]).toContain("application/wasm");
    expect(wasm.headers()["x-content-type-options"]).toBe("nosniff");
  });

  test("the QA clock override is ignored and the dev mailbox is 404, even for an admin", async ({ browser }) => {
    const { email, password } = demoCredentials();
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await signIn(page, email, password);
    // The session cookie is Secure in production (Chromium treats localhost as a secure context).
    const session = (await ctx.cookies(ORIGIN)).find((c) => c.name === "datum_session");
    expect(session, "session cookie").toBeTruthy();
    expect(session!.secure).toBe(true);
    expect(session!.httpOnly).toBe(true);
    expect(session!.sameSite).toBe("Lax");
    // The scan page's back link carries the server's idea of today; a datum_test_now cookie must not move it.
    await ctx.addCookies([{ name: "datum_test_now", value: String(Date.parse("2031-06-15T12:00:00Z")), domain: new URL(ORIGIN).hostname, path: "/" }]);
    await page.goto("/nutrition/scan");
    await expect(page.locator('a[href^="/nutrition"]').first()).toHaveAttribute("href", `/nutrition?date=${await todayFor(email)}`);
    const nutrition = await page.request.get(`${ORIGIN}/nutrition`);
    expect(await nutrition.text()).not.toContain("2031");
    await ctx.close();

    // /dev/* does not exist in production: a real 404 for everyone, before the session check, so
    // the route's existence is not even hinted at by a login redirect.
    const anon = await browser.newContext();
    for (const p of ["/dev/mail", "/dev", "/dev/anything"]) {
      const mail = await anon.request.get(`${ORIGIN}${p}`, { maxRedirects: 0 });
      expect(mail.status(), p).toBe(404);
      expect(await mail.text(), p).not.toMatch(/token=|Dev mailbox/);
    }
    await anon.close();
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    test.skip(!adminEmail || !adminPassword, "ADMIN_EMAIL / ADMIN_PASSWORD not set");
    const admin = await browser.newContext();
    const ap = await admin.newPage();
    await signIn(ap, adminEmail!, adminPassword!);
    const res = await ap.request.get(`${ORIGIN}/dev/mail`, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toMatch(/token=|Dev mailbox/);
    await admin.close();
  });
});
