/**
 * S-38: a value the server refuses is not left on screen under the wrong message. The sync request
 * is rewritten in flight to carry 5,000 reps (the field itself caps at 1,000, E-14), the server
 * answers `rejected: [{ reason: "invalid" }]`, and the set goes back to its saved value with a
 * "Not saved" status whose accessible text is the server's reason. The next edit saves normally.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { signUp, uniqueEmail } from "./helpers";
import { dbSets, enroll, fillSet, onboard, repsInput, startTodaysWorkout, typeValue } from "./flows";

test.setTimeout(240_000);

const BENCH = "Barbell Bench Press";

test("a refused set value reverts to the saved value with the server's reason (S-38)", async ({ page, health }, testInfo) => {
  await signUp(page, { email: uniqueEmail("refusal"), name: "Ari Lund" });
  await onboard(page, { goal: /build muscle/i, level: /intermediate/i, days: 6, location: /commercial gym/i, units: "metric" });
  await enroll(page, "push-pull-legs");
  const workoutId = await startTodaysWorkout(page, BENCH);
  const set1 = async () => (await dbSets(workoutId, "barbell-bench-press")).filter((s) => s.set_type !== "warmup")[0];

  // An unticked set: its fields stay editable (a ticked set shows its values instead).
  await fillSet(page, BENCH, 1, { weight: "60", reps: "8" });
  await expect.poll(async () => (await set1())?.reps, { timeout: 15_000 }).toBe(8);

  // Rewrite the next sync batch: every set edit asks for 5,000 reps.
  let rewritten = 0;
  await page.route("**/api/sync", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { ops: { type: string; set?: { reps: number | null } }[] };
    for (const op of body.ops) if (op.type === "set.upsert" && op.set) op.set.reps = 5000;
    rewritten++;
    await route.continue({ postData: JSON.stringify(body) });
  });
  health.pause();
  const reps = repsInput(page, BENCH, 1);
  await typeValue(reps, "9");
  const status = page.getByRole("button", { name: /Not saved/ });
  await expect(status).toBeVisible({ timeout: 15_000 });
  await expect(status).toContainText("Not saved");
  await expect(status).toHaveAccessibleName(/Reps must be .*The saved value is back on screen\./);
  await expect(page.getByText("exercise no longer exists")).toHaveCount(0);
  await expect(reps).toHaveValue("8");
  expect((await set1())?.reps).toBe(8);
  expect(rewritten).toBeGreaterThan(0);
  await page.unroute("**/api/sync");
  health.resume();

  // The next honest edit saves and the status clears.
  await typeValue(reps, "10");
  await expect.poll(async () => (await set1())?.reps, { timeout: 15_000 }).toBe(10);
  await expect(page.getByRole("button", { name: /Not saved/ })).toHaveCount(0);

  await expectHealthy(health, testInfo, "sync-refusal");
});
