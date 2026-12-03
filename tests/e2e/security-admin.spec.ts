/**
 * Admin boundary: a plain user must get 404 (not 403) from admin pages, the admin API and
 * every admin Server Action, and nothing may change. The admin account is used only to
 * compile the admin pages (so their action IDs exist) and for read-only positive controls.
 */
import { expect, test, type Browser } from "@playwright/test";
import { rows, signIn } from "./helpers";
import { api, bodyOf, callAction, newActor, newContext, TINY_PNG, type Actor } from "./security-support";

test.use({ trace: "off", screenshot: "off" }); // other suites clear test-results/artifacts mid-run; tracing would then throw ENOENT inside API calls
const PROGRAMS = "src/app/(app)/admin/programs/actions.ts";
const EXERCISES = "src/app/(app)/admin/exercises/actions.ts";

let user: Actor;
let admin: { ctx: Awaited<ReturnType<typeof newContext>>["ctx"]; page: Awaited<ReturnType<typeof newContext>>["page"] } | null = null;
let published: { id: string; name: string; status: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  test.setTimeout(180_000);
  user = await newActor(browser, "plain");
  published = (await rows<{ id: string; name: string; status: string }>("select id, name, status from programs where status = 'published' and deleted_at is null limit 1"))[0];
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const c = await newContext(browser);
    await signIn(c.page, email, password);
    // Compile the admin pages so their Server Actions are registered in the manifest.
    for (const p of ["/admin", "/admin/programs", "/admin/programs/new", `/admin/programs/${published.id}`, "/admin/exercises", "/admin/exercises/new"]) {
      await c.page.goto(p);
      await c.page.waitForLoadState("networkidle");
    }
    admin = c;
  }
});

test.afterAll(async () => {
  await user?.ctx.close();
  await admin?.ctx.close();
});

async function counts() {
  const [p] = await rows<{ n: number }>("select count(*) n from programs");
  const [e] = await rows<{ n: number }>("select count(*) n from exercises where owner_user_id is null");
  const [pub] = await rows<{ status: string; name: string }>("select status, name from programs where id = ?", [published.id]);
  return { programs: p.n, libraryExercises: e.n, published: pub };
}

test("admin pages are 404 for a plain user", async () => {
  for (const p of ["/admin", "/admin/programs", "/admin/programs/new", `/admin/programs/${published.id}`, "/admin/exercises", "/admin/exercises/new", "/admin/accounts"]) {
    await user.page.goto(p);
    await expect(user.page.getByText(/could not be found|page not found/i).first(), p).toBeVisible({ timeout: 15_000 });
    // Only the static <title> metadata survives the notFound(); no admin UI may render.
    await expect(user.page.getByRole("heading", { name: /program|exercise|admin/i }), p).toHaveCount(0);
    await expect(user.page.locator("form, table, [data-builder]"), p).toHaveCount(0);
  }
});

test("admin API is 404 for a plain user and 200 for the admin", async () => {
  const r = await bodyOf(await api(user.page, "GET", "/api/admin/exercises/search?q=bench"));
  expect(r.status).toBe(404);
  expect(r.json).toEqual({ error: "Not found.", code: "not_found" });
  test.skip(!admin, "ADMIN_EMAIL / ADMIN_PASSWORD not set");
  const ok = await bodyOf(await api(admin!.page, "GET", "/api/admin/exercises/search?q=bench"));
  expect(ok.status).toBe(200);
  expect(Array.isArray(ok.json?.items)).toBe(true);
});

test("admin-only upload purposes are 404 for a plain user", async () => {
  for (const purpose of ["exercise_media", "program_image"]) {
    const r = await bodyOf(await api(user.page, "POST", "/api/uploads", { multipart: { purpose, file: { name: "x.png", mimeType: "image/png", buffer: TINY_PNG } } }));
    expect(r.status, purpose).toBe(404);
  }
  expect(await rows("select id from uploads where user_id = ? and purpose in ('exercise_media','program_image')", [user.id])).toHaveLength(0);
});

test("admin server actions as a plain user change nothing", async () => {
  test.skip(!admin, "admin pages were not compiled (ADMIN_EMAIL / ADMIN_PASSWORD not set)");
  const before = await counts();
  const meta = { name: "pwned program", slug: "", goal: "build_muscle", difficulty: "beginner", daysPerWeek: 3, defaultWeekdays: [1, 3, 5], equipment: ["barbell"], location: "commercial_gym" };

  const create = await callAction(user.page, PROGRAMS, "createProgramAction", [{ meta, durationWeeks: 4 }]);
  expect(create.status).toBeLessThan(500);
  expect(JSON.stringify(create.result ?? "")).not.toMatch(/"ok":true/);

  const status = await callAction(user.page, PROGRAMS, "setProgramStatusAction", [published.id, "archived"]);
  expect(status.status).toBeLessThan(500);

  const update = await callAction(user.page, PROGRAMS, "updateProgramMetaAction", [published.id, { ...meta, name: "pwned name" }]);
  expect(update.status).toBeLessThan(500);

  const del = await callAction(user.page, PROGRAMS, "deleteProgramAction", [published.id]);
  expect(del.status).toBeLessThan(500);

  const ex = await callAction(user.page, EXERCISES, "createExerciseAction", [
    {
      name: "Pwned Exercise",
      slug: "",
      instructions: [],
      formCues: [],
      commonMistakes: [],
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      equipment: "barbell",
      movementPattern: null,
      bodyRegion: "upper",
      difficulty: "beginner",
      trackingType: "weight_reps",
      isPublished: true,
    },
  ]);
  expect(ex.status).toBeLessThan(500);

  const after = await counts();
  expect(after).toEqual(before);
  expect(await rows("select id from programs where name like 'pwned%'")).toHaveLength(0);
  expect(await rows("select id from exercises where name = 'Pwned Exercise'")).toHaveLength(0);
  expect(await rows("select id from programs where id = ? and deleted_at is not null", [published.id])).toHaveLength(0);
});

test("the role is read from the users table on every request, never from the client", async () => {
  // Client-controlled hints must have no effect on authorization.
  const r = await bodyOf(
    await api(user.page, "GET", "/api/admin/exercises/search?q=bench", { headers: { "x-role": "admin", "x-user-role": "admin", "x-datum-role": "admin" } }),
  );
  expect(r.status).toBe(404);
  const dbRole = await rows<{ role: string }>("select role from users where id = ?", [user.id]);
  expect(dbRole[0].role).toBe("user");
});

test("positive control: the admin can create and remove a draft program through the same action", async () => {
  test.skip(!admin, "ADMIN_EMAIL / ADMIN_PASSWORD not set");
  const name = `QA sec draft ${Date.now().toString(36)}`;
  const meta = { name, slug: "", goal: "build_muscle", difficulty: "beginner", daysPerWeek: 3, defaultWeekdays: [1, 3, 5], equipment: ["barbell"], location: "commercial_gym" };
  const create = await callAction(admin!.page, PROGRAMS, "createProgramAction", [{ meta, durationWeeks: 1 }]);
  expect(create.result).toMatchObject({ ok: true });
  const created = await rows<{ id: string; status: string }>("select id, status from programs where name = ?", [name]);
  expect(created).toHaveLength(1);
  expect(created[0].status).toBe("draft");
  // the draft is invisible to the plain user through the catalogue
  await user.page.goto("/programs");
  await expect(user.page.getByText(name)).toHaveCount(0);
  // clean up (soft delete)
  await callAction(admin!.page, PROGRAMS, "deleteProgramAction", [created[0].id]);
  const gone = await rows<{ deleted_at: number | null }>("select deleted_at from programs where id = ?", [created[0].id]);
  expect(gone[0].deleted_at).not.toBeNull();
});
