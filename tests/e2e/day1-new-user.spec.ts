/**
 * Day 1 (Monday 5 Jan 2026): a new lifter registers, confirms their email, signs out and
 * back in, answers onboarding, browses the library, reads a program's schedule, enrols and
 * sees the right session on the dashboard. Everything must survive a reload and show up in
 * profile / settings and in the database.
 */
import { test, expect } from "./fixtures";
import { rows, signIn, signOut, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { enroll, onboard } from "./flows";

test.setTimeout(180_000);

test("register, confirm email, onboard, pick a program and see today's session", async ({ page, clock }) => {
  const email = uniqueEmail("day1");
  const name = "Mia Stone";

  await test.step("register and land on onboarding", async () => {
    await signUp(page, { email, name });
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/training for, Mia/i);
  });

  await test.step("the verification mail is in the outbox and its link confirms the address", async () => {
    // The dev mailbox page is admins-only since X-10 (it lists live tokens), so read the outbox table.
    const [sent] = await rows<{ text: string }>('select text from mail_outbox where "to" = ? and subject like ? order by created_at desc, rowid desc limit 1', [email.toLowerCase(), "Confirm your email%"]);
    expect(sent, "verification mail in the outbox").toBeTruthy();
    const link = /https?:\/\/\S+\/verify-email\?token=[^\s]+/.exec(sent.text)?.[0];
    expect(link, "verification link present in mail body").toBeTruthy();
    // Opening the link shows a Confirm button; only pressing it consumes the token (X-11), so a
    // mail scanner that prefetches the URL cannot use the link up.
    await page.goto(link!.replace(/^https?:\/\/[^/]+/, ""));
    await expect(page.getByRole("button", { name: /confirm email/i })).toBeVisible();
    const [pending] = await rows<{ email_verified_at: number | null }>("select email_verified_at from users where email = ?", [email]);
    expect(pending.email_verified_at, "opening the link alone does not confirm").toBeNull();
    await page.getByRole("button", { name: /confirm email/i }).click();
    await expect(page.getByRole("status")).toHaveText(/your email is confirmed/i);
    const [u] = await rows<{ email_verified_at: number | null }>("select email_verified_at from users where email = ?", [email]);
    expect(u.email_verified_at, "email_verified_at set").not.toBeNull();
    // Using the same link twice must not succeed silently.
    await page.goto(link!.replace(/^https?:\/\/[^/]+/, ""));
    await page.getByRole("button", { name: /confirm email/i }).click();
    await expect(page.getByRole("status")).toHaveText(/invalid or has expired/i);
  });

  await test.step("sign out and sign back in", async () => {
    await signOut(page);
    await expect(page).toHaveURL(/\/login/);
    await signIn(page, email);
    // Not onboarded yet: home sends the user to onboarding.
    await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 });
  });

  await test.step("complete onboarding (metric, 82.5 kg, 180 cm)", async () => {
    await onboard(page, { goal: /get stronger/i, level: /beginner/i, days: 3, location: /home gym/i, units: "metric", bodyweight: "82.5", height: "180" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/your best match/i);
    await expect(page.getByRole("button", { name: /^Start / }).first()).toBeVisible();
    const [p] = await rows<{ goal: string; experience: string; days_per_week: number; location: string; height_cm: number; onboarded_at: number | null; equipment: string }>(
      "select goal, experience, days_per_week, location, height_cm, onboarded_at, equipment from profiles where user_id = (select id from users where email = ?)",
      [email],
    );
    expect(p).toMatchObject({ goal: "get_stronger", experience: "beginner", days_per_week: 3, location: "home_gym", height_cm: 180 });
    expect(p.onboarded_at).not.toBeNull();
    expect(JSON.parse(p.equipment)).toEqual(expect.arrayContaining(["barbell", "dumbbell", "bench"]));
    const [s] = await rows<{ units: string }>("select units from user_settings where user_id = (select id from users where email = ?)", [email]);
    expect(s.units).toBe("metric");
    const bw = await rows<{ date: string; weight_kg: number }>("select date, weight_kg from body_metrics where user_id = (select id from users where email = ?) and deleted_at is null", [email]);
    expect(bw).toEqual([{ date: "2026-01-05", weight_kg: 82.5 }]);
  });

  await test.step("browse the library and open First Barbell", async () => {
    await page.goto("/programs");
    await expect(page.getByRole("heading", { level: 1, name: "Programs" })).toBeVisible();
    await expect(page.getByRole("link", { name: /First Barbell/ })).toBeVisible();
    await expect.poll(() => page.locator("main li a[href^='/programs/']").count()).toBeGreaterThanOrEqual(5);
    // Drafts never show in the library.
    await expect(page.getByRole("link", { name: /Summer Block/ })).toHaveCount(0);
    await page.getByRole("link", { name: /First Barbell/ }).click();
    await expect(page).toHaveURL(/\/programs\/first-barbell$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("First Barbell");
    await expect(page.getByText(/^12 weeks, 3 days a week\. For beginners who want to get stronger\.$/)).toBeVisible();
  });

  await test.step("read the week 1 schedule", async () => {
    await page.getByRole("link", { name: /^Week 1,/ }).click();
    await expect(page).toHaveURL(/week=1/);
    const week = page.locator("#week-1");
    await expect(week.getByRole("heading", { level: 3, name: "Day A — Squat & Bench" }).first()).toBeVisible();
    await expect(week.getByRole("heading", { level: 3, name: "Day B — Squat & Press" })).toBeVisible();
    await expect(week.getByRole("link", { name: "Back Squat" }).first()).toBeVisible();
    await expect(week.getByRole("link", { name: "Barbell Bench Press" }).first()).toBeVisible();
    await expect(week.getByText("3 × 5").first()).toBeVisible();
  });

  await test.step("enrol with the default Mon / Wed / Fri days starting today", async () => {
    const aside = page.getByRole("complementary");
    await expect(aside.getByRole("button", { name: "Monday", pressed: true })).toBeVisible();
    await expect(aside.getByRole("button", { name: "Wednesday", pressed: true })).toBeVisible();
    await expect(aside.getByRole("button", { name: "Friday", pressed: true })).toBeVisible();
    await expect(aside.getByRole("textbox", { name: "Start date" })).toHaveValue("2026-01-05");
    await enroll(page, "first-barbell");
    const userId = await userIdByEmail(email);
    const enr = await rows<{ start_date: string; training_weekdays: string; status: string }>("select start_date, training_weekdays, status from program_enrollments where user_id = ?", [userId]);
    expect(enr).toEqual([{ start_date: "2026-01-05", training_weekdays: "[1,3,5]", status: "active" }]);
  });

  const expectDashboard = async () => {
    const main = page.locator("main");
    await expect(main.getByText("Monday", { exact: false }).first()).toBeVisible();
    await expect(main.getByRole("region", { name: "Today", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(/Day A\s*Squat & Bench/);
    await expect(main.getByText(/Week 1 of 12, day 1\./)).toBeVisible();
    await expect(main.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Monday: Day A — Squat & Bench, Today/ })).toBeVisible();
    await expect(main.getByRole("list", { name: "This week" }).getByRole("listitem", { name: /Wednesday: Day B — Squat & Press, Next/ })).toBeVisible();
    await expect(main.getByRole("region", { name: "Exercises today" }).getByRole("link", { name: "Back Squat" })).toBeVisible();
    await expect(main.getByText(/0 of 36 workouts done\. You are in week 1 of 12\./)).toBeVisible();
    await expect(main.getByRole("button", { name: "Start workout" })).toBeVisible();
  };

  await test.step("the dashboard shows the first session", expectDashboard);

  await test.step("a reload keeps everything", async () => {
    await page.reload();
    await expectDashboard();
    expect(clock.date).toBe("2026-01-05");
  });

  await test.step("profile and settings show the saved values", async () => {
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    const facts = page.locator("dl").first();
    for (const [k, v] of [
      ["Goal", "Get stronger"],
      ["Experience", "Beginner"],
      ["Days per week", "3"],
      ["Where you train", "Home gym"],
      ["Bodyweight", "82.5 kg"],
      ["Height", "180 cm"],
    ]) {
      await expect(facts.locator("div").filter({ has: page.getByText(k, { exact: true }) }).locator("dd")).toHaveText(v);
    }
    await expect(page.getByRole("link", { name: /Current program First Barbell/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Metric (kg, cm)" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("checkbox", { name: "Barbell" })).toBeChecked();

    await page.goto("/settings");
    await expect(page.getByRole("tab", { name: "Metric (kg)" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Monday" })).toHaveAttribute("aria-selected", "true");
  });
});
