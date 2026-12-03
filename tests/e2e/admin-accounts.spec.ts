/**
 * Admin Accounts page: an admin sees everyone who signed up (newest first, searchable); an ordinary
 * member gets the not-found page and no Accounts link; a coach (content editor) gets it too, because the list
 * holds email addresses. The admin can switch members and coaches (not admins, not themselves). Screenshots at the test's viewport go to test-results/admin-accounts/.
 */
import { test, expect } from "./fixtures";
import path from "node:path";
import { rows, signIn, signUp, uniqueEmail, userIdByEmail } from "./helpers";

test.setTimeout(180_000);

/** Each extra browser context signs in from its own address, like the fixture does for the main page. */
const ownAddress = () => ({ "x-forwarded-for": `10.88.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}` });

test("admins see every account; members and coaches are refused", async ({ page, browser }, testInfo) => {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  test.skip(!adminEmail || !adminPassword, "ADMIN_EMAIL / ADMIN_PASSWORD not set");

  // A fresh member signs up; they must show up first in the admin's list.
  const memberEmail = uniqueEmail("accounts");
  await signUp(page, { email: memberEmail, name: "Accounts Check" });
  // Like every admin page, the refusal is the not-found page streamed into the shell (the security
  // spec's standard): no account data, no admin heading, no search form.
  const refused = async (p: typeof page, url: string) => {
    await p.goto(url);
    await expect(p.getByText("Page not found"), url).toBeVisible({ timeout: 15_000 });
    await expect(p.getByRole("heading", { name: "Accounts" }), url).toHaveCount(0);
    await expect(p.getByRole("searchbox", { name: "Search accounts" }), url).toHaveCount(0);
    await expect(p.getByText("@datum.test"), url).toHaveCount(0);
  };
  for (const url of ["/admin/accounts", "/admin/accounts?q=a"]) await refused(page, url);

  // A coach: may edit content, may not read the account list.
  const coachEmail = uniqueEmail("coach");
  const coachCtx = await browser.newContext({ ...testInfo.project.use, extraHTTPHeaders: ownAddress() });
  const coach = await coachCtx.newPage();
  await signUp(coach, { email: coachEmail, name: "Coach Check" });
  await rows("update users set role = 'coach' where id = ?", [await userIdByEmail(coachEmail)]);
  await refused(coach, "/admin/accounts");
  await coach.goto("/admin");
  await expect(coach.getByRole("navigation", { name: "Admin sections" })).toBeVisible();
  await expect(coach.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Accounts" })).toHaveCount(0);
  await coachCtx.close();

  // The admin.
  const adminCtx = await browser.newContext({ ...testInfo.project.use, extraHTTPHeaders: ownAddress() });
  const admin = await adminCtx.newPage();
  await signIn(admin, adminEmail!, adminPassword!);
  await admin.goto("/admin");
  await admin.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Accounts" }).click();
  await expect(admin).toHaveURL(/\/admin\/accounts$/);
  await expect(admin.getByRole("heading", { level: 1, name: "Accounts" })).toBeVisible();
  const list = admin.getByRole("region", { name: "Accounts" }).or(admin.locator('[aria-label="Accounts"]'));
  // Newest first: the coach signed up after the member.
  // Earlier runs leave accounts with the same names in the database, so every check is scoped to
  // this run's rows (by position, then by email).
  const items = list.getByRole("listitem");
  await expect(items.nth(0)).toContainText("Coach Check");
  await expect(items.nth(0)).toContainText(coachEmail);
  await expect(items.nth(0).getByRole("combobox", { name: "Role for Coach Check" })).toHaveValue("coach");
  await expect(items.nth(1)).toContainText("Accounts Check");
  await expect(items.nth(1)).toContainText(memberEmail);
  await expect(items.nth(1).getByRole("combobox", { name: "Role for Accounts Check" })).toHaveValue("user");
  const memberRole = items.filter({ hasText: memberEmail }).getByRole("combobox", { name: "Role for Accounts Check" });
  const dir = path.resolve("test-results/admin-accounts");
  await admin.screenshot({ path: path.join(dir, `${testInfo.project.name}-list.png`), fullPage: true });

  // Search by email.
  await admin.getByRole("searchbox", { name: "Search accounts" }).fill(memberEmail);
  await admin.getByRole("button", { name: "Search" }).click();
  await expect(admin).toHaveURL(/q=/);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(admin.getByText(/1 account, 0 with a confirmed email, filtered/)).toBeVisible();
  await admin.getByRole("searchbox", { name: "Search accounts" }).fill("no-such-person-xyz");
  await admin.getByRole("button", { name: "Search" }).click();
  await expect(admin.getByText("No accounts match")).toBeVisible();

  // Role changes: the admin makes the member a coach. It sticks after a reload and the member can
  // open Admin straight away (the role is read on every request). Their own row has no picker.
  await admin.goto("/admin/accounts");
  await memberRole.selectOption("coach");
  await expect(admin.getByText("Accounts Check is now a coach.")).toBeVisible();
  await admin.reload();
  await expect(memberRole).toHaveValue("coach");
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Admin sections" })).toBeVisible();
  await memberRole.selectOption("user");
  await expect(admin.getByText("Accounts Check is now a member.")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("Page not found")).toBeVisible({ timeout: 15_000 });
  await admin.goto(`/admin/accounts?q=${encodeURIComponent(adminEmail!)}`);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("combobox")).toHaveCount(0);
  await expect(list.getByText("Admin", { exact: true })).toBeVisible();

  // The overview's Accounts tile links here for an admin.
  await admin.goto("/admin");
  await admin.getByRole("link", { name: /Accounts/ }).filter({ hasText: "In total" }).click();
  await expect(admin).toHaveURL(/\/admin\/accounts$/);
  await adminCtx.close();
});
