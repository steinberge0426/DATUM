/**
 * Section 5 of the brief, through the UI, on the new workout mode (Push Pull Legs, Push A):
 * set logging edge cases (add, remove, uncomplete, decimals, zero, empty, huge, invalid, notes,
 * effort), exercise management (history sheet, replace with and without logged sets, skip and
 * unskip, reorder, a custom exercise added to the session), the rest timer (start, ±30, pause,
 * resume, background, over, skip, reload) and completion (incomplete sets, finish twice, an
 * empty workout, discard). The database is checked after every change.
 */
import { test, expect, expectHealthy } from "./fixtures";
import { rows, signUp, uniqueEmail, userIdByEmail } from "./helpers";
import { completeButton, completedButton, completeSet, dbSets, dbWorkout, dbWorkoutsForUser, enroll, exerciseCard, fillSet, goToExercise, logSet, onboard, repsInput, restTimer, setsList, skipRest, startTodaysWorkout, typeValue, waitForWorkoutMode, weightInput } from "./flows";

test.setTimeout(480_000);

const BENCH = "Barbell Bench Press";
const INCLINE = "Incline Dumbbell Press";
const LATERAL = "Cable Lateral Raise";
const CUSTOM = "Belt squat (Gym 80)";

test("set logging, exercise management, rest timer and completion edge cases", async ({ page, clock, health }, testInfo) => {
  const email = uniqueEmail("engine");
  await signUp(page, { email, name: "Sam Okafor" });
  await onboard(page, { goal: /build muscle/i, level: /intermediate/i, days: 6, location: /commercial gym/i, units: "metric" });
  await enroll(page, "push-pull-legs");
  const userId = await userIdByEmail(email);
  const workoutId = await startTodaysWorkout(page, BENCH);
  const benchRows = () => dbSets(workoutId, "barbell-bench-press");

  await test.step("complete, uncomplete, add a set, remove a set", async () => {
    await fillSet(page, BENCH, 1, { weight: "60", reps: "8" });
    await completeSet(page, BENCH, 1);
    await expect.poll(async () => (await benchRows()).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(1);
    await completedButton(page, BENCH, 1).click();
    await expect(completeButton(page, BENCH, 1)).toBeVisible();
    await expect(weightInput(page, BENCH, 1, "kg")).toHaveValue("60");
    await expect.poll(async () => (await benchRows()).filter((s) => s.is_completed).length, { timeout: 15_000 }).toBe(0);
    await exerciseCard(page, BENCH).getByRole("button", { name: "Add set" }).click();
    await expect(weightInput(page, BENCH, 4, "kg")).toHaveValue("60");
    await expect(repsInput(page, BENCH, 4)).toHaveValue("8");
    await expect.poll(async () => (await benchRows()).length, { timeout: 15_000 }).toBe(6);
    await setsList(page, BENCH).getByRole("button", { name: "Set 4 options" }).click();
    await page.getByRole("dialog", { name: "Set options" }).getByRole("button", { name: "Delete set" }).click();
    await expect(completeButton(page, BENCH, 4)).toHaveCount(0);
    await expect.poll(async () => (await benchRows()).length, { timeout: 15_000 }).toBe(5);
    // Also from the exercise menu.
    await exerciseCard(page, BENCH).getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: BENCH }).getByRole("button", { name: "Add a set" }).click();
    await expect(completeButton(page, BENCH, 4)).toBeVisible();
    await setsList(page, BENCH).getByRole("button", { name: "Set 4 options" }).click();
    await page.getByRole("dialog", { name: "Set options" }).getByRole("button", { name: "Delete set" }).click();
    await expect.poll(async () => (await benchRows()).length, { timeout: 15_000 }).toBe(5);
  });

  await test.step("decimals, commas, zero, empty, invalid, negative and huge values", async () => {
    const w = weightInput(page, BENCH, 2, "kg");
    const r = repsInput(page, BENCH, 2);
    await typeValue(w, "62,5");
    await expect(w).toHaveValue("62.5");
    await typeValue(w, "62.253");
    await expect(w).toHaveValue("62.25"); // two decimals kept; the display rounds to 0.25 kg plate steps
    await typeValue(w, "abc");
    await expect(w).toHaveValue("62.25"); // invalid input is dropped, the last value stays
    await typeValue(w, "-5");
    await expect(w).toHaveValue("62.25");
    await typeValue(r, "12.7");
    await expect(r).toHaveValue("13"); // reps are whole numbers
    await typeValue(r, "0");
    await expect(r).toHaveValue("0");
    await completeButton(page, BENCH, 2).click();
    await expect(page.getByText("Enter reps first")).toBeVisible(); // zero reps cannot be logged
    await expect(completeButton(page, BENCH, 2)).toBeVisible();
    await typeValue(r, "");
    await expect(r).toHaveValue("");
    await completeButton(page, BENCH, 2).click();
    await expect(completeButton(page, BENCH, 2)).toBeVisible();
    // A huge load is capped at what the server keeps (1,000 kg) instead of shrinking on the next reload.
    await typeValue(w, "100000");
    await expect(w).toHaveValue("1000");
    await typeValue(r, "9");
    await expect.poll(async () => (await benchRows())[3]?.weight_kg, { timeout: 15_000 }).toBe(1000);
    await typeValue(w, "0");
    await expect(w).toHaveValue("0");
    await typeValue(w, "62.5");
    await typeValue(r, "8");
    await expect.poll(async () => [(await benchRows())[3]?.weight_kg, (await benchRows())[3]?.reps], { timeout: 15_000 }).toEqual([62.5, 8]);
    // An empty weight with reps logs as a bodyweight-style set and shows a dash.
    await typeValue(weightInput(page, BENCH, 3, "kg"), "");
    await typeValue(repsInput(page, BENCH, 3), "10");
    await completeSet(page, BENCH, 3);
    await expect.poll(async () => (await benchRows())[4], { timeout: 15_000 }).toMatchObject({ weight_kg: null, reps: 10, is_completed: 1 });
    await completedButton(page, BENCH, 3).click();
    await expect(completeButton(page, BENCH, 3)).toBeVisible();
  });

  await test.step("effort (left in tank), a set note, an exercise note and a workout note", async () => {
    await logSet(page, BENCH, 1, { rir: "0" });
    await expect.poll(async () => (await benchRows())[2]?.rir, { timeout: 15_000 }).toBe(0);
    await setsList(page, BENCH).getByRole("radio", { name: "4+" }).click();
    await expect.poll(async () => (await benchRows())[2]?.rir, { timeout: 15_000 }).toBe(4);
    await setsList(page, BENCH).getByRole("button", { name: "Set 1 options" }).click();
    const menu = page.getByRole("dialog", { name: "Set options" });
    await menu.getByRole("textbox", { name: "Set note" }).fill("Paused reps");
    await menu.getByRole("button", { name: "Done" }).click();
    await expect(setsList(page, BENCH).getByText("Note: Paused reps")).toBeVisible();
    await expect.poll(async () => (await benchRows())[2]?.note, { timeout: 15_000 }).toBe("Paused reps");
    await exerciseCard(page, BENCH).getByRole("button", { name: "Add note" }).click();
    const note = page.getByRole("textbox", { name: `Notes for ${BENCH}` });
    await note.fill("Grip one finger wider");
    await note.blur();
    await expect.poll(async () => (await rows<{ notes: string | null }>("select we.notes from workout_exercises we join exercises e on e.id = we.exercise_id where we.workout_id = ? and e.slug = 'barbell-bench-press'", [workoutId]))[0]?.notes, { timeout: 15_000 }).toBe("Grip one finger wider");
    await page.getByRole("button", { name: "Add a note to this workout" }).click();
    const wn = page.getByRole("textbox", { name: "Workout notes" });
    await wn.fill("Slept badly");
    await wn.blur();
    await expect.poll(async () => (await dbWorkout(workoutId)).notes, { timeout: 15_000 }).toBe("Slept badly");
  });

  await test.step("the history sheet of a lift met for the first time", async () => {
    await goToExercise(page, INCLINE);
    await exerciseCard(page, INCLINE).getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: INCLINE }).getByRole("button", { name: `${INCLINE} history` }).click();
    const hist = page.getByRole("dialog", { name: `${INCLINE} history` });
    await expect(hist.getByText(/no history yet/i)).toBeVisible();
    await hist.getByRole("button", { name: "Close" }).click();
  });

  await test.step("replace an exercise with nothing logged: a swap for today only", async () => {
    await exerciseCard(page, INCLINE).getByRole("button", { name: `Substitute ${INCLINE}` }).click();
    const sheet = page.getByRole("dialog", { name: `Substitute ${INCLINE}` });
    await expect(sheet).toContainText("Keeps the session's intent. Your program is not changed.");
    const first = sheet.getByRole("list").getByRole("button").first();
    const subName = (await first.locator("span span").first().textContent())!.trim();
    await first.click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText(`Swapped to ${subName}`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: subName })).toBeVisible();
    await expect(page.getByText(`Substituted for ${INCLINE}`)).toBeVisible();
    await expect(page.getByText("Exercise 2 of 5")).toBeVisible();
    const we = await rows<{ slug: string; original: string | null }>(
      `select e.slug, o.slug as original from workout_exercises we join exercises e on e.id = we.exercise_id left join exercises o on o.id = we.original_exercise_id
        where we.workout_id = ? and we.deleted_at is null order by we.position`,
      [workoutId],
    );
    expect(we[1].original).toBe("incline-dumbbell-press");
    expect(we[1].slug).not.toBe("incline-dumbbell-press");
    // The programme itself still prescribes the incline press.
    const prog = await rows<{ n: number }>(
      `select count(*) as n from program_day_exercises pde join exercises e on e.id = pde.exercise_id join program_days pd on pd.id = pde.day_id
        join program_weeks pw on pw.id = pd.week_id join programs p on p.id = pw.program_id where p.slug = 'push-pull-legs' and pw.week_number = 1 and pd.day_number = 1 and e.slug = 'incline-dumbbell-press'`,
    );
    expect(prog[0].n).toBe(1);
  });

  await test.step("replace an exercise with sets logged: the substitute is added, nothing is lost", async () => {
    await goToExercise(page, BENCH);
    await exerciseCard(page, BENCH).getByRole("button", { name: `Substitute ${BENCH}` }).click();
    const sheet = page.getByRole("dialog", { name: `Substitute ${BENCH}` });
    await expect(sheet).toContainText("Sets are already logged, so the substitute is added as a new exercise.");
    await sheet.getByRole("textbox", { name: "Search all exercises" }).fill("dumbbell bench");
    await sheet.getByRole("list").getByRole("button", { name: /^Dumbbell Bench Press/ }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Added Dumbbell Bench Press")).toBeVisible();
    await expect(completedButton(page, BENCH, 1)).toBeVisible();
    await expect(page.getByRole("button", { name: /^\d+ of 6$/ })).toBeVisible();
    expect((await dbSets(workoutId, "dumbbell-bench-press")).length).toBeGreaterThanOrEqual(1);
  });

  await test.step("skip and unskip an exercise; the planned total follows", async () => {
    const bar = page.getByRole("progressbar", { name: "Sets completed" });
    const before = Number(await bar.getAttribute("aria-valuemax"));
    await goToExercise(page, LATERAL);
    await exerciseCard(page, LATERAL).getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: LATERAL }).getByRole("button", { name: "Skip exercise" }).click();
    await expect(page.getByText("Skipped for today. Use the options menu to bring it back.")).toBeVisible();
    await expect(bar).toHaveAttribute("aria-valuemax", String(before - 3));
    await expect.poll(async () => (await rows<{ status: string }>("select we.status from workout_exercises we join exercises e on e.id = we.exercise_id where we.workout_id = ? and e.slug = 'cable-lateral-raise'", [workoutId]))[0]?.status, { timeout: 15_000 }).toBe("skipped");
    await page.getByRole("button", { name: /^\d+ of 6$/ }).click();
    await expect(page.getByRole("dialog", { name: "Exercises" }).getByRole("button", { name: new RegExp(`${LATERAL}.*Skipped`) })).toBeVisible();
    // No drag handles or move buttons: reordering is not offered (the list jumps between blocks only).
    await expect(page.getByRole("dialog", { name: "Exercises" }).getByRole("button", { name: /^(Move|Reorder|Drag)/i })).toHaveCount(0);
    await page.getByRole("dialog", { name: "Exercises" }).getByRole("button", { name: "Close" }).click();
    await exerciseCard(page, LATERAL).getByRole("button", { name: "Exercise options" }).click();
    await page.getByRole("dialog", { name: LATERAL }).getByRole("button", { name: "Unskip exercise" }).click();
    await expect(completeButton(page, LATERAL, 1)).toBeVisible();
    await expect(bar).toHaveAttribute("aria-valuemax", String(before));
  });

  await test.step("a custom exercise, created in the library and added to this session", async () => {
    await page.goto("/exercises/new");
    await page.getByRole("textbox", { name: "Name" }).fill(CUSTOM);
    await page.getByRole("group", { name: "Primary muscles" }).getByText("Quads", { exact: true }).click();
    await page.getByLabel("Equipment").selectOption("machine");
    await page.getByLabel("Track by").selectOption("weight_reps");
    await page.getByLabel("Body region").selectOption("lower");
    await page.getByRole("button", { name: "Save exercise" }).click();
    await page.waitForURL(/\/exercises\/belt-squat/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(CUSTOM);
    const [custom] = await rows<{ id: string; owner_user_id: string; is_published: number }>("select id, owner_user_id, is_published from exercises where name = ? and owner_user_id = ?", [CUSTOM, userId]);
    expect(custom.owner_user_id).toBe(userId);
    await page.goto("/");
    await page.getByRole("link", { name: "Resume workout" }).click();
    await waitForWorkoutMode(page);
    await page.getByRole("button", { name: /^\d+ of 6$/ }).click();
    await page.getByRole("dialog", { name: "Exercises" }).getByRole("button", { name: "Add exercise" }).click();
    const add = page.getByRole("dialog", { name: "Add exercise" });
    await add.getByRole("textbox", { name: "Search exercises" }).fill("Belt squat");
    await add.getByRole("list").getByRole("button", { name: new RegExp(`^${CUSTOM.replace(/[()]/g, "\\$&")}`) }).click();
    await expect(add).toBeHidden();
    await expect(page.getByRole("heading", { level: 2, name: CUSTOM })).toBeVisible();
    await expect(page.getByRole("button", { name: /^7 of 7$/ })).toBeVisible();
    await clock.advance(60);
    await logSet(page, CUSTOM, 1, { weight: "100", reps: "10", rir: "2" });
    // The tick saves a moment later (the outbox flushes on a short debounce): wait for the row, as the other steps do.
    const customSets = () => rows<{ weight_kg: number; reps: number; is_completed: number }>("select weight_kg, reps, is_completed from workout_sets where workout_id = ? and exercise_id = ? and deleted_at is null order by position", [workoutId, custom.id]);
    await expect.poll(async () => (await customSets())[0], { timeout: 15_000 }).toEqual({ weight_kg: 100, reps: 10, is_completed: 1 });
    expect(await customSets()).toHaveLength(3);
  });

  await test.step("rest timer: start, −30, +30, pause, resume, background, over, skip, reload", async () => {
    await skipRest(page);
    await goToExercise(page, BENCH);
    await clock.advance(60);
    await completeSet(page, BENCH, 2, { skipRest: false });
    const timer = restTimer(page);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 02:30 remaining$/);
    await timer.getByRole("button", { name: "Subtract 30 seconds" }).click();
    await expect(timer).toHaveAttribute("aria-label", /02:00 remaining$/);
    await timer.getByRole("button", { name: "Add 30 seconds" }).click();
    await timer.getByRole("button", { name: "Add 30 seconds" }).click();
    await expect(timer).toHaveAttribute("aria-label", /03:00 remaining$/);
    await timer.getByRole("button", { name: "Pause timer" }).click();
    await clock.advance(45);
    await expect(timer).toHaveAttribute("aria-label", /03:00 remaining, paused/);
    await timer.getByRole("button", { name: "Resume timer" }).click();
    await clock.advance(60);
    await expect(timer).toHaveAttribute("aria-label", /02:00 remaining$/);
    // Backgrounded: the clock keeps running; on return the band shows the time that passed.
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await clock.advance(90);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(timer).toHaveAttribute("aria-label", /00:30 remaining$/);
    // Over: the band says Go and offers the next set.
    await clock.advance(40);
    await expect(timer).toHaveAttribute("aria-label", /Rest timer, 00:00 remaining$/);
    await expect(timer).toContainText("Rest over");
    await expect(timer.getByRole("button", { name: "Next set" })).toBeVisible();
    await expect(timer.getByRole("button", { name: "Pause timer" })).toHaveCount(0);
    await timer.getByRole("button", { name: "Next set" }).click();
    await expect(timer).toBeHidden();
    // A reload mid-rest keeps the countdown.
    await clock.advance(60);
    await completeSet(page, BENCH, 3, { skipRest: false });
    await expect(timer).toHaveAttribute("aria-label", /02:30 remaining$/);
    await clock.advance(20);
    await page.reload();
    await waitForWorkoutMode(page, BENCH);
    await expect(restTimer(page)).toHaveAttribute("aria-label", /02:10 remaining$/);
    await skipRest(page);
  });

  await test.step("finish with incomplete sets; the finished workout cannot be finished again", async () => {
    await clock.advance(120);
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    const dialog = page.getByRole("dialog", { name: "Finish workout?" });
    await expect(dialog).toContainText(/\d+ planned sets not logged\. They will not count\./);
    await dialog.getByRole("button", { name: "Finish workout" }).click();
    await page.waitForURL(new RegExp(`/workout/${workoutId}/summary$`), { timeout: 30_000 });
    const w = await dbWorkout(workoutId);
    expect(w.status).toBe("completed");
    expect(w.total_sets).toBe(4); // bench 1, 2, 3 and the belt squat
    expect(w.notes).toBe("Slept badly");
    await page.goto(`/workout/${workoutId}`);
    await expect(page).toHaveURL(new RegExp(`/workout/${workoutId}/summary$`));
    expect((await dbWorkoutsForUser(userId)).filter((x) => x.status === "completed").length).toBe(1);
  });

  await test.step("an empty workout cannot be finished, only discarded; nothing is counted twice", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/done for today/i);
    await page.getByRole("button", { name: "Start next workout early" }).click();
    await page.waitForURL(/\/workout\/[0-9a-f-]{36}$/);
    await waitForWorkoutMode(page);
    await page.locator("header").getByRole("button", { name: "Finish" }).click();
    const dialog = page.getByRole("dialog", { name: "Finish workout?" });
    await expect(dialog.getByRole("button", { name: "Finish workout" })).toBeDisabled();
    await expect(dialog).toContainText("Log at least one set to finish, or discard this workout.");
    await dialog.getByRole("button", { name: "Discard workout" }).click();
    await dialog.getByRole("button", { name: "Discard", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/done for today/i);
    const all = await rows<{ status: string; deleted_at: number | null }>("select status, deleted_at from workouts where user_id = ? order by started_at", [userId]);
    expect(all.filter((x) => x.status === "completed" && x.deleted_at == null).length).toBe(1);
    expect(all.some((x) => x.status === "in_progress" && x.deleted_at == null)).toBe(false);
    await expect(page.getByText(/1 of 48 workouts done/)).toBeVisible();
  });

  await expectHealthy(health, testInfo, "engine-checklist");
});
