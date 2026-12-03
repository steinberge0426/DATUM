/**
 * X-8: confirm-first sign-up. With mail really delivered (Resend + key) or SIGNUP_VERIFY_FIRST=1,
 * sign-up answers a new and a taken address with the same "Check your inbox" message and signs
 * nobody in, so the page cannot be used to test which addresses have accounts. The link in the
 * confirmation mail shows a Confirm button; confirming signs the new account in and leads to setup.
 *
 * Run against a server started with SIGNUP_VERIFY_FIRST=1, with the same variable set here:
 *   SIGNUP_VERIFY_FIRST=1 E2E_BASE_URL=http://localhost:3100 npx playwright test signup-verify-first
 */
import { test, expect } from "./fixtures";
import { PASSWORD, rows, uniqueEmail } from "./helpers";
import type { BrowserContext, Page } from "@playwright/test";

test.skip(process.env.SIGNUP_VERIFY_FIRST !== "1", "needs a server (and this run) with SIGNUP_VERIFY_FIRST=1");

async function submitSignup(page: Page, email: string, name: string) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /create account/i }).click();
  const status = page.getByRole("status").filter({ hasText: "Check your inbox" });
  await expect(status).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
  return (await status.innerText()).trim();
}

const sessionCookie = async (context: BrowserContext) => (await context.cookies()).find((c) => c.name === "datum_session");

test("a new and a taken address get the same answer and no session; the link confirms and signs in", async ({ page, context }) => {
  const email = uniqueEmail("verifyfirst");

  const fresh = await submitSignup(page, email, "Noor Haddad");
  expect(fresh).toBe(`Check your inbox: we sent ${email} a message with your next step.`);
  expect(await sessionCookie(context), "no session after signing up a new address").toBeUndefined();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);

  // The same address again is now a taken one: the very same words, still no session.
  const taken = await submitSignup(page, email, "Someone Else");
  expect(taken).toBe(fresh);
  expect(await sessionCookie(context), "no session after signing up a taken address").toBeUndefined();

  // One account; it got the confirmation link, the second attempt got the "you already have one" mail.
  const users = await rows<{ id: string; email_verified_at: number | null }>("select id, email_verified_at from users where email = ?", [email]);
  expect(users).toHaveLength(1);
  expect(users[0].email_verified_at).toBeNull();
  const mail = await rows<{ subject: string; text: string }>("select subject, text from mail_outbox where \"to\" = ? order by created_at", [email]);
  expect(mail.map((m) => m.subject)).toEqual(["Confirm your email for DATUM", "You already have a DATUM account"]);
  const token = /\/verify-email\?token=([^\s&]+)/.exec(mail[0].text)?.[1];
  expect(token, "confirmation link in the mail").toBeTruthy();

  // Opening the link changes nothing by itself; the Confirm button does.
  await page.goto(`/verify-email?token=${token}`);
  const confirm = page.getByRole("button", { name: "Confirm email" });
  await expect(confirm).toBeVisible();
  expect(await sessionCookie(context)).toBeUndefined();
  await confirm.click();
  await expect(page.getByRole("status")).toHaveText("Your email is confirmed.");
  expect(await sessionCookie(context), "confirming signs the new account in").toBeDefined();
  expect((await rows<{ v: number | null }>("select email_verified_at as v from users where email = ?", [email]))[0].v).not.toBeNull();

  await page.getByRole("link", { name: "Continue to DATUM" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
});
