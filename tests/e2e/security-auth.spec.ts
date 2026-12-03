/**
 * Authentication, sessions, tokens, rate limiting, CSRF and redirects.
 * Every context carries its own X-Forwarded-For so rate-limit buckets are per test.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { dbClient, rows, signIn, signUp, uniqueEmail, PASSWORD } from "./helpers";
import { api, bodyOf, callAction, FOREIGN_ORIGIN, newContext, ORIGIN, newActor } from "./security-support";

test.use({ trace: "off", screenshot: "off" }); // other suites clear test-results/artifacts mid-run; tracing would then throw ENOENT inside API calls
const SESSION_COOKIE = "datum_session";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function sessionCookie(ctx: BrowserContext) {
  const c = (await ctx.cookies(ORIGIN)).find((x) => x.name === SESSION_COOKIE);
  expect(c, "session cookie present").toBeTruthy();
  return c!;
}

/** A visible, non-empty alert/status box (the pages also mount empty live regions). */
const feedback = (page: Page) => page.locator('[role="alert"], [role="status"]').filter({ hasText: /\S/ }).first();

/**
 * Submits the login form and reads the Server Action's own response (flight payload) rather
 * than the re-rendered page, so a dev-overlay hiccup cannot hide the result.
 */
async function attemptLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle").catch(() => null); // let React hydrate so the submit goes through the action
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/login", { timeout: 20_000 }),
    page.getByRole("button", { name: /^sign in$/i }).click(),
  ]);
  const redirected = Boolean(res.headers()["x-action-redirect"]) || (res.status() >= 300 && res.status() < 400);
  let error = "";
  if ((res.headers()["content-type"] ?? "").includes("text/x-component")) {
    const text = await res.text().catch(() => "");
    const m = /"error":"((?:[^"\\]|\\.)*)"/.exec(text);
    if (m) error = JSON.parse(`"${m[1]}"`) as string;
  } else if (!redirected) {
    // progressive-enhancement submit (not hydrated): the error is in the rendered page
    await expect(feedback(page)).toBeVisible({ timeout: 15_000 });
    error = ((await feedback(page).textContent()) ?? "").trim();
  }
  if (redirected) await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15_000 }).catch(() => null);
  return { url: page.url(), error, redirected };
}

async function latestMail(to: string): Promise<{ subject: string; text: string } | null> {
  const r = await rows<{ subject: string; text: string }>('select subject, text from mail_outbox where "to" = ? order by created_at desc, rowid desc limit 1', [to.toLowerCase()]);
  return r[0] ?? null;
}

async function mailCount(to: string, subjectLike: string): Promise<number> {
  const r = await rows<{ n: number }>('select count(*) n from mail_outbox where "to" = ? and subject like ?', [to.toLowerCase(), `%${subjectLike}%`]);
  return Number(r[0].n);
}

const linkIn = (text: string, path: string) => new RegExp(`${ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(${path}\\?token=[A-Za-z0-9_-]+)`).exec(text)?.[1] ?? null;

/* ------------------------------------------------------------------ */
/* Credentials                                                         */
/* ------------------------------------------------------------------ */

test.describe("credentials", () => {
  test("wrong password and unknown email produce the same error and no session", async ({ browser }) => {
    const u = await newActor(browser, "cred");
    const probe = await newContext(browser);
    const a = await attemptLogin(probe.page, u.email, "definitely-wrong-pw");
    const b = await attemptLogin(probe.page, uniqueEmail("ghost"), "definitely-wrong-pw");
    expect(a.error).toBe("Email or password is incorrect.");
    expect(b.error).toBe(a.error);
    expect(a.url).toContain("/login");
    expect((await probe.ctx.cookies(ORIGIN)).find((c) => c.name === SESSION_COOKIE)).toBeUndefined();
    await probe.ctx.close();
    await u.ctx.close();
  });

  test("login is rate limited per client+email after 8 attempts in a 15 minute window", async ({ browser }) => {
    const u = await newActor(browser, "lock");
    const probe = await newContext(browser);
    let blockedAt = -1;
    for (let i = 1; i <= 9; i++) {
      const r = await attemptLogin(probe.page, u.email, "wrong-" + i);
      if (/too many attempts/i.test(r.error)) {
        blockedAt = i;
        expect(r.error).toMatch(/Try again in 1[45] minutes/);
        break;
      }
      expect(r.error).toBe("Email or password is incorrect.");
    }
    expect(blockedAt, "attempt number that got blocked").toBe(9);
    const key = `login:${probe.ip}:${u.email.toLowerCase()}`;
    const row = (await rows<{ count: number; window_start: number }>("select count, window_start from rate_limits where key = ?", [key]))[0];
    // The limiter counts in one atomic statement (X-14 follow-up), so the refused 9th try is counted
    // too; the window start does not move, so it never lengthens the lockout.
    expect(row.count).toBe(9);
    expect(Date.now() - Number(row.window_start)).toBeLessThan(5 * 60_000);
    // the correct password is refused as well while the window is open
    const ok = await attemptLogin(probe.page, u.email, u.password);
    expect(ok.error).toMatch(/too many attempts/i);
    expect(ok.url).toContain("/login");
    await probe.ctx.close();
    await u.ctx.close();
  });

  test("signup is rate limited per client after 5 accounts in an hour", async ({ browser }) => {
    const probe = await newContext(browser);
    for (let i = 0; i < 5; i++) {
      await signUp(probe.page, { email: uniqueEmail(`bulk${i}`) });
      await probe.ctx.clearCookies();
    }
    await probe.page.goto("/signup");
    await probe.page.getByLabel("Name").fill("Sixth");
    await probe.page.getByLabel("Email").fill(uniqueEmail("sixth"));
    await probe.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await probe.page.getByRole("button", { name: /create account/i }).click();
    await expect(probe.page.getByRole("alert").first()).toContainText(/too many sign-ups/i);
    expect(probe.page.url()).toContain("/signup");
    const row = (await rows<{ count: number }>("select count from rate_limits where key = ?", [`signup:${probe.ip}`]))[0];
    // The refused sixth try is counted as well (atomic limiter); the window start does not move.
    expect(row.count).toBe(6);
    await probe.ctx.close();
  });

  test("password reset requests are rate limited per client after 5 in an hour", async ({ browser }) => {
    const probe = await newContext(browser);
    const message = "If an account exists for that email, a reset link is on its way.";
    for (let i = 0; i < 6; i++) {
      await probe.page.goto("/forgot-password");
      await probe.page.getByLabel("Email").fill(uniqueEmail(`rst${i}`));
      await probe.page.getByRole("button", { name: /send reset link/i }).click();
      const status = feedback(probe.page);
      await expect(status).toBeVisible();
      const text = (await status.textContent()) ?? "";
      if (i < 5) expect(text, `request ${i + 1}`).toContain(message);
      else expect(text, "6th request").toMatch(/too many requests/i);
    }
    await probe.ctx.close();
  });

  test("password rules are enforced server-side (8..128 chars)", async ({ browser }) => {
    const probe = await newContext(browser);
    for (const [pw, msg] of [
      ["short7!", /at least 8 characters/i],
      ["x".repeat(129), /at most 128 characters/i],
    ] as const) {
      await probe.page.goto("/signup");
      await probe.page.getByLabel("Name").fill("Rules");
      await probe.page.getByLabel("Email").fill(uniqueEmail("rules"));
      // bypass the browser's own minLength/maxLength so the server rule is what we test
      await probe.page.evaluate(() => document.querySelectorAll("input[minlength],input[maxlength]").forEach((i) => (i.removeAttribute("minlength"), i.removeAttribute("maxlength"))));
      await probe.page.getByLabel("Password", { exact: true }).fill(pw);
      await probe.page.getByRole("button", { name: /create account/i }).click();
      await expect(probe.page.getByText(msg).first()).toBeVisible();
      expect(probe.page.url()).toContain("/signup");
    }
    await probe.ctx.close();
  });

  test("emails are case-insensitive: stored lower-case, login with any case, no duplicate account", async ({ browser }) => {
    const probe = await newContext(browser);
    const base = uniqueEmail("case");
    const mixed = base.replace(/^./, (c) => c.toUpperCase()).replace("@datum", "@Datum");
    await signUp(probe.page, { email: mixed });
    const u = await rows<{ email: string }>("select email from users where lower(email) = ?", [base.toLowerCase()]);
    expect(u).toHaveLength(1);
    expect(u[0].email).toBe(base.toLowerCase());
    await probe.ctx.clearCookies();
    await signIn(probe.page, base.toUpperCase(), PASSWORD);
    await probe.ctx.clearCookies();
    // second signup with a different casing must not create a second account
    await probe.page.goto("/signup");
    await probe.page.getByLabel("Name").fill("Dup");
    await probe.page.getByLabel("Email").fill(base.toUpperCase());
    await probe.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await probe.page.getByRole("button", { name: /create account/i }).click();
    // Since X-8 the page answers "check your inbox" instead of naming the clash; the row count is the proof.
    await expect(feedback(probe.page)).toHaveText(/check your inbox/i);
    expect(await rows("select id from users where lower(email) = ?", [base.toLowerCase()])).toHaveLength(1);
    await probe.ctx.close();
  });

  test("user enumeration: reset is silent and signup no longer says an account exists (X-8)", async ({ browser }) => {
    const u = await newActor(browser, "enum");
    const probe = await newContext(browser);
    const ask = async (email: string) => {
      await probe.page.goto("/forgot-password");
      await probe.page.getByLabel("Email").fill(email);
      await probe.page.getByRole("button", { name: /send reset link/i }).click();
      const status = feedback(probe.page);
      await expect(status).toBeVisible();
      return ((await status.textContent()) ?? "").trim();
    };
    const known = await ask(u.email);
    const unknown = await ask(uniqueEmail("nobody"));
    expect(known).toBe(unknown);
    // Signing up with a taken address: the page says "check your inbox", never "already exists";
    // no session is created; the mailbox owner gets a "you already have an account" mail instead.
    const mailsBefore = await mailCount(u.email, "already have");
    await probe.page.goto("/signup");
    await probe.page.getByLabel("Name").fill("Dup");
    await probe.page.getByLabel("Email").fill(u.email.toUpperCase());
    await probe.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await probe.page.getByRole("button", { name: /create account/i }).click();
    await expect(feedback(probe.page)).toHaveText(/check your inbox/i);
    await expect(probe.page.getByText(/already exists|already registered/i)).toHaveCount(0);
    expect(probe.page.url(), "stays on the signup page (no onboarding redirect)").toMatch(/\/signup/);
    expect((await probe.ctx.cookies(ORIGIN)).find((c) => c.name === SESSION_COOKIE), "no session for the impostor").toBeUndefined();
    await expect.poll(() => mailCount(u.email, "already have")).toBe(mailsBefore + 1);
    const mail = await latestMail(u.email);
    expect(mail?.text).toMatch(/\/login/);
    expect(mail?.text).toMatch(/\/forgot-password/);
    expect(mail?.text).not.toMatch(/token=/);
    expect((await rows<{ n: number }>("select count(*) n from users where email = ?", [u.email]))[0].n, "no duplicate account").toBe(1);
    // The mail is capped per address (3/h) so the form cannot be used to flood a mailbox.
    for (let i = 0; i < 3; i++) {
      await probe.page.goto("/signup");
      await probe.page.getByLabel("Name").fill("Dup");
      await probe.page.getByLabel("Email").fill(u.email);
      await probe.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await probe.page.getByRole("button", { name: /create account/i }).click();
      await expect(feedback(probe.page)).toHaveText(/check your inbox/i);
    }
    expect(await mailCount(u.email, "already have")).toBe(mailsBefore + 3);
    await probe.ctx.close();
    await u.ctx.close();
  });
});

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

test.describe("sessions", () => {
  test("session cookie flags and server-side storage", async ({ browser }) => {
    const u = await newActor(browser, "cookie");
    const c = await sessionCookie(u.ctx);
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("Lax");
    expect(c.path).toBe("/");
    // Secure is NODE_ENV-gated (src/server/auth/session.ts: secure: process.env.NODE_ENV === "production"); dev is http.
    expect(c.secure).toBe(false);
    expect(c.expires * 1000 - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000);
    // only the SHA-256 of the token is stored
    const s = await rows<{ id: string; user_id: string }>("select id, user_id from sessions where id = ?", [sha256(c.value)]);
    expect(s).toHaveLength(1);
    expect(s[0].user_id).toBe(u.id);
    expect(await rows("select id from sessions where id = ?", [c.value])).toHaveLength(0);
    await u.ctx.close();
  });

  test("an expired session is rejected even though the cookie is still present", async ({ browser }) => {
    const u = await newActor(browser, "expiry");
    const c = await sessionCookie(u.ctx);
    // The one deliberate DB write of the suite: expire our *own* session row.
    await dbClient().execute({ sql: "update sessions set expires_at = ? where id = ? and user_id = ?", args: [Date.now() - 60_000, sha256(c.value), u.id] });
    const res = await u.page.goto("/history");
    expect(res?.status()).toBeLessThan(400);
    await expect(u.page).toHaveURL(/\/login/);
    expect((await api(u.page, "GET", "/api/export")).status()).toBe(401);
    await u.ctx.close();
  });

  test("logout deletes the session server-side; the old cookie is dead", async ({ browser }) => {
    const u = await newActor(browser, "logout");
    const c = await sessionCookie(u.ctx);
    await u.page.goto("/settings");
    await u.page.getByRole("button", { name: /^sign out$/i }).click();
    await u.page.waitForURL(/\/login/);
    expect(await rows("select id from sessions where id = ?", [sha256(c.value)])).toHaveLength(0);
    const replay = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": u.ip } });
    await replay.addCookies([{ name: SESSION_COOKIE, value: c.value, domain: c.domain, path: "/" }]);
    const p = await replay.newPage();
    expect((await p.request.get("/api/export")).status()).toBe(401);
    await p.goto("/history");
    await expect(p).toHaveURL(/\/login/);
    await replay.close();
    await u.ctx.close();
  });

  test("sign out everywhere ends every session of the account", async ({ browser }) => {
    const u = await newActor(browser, "everywhere");
    const other = await newContext(browser);
    await signIn(other.page, u.email, u.password);
    expect(await rows("select id from sessions where user_id = ?", [u.id])).toHaveLength(2);
    await u.page.goto("/settings");
    await u.page.getByRole("button", { name: /sign out everywhere/i }).first().click();
    await u.page.getByRole("dialog").getByRole("button", { name: /sign out everywhere/i }).click();
    await u.page.waitForURL(/\/login/);
    expect(await rows("select id from sessions where user_id = ?", [u.id])).toHaveLength(0);
    expect((await other.page.request.get("/api/export")).status()).toBe(401);
    await other.ctx.close();
    await u.ctx.close();
  });
});

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

test.describe("tokens", () => {
  test("password reset: single-use, 1h expiry, new token voids the old, resets sign out all devices", async ({ browser }) => {
    const u = await newActor(browser, "reset");
    const oldCookie = await sessionCookie(u.ctx);
    const probe = await newContext(browser);
    const request = async () => {
      const had = await mailCount(u.email, "Reset");
      await probe.page.goto("/forgot-password");
      await probe.page.getByLabel("Email").fill(u.email);
      await probe.page.getByRole("button", { name: /send reset link/i }).click();
      await expect(feedback(probe.page)).toBeVisible();
      await expect.poll(() => mailCount(u.email, "Reset")).toBe(had + 1);
      const link = linkIn((await latestMail(u.email))!.text, "/reset-password");
      expect(link).toBeTruthy();
      return link!;
    };
    const first = await request();
    const second = await request();
    expect(second).not.toBe(first);
    // tokens are stored hashed with a 1h ttl; the first is voided by the second
    const tokens = await rows<{ used_at: number | null; expires_at: number; created_at: number }>("select used_at, expires_at, created_at from auth_tokens where user_id = ? and kind = 'reset_password' order by created_at", [u.id]);
    expect(tokens).toHaveLength(2);
    expect(tokens[0].used_at).not.toBeNull();
    expect(tokens[1].used_at).toBeNull();
    expect(Math.round((Number(tokens[1].expires_at) - Number(tokens[1].created_at)) / 60_000)).toBe(60);
    const rawFirst = decodeURIComponent(first.split("token=")[1]);
    expect(await rows("select id from auth_tokens where id = ?", [rawFirst])).toHaveLength(0); // raw token never stored

    // the voided link no longer works
    await probe.page.goto(first);
    await probe.page.getByLabel("New password", { exact: true }).fill("another strong pw 1");
    await probe.page.getByLabel("Confirm new password").fill("another strong pw 1");
    await probe.page.getByRole("button", { name: /set new password/i }).click();
    await expect(probe.page.getByText(/invalid or has expired/i)).toBeVisible();

    // the live link works once
    const newPw = "brand new password 9";
    await probe.page.goto(second);
    await probe.page.getByLabel("New password", { exact: true }).fill(newPw);
    await probe.page.getByLabel("Confirm new password").fill(newPw);
    await probe.page.getByRole("button", { name: /set new password/i }).click();
    await expect(probe.page.getByText(/password updated/i)).toBeVisible();
    await probe.page.goto(second);
    await probe.page.getByLabel("New password", { exact: true }).fill("third password 123");
    await probe.page.getByLabel("Confirm new password").fill("third password 123");
    await probe.page.getByRole("button", { name: /set new password/i }).click();
    await expect(probe.page.getByText(/invalid or has expired/i)).toBeVisible();

    // every session is gone, old password dead, new one works
    expect(await rows("select id from sessions where user_id = ?", [u.id])).toHaveLength(0);
    expect((await u.page.request.get("/api/export")).status()).toBe(401);
    void oldCookie;
    expect((await attemptLogin(probe.page, u.email, u.password)).error).toBe("Email or password is incorrect.");
    await signIn(probe.page, u.email, newPw);
    await probe.ctx.close();
    await u.ctx.close();
  });

  test("email verification link is single-use and only a POST consumes it (X-11)", async ({ browser }) => {
    const u = await newActor(browser, "verify");
    await expect.poll(async () => (await latestMail(u.email))?.subject ?? "").toMatch(/confirm/i);
    const link = linkIn((await latestMail(u.email))!.text, "/verify-email");
    expect(link).toBeTruthy();
    const verifiedAt = async () => (await rows<{ email_verified_at: number | null }>("select email_verified_at from users where id = ?", [u.id]))[0].email_verified_at;
    const tokenState = async () => (await rows<{ used_at: number | null }>("select used_at from auth_tokens where user_id = ? and kind = 'verify_email'", [u.id])).map((r) => r.used_at);
    expect(await verifiedAt()).toBeNull();
    // A link scanner / mail-client prefetch: GET twice (page and raw request). Nothing may change.
    await u.page.goto(link!);
    await expect(u.page.getByRole("button", { name: /confirm email/i })).toBeVisible();
    const scanner = await u.ctx.browser()!.newContext();
    expect((await scanner.request.get(`${ORIGIN}${link}`)).status()).toBe(200);
    await scanner.close();
    expect(await verifiedAt(), "GET must not confirm").toBeNull();
    expect(await tokenState(), "GET must not consume the token").toEqual([null]);
    // The person presses Confirm: the POST consumes the token.
    await u.page.getByRole("button", { name: /confirm email/i }).click();
    await expect(u.page.getByText(/your email is confirmed/i)).toBeVisible();
    expect(await verifiedAt()).not.toBeNull();
    expect((await tokenState())[0]).not.toBeNull();
    // Second use of the same link fails.
    await u.page.goto(link!);
    await u.page.getByRole("button", { name: /confirm email/i }).click();
    await expect(u.page.getByText(/invalid or has expired/i)).toBeVisible();
    // a garbage token is rejected too
    await u.page.goto("/verify-email?token=" + "A".repeat(43));
    await u.page.getByRole("button", { name: /confirm email/i }).click();
    await expect(u.page.getByText(/invalid or has expired/i)).toBeVisible();
    // and a link without a token says so
    await u.page.goto("/verify-email");
    await expect(u.page.getByText(/link is incomplete/i)).toBeVisible();
    await u.ctx.close();
  });

  test("changing the password signs out every other session", async ({ browser }) => {
    const u = await newActor(browser, "chpw");
    const other = await newContext(browser);
    await signIn(other.page, u.email, u.password);
    await u.page.goto("/settings");
    const next = "changed password 42";
    await u.page.getByRole("button", { name: /^change password$/i }).click();
    await u.page.getByLabel("Current password").fill(u.password);
    await u.page.getByLabel("New password", { exact: true }).fill(next);
    await u.page.getByLabel("Confirm new password").fill(next);
    await u.page.getByRole("button", { name: /save new password/i }).click();
    await expect(u.page.getByText(/password changed/i)).toBeVisible();
    const remaining = await rows("select id from sessions where user_id = ?", [u.id]);
    // Expect other devices to be signed out after a password change (see findings if this fails).
    expect(remaining.length, "sessions left after password change").toBe(1);
    expect((await other.page.request.get("/api/export")).status()).toBe(401);
    await other.ctx.close();
    await u.ctx.close();
  });
});

test.describe("reset buckets", () => {
  test("submitting bad reset tokens is throttled per client (20 / 15 min)", async ({ browser }) => {
    const probe = await newContext(browser);
    let blockedAt = -1;
    for (let i = 1; i <= 21; i++) {
      await probe.page.goto(`/reset-password?token=${"A".repeat(43)}`);
      await probe.page.getByLabel("New password", { exact: true }).fill("whatever password 1");
      await probe.page.getByLabel("Confirm new password").fill("whatever password 1");
      await probe.page.getByRole("button", { name: /set new password/i }).click();
      const text = ((await feedback(probe.page).textContent()) ?? "").trim();
      if (/too many attempts/i.test(text)) {
        blockedAt = i;
        break;
      }
      expect(text, `attempt ${i}`).toMatch(/invalid or has expired/i);
    }
    expect(blockedAt).toBe(21);
    const row = (await rows<{ count: number }>("select count from rate_limits where key = ?", [`reset-token:${probe.ip}`]))[0];
    // The refused 21st try is counted too (atomic limiter); blocking still starts at 21.
    expect(row.count).toBe(21);
    await probe.ctx.close();
  });

  test("reset requests for one address are capped at 3 per hour, silently", async ({ browser }) => {
    const u = await newActor(browser, "mailflood");
    const probe = await newContext(browser);
    const messages: string[] = [];
    for (let i = 0; i < 4; i++) {
      await probe.page.goto("/forgot-password");
      await probe.page.getByLabel("Email").fill(u.email);
      await probe.page.getByRole("button", { name: /send reset link/i }).click();
      await expect(feedback(probe.page)).toBeVisible();
      messages.push(((await feedback(probe.page).textContent()) ?? "").trim());
    }
    expect(new Set(messages).size, "identical message every time").toBe(1);
    expect(messages[0]).toContain("If an account exists for that email");
    await expect.poll(() => mailCount(u.email, "Reset")).toBe(3);
    await probe.page.waitForTimeout(500);
    expect(await mailCount(u.email, "Reset")).toBe(3);
    await probe.ctx.close();
    await u.ctx.close();
  });
});

/* ------------------------------------------------------------------ */
/* CSRF & redirects                                                    */
/* ------------------------------------------------------------------ */

test.describe("csrf", () => {
  test("mutating API calls need a same-origin Origin header", async ({ browser }) => {
    const u = await newActor(browser, "csrf");
    const wid = crypto.randomUUID();
    const cases: [string | null, number, string][] = [
      [null, 403, "csrf"],
      [FOREIGN_ORIGIN, 403, "csrf"],
      ["null", 403, "csrf"],
      ["http://localhost:3001", 403, "csrf"],
      ["https://localhost:3000.evil.example", 403, "csrf"],
    ];
    for (const [origin, status, code] of cases) {
      const r = await bodyOf(await api(u.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: wid }, origin }));
      expect(r.status, String(origin)).toBe(status);
      expect(r.json?.code, String(origin)).toBe(code);
    }
    expect(await rows("select id from workouts where id = ?", [wid])).toHaveLength(0);
    // the same request with the right Origin is accepted; GET never needs one
    expect((await api(u.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: wid } })).status()).toBe(200);
    expect((await api(u.page, "GET", `/api/workouts/${wid}`, { origin: null })).status()).toBe(200);
    expect((await api(u.page, "POST", "/api/sync", { json: { ops: [] }, origin: FOREIGN_ORIGIN })).status()).toBe(403);
    expect((await api(u.page, "POST", "/api/uploads", { origin: FOREIGN_ORIGIN, multipart: { purpose: "avatar", file: { name: "a.png", mimeType: "image/png", buffer: Buffer.alloc(20) } } })).status()).toBe(403);
    // CSRF is checked before auth: an anonymous cross-site POST is also refused
    const anon = await browser.newContext();
    const r = await anon.request.post(`${ORIGIN}/api/sync`, { data: { ops: [] }, headers: { origin: FOREIGN_ORIGIN } });
    expect([401, 403]).toContain(r.status());
    await anon.close();
    await u.ctx.close();
  });

  test("server actions from a foreign origin are refused and change nothing", async ({ browser }) => {
    const u = await newActor(browser, "csrfaction");
    await u.page.goto("/body");
    await u.page.locator('input[name="weight"]').fill("77");
    await u.page.getByRole("button", { name: /save weigh-in/i }).click();
    await expect.poll(async () => (await rows("select id from body_metrics where user_id = ? and deleted_at is null", [u.id])).length).toBe(1);
    const entry = (await rows<{ id: string }>("select id from body_metrics where user_id = ?", [u.id]))[0];
    const r = await callAction(u.page, "src/app/(app)/body/actions.ts", "deleteBodyEntryAction", [entry.id], { origin: FOREIGN_ORIGIN });
    expect(r.status, r.text.slice(0, 200)).toBeGreaterThanOrEqual(400);
    const still = await rows<{ deleted_at: number | null }>("select deleted_at from body_metrics where id = ?", [entry.id]);
    expect(still[0].deleted_at).toBeNull();
    // same call, same origin: works
    const ok = await callAction(u.page, "src/app/(app)/body/actions.ts", "deleteBodyEntryAction", [entry.id]);
    expect(ok.status).toBe(200);
    expect((await rows<{ deleted_at: number | null }>("select deleted_at from body_metrics where id = ?", [entry.id]))[0].deleted_at).not.toBeNull();
    await u.ctx.close();
  });

  test("login ?next= never redirects off-site", async ({ browser }) => {
    const u = await newActor(browser, "next");
    // One fresh client (own X-Forwarded-For) per attempt so the per-client login bucket never trips.
    const loginWithNext = async (next: string) => {
      const c = await newContext(browser);
      try {
        const target = `/login?next=${next.startsWith("%") ? next : encodeURIComponent(next)}`;
        await c.page.goto(target);
        await c.page.waitForLoadState("networkidle").catch(() => null);
        await c.page.getByLabel("Email").fill(u.email);
        await c.page.getByLabel("Password", { exact: true }).fill(u.password);
        await c.page.getByRole("button", { name: /^sign in$/i }).click();
        await c.page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 });
        await c.page.waitForLoadState("load").catch(() => null);
        return new URL(c.page.url());
      } finally {
        await c.ctx.close();
      }
    };
    const bad = ["//evil.example", "/\\evil.example", "https://evil.example/x", "/\t/evil.example", "/\n/evil.example", "/\r\n/evil.example", "javascript:alert(1)", "%2F%2Fevil.example", "/%09/evil.example", "/.//evil.example", "/..//evil.example", "/%2e//evil.example", "/a/..//evil.example"];
    for (const next of bad) {
      // A navigation to an unresolvable host (ERR_NAME_NOT_RESOLVED) is itself proof of an off-site redirect.
      const landed = await loginWithNext(next).catch((e: Error) => new Error(`next=${JSON.stringify(next)} left the origin: ${e.message.split("\n")[0]}`));
      if (landed instanceof Error) throw landed;
      expect(landed.origin, `next=${JSON.stringify(next)}`).toBe(ORIGIN);
    }
    // and a legitimate relative target still works
    const ok = await loginWithNext("/history");
    expect(ok.pathname).toBe("/history");
    await u.ctx.close();
  });
});

/* ------------------------------------------------------------------ */
/* Client-controlled rate-limit key                                     */
/* ------------------------------------------------------------------ */

test("rate-limit buckets follow the X-Forwarded-For header (finding: client-controlled key)", async ({ browser }) => {
  const u = await newActor(browser, "xff");
  const email = u.email;
  // the same attacker rotating the header gets a fresh bucket each time
  for (const ip of ["198.51.100.1", "198.51.100.2"]) {
    const c = await newContext(browser, ip);
    await attemptLogin(c.page, email, "wrong");
    const row = await rows<{ count: number }>("select count from rate_limits where key = ?", [`login:${ip}:${email.toLowerCase()}`]);
    expect(row[0]?.count).toBe(1);
    await c.ctx.close();
  }
  // a multi-hop header: only the proxy-appended (rightmost) address should be trusted
  const multi = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.3, 198.51.100.4" } });
  const p = await multi.newPage();
  await attemptLogin(p, email, "wrong");
  const left = await rows("select count from rate_limits where key = ?", [`login:198.51.100.3:${email.toLowerCase()}`]);
  const right = await rows("select count from rate_limits where key = ?", [`login:198.51.100.4:${email.toLowerCase()}`]);
  expect(left, "leftmost (client-supplied) hop must not be the key").toHaveLength(0);
  expect(right, "rightmost (proxy-appended) hop is the key").toHaveLength(1);
  await multi.close();
  await u.ctx.close();
});

test("login is also throttled per account regardless of the client address", async ({ browser }) => {
  // Up to 25 fresh contexts, each loading /login and waiting for hydration: ~3–4 s apiece on the dev server.
  test.setTimeout(240_000);
  const u = await newActor(browser, "peracct");
  let blocked = "";
  for (let i = 0; i < 25 && !blocked; i++) {
    const c = await newContext(browser, `198.51.100.${100 + i}`);
    const r = await attemptLogin(c.page, u.email, "wrong");
    if (/too many attempts/i.test(r.error)) blocked = r.error;
    await c.ctx.close();
  }
  expect(blocked, "a per-account bucket must eventually block header-rotating attackers").toMatch(/too many attempts/i);
  await u.ctx.close();
});
