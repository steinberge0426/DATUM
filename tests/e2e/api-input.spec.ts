/**
 * Input handling, information exposure and response headers on the JSON API and uploads.
 */
import { expect, test, type Browser } from "@playwright/test";
import { rows } from "./helpers";
import { api, bodyOf, newActor, op, ORIGIN, set, TINY_PNG, type Actor } from "./security-support";

test.use({ trace: "off", screenshot: "off" }); // other suites clear test-results/artifacts mid-run; tracing would then throw ENOENT inside API calls
let U: Actor;
let exerciseId: string;
let workoutId: string;
let weId: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  test.setTimeout(120_000);
  U = await newActor(browser, "input");
  exerciseId = (await (await api(U.page, "GET", "/api/exercises/search?q=bench")).json()).items[0].id;
  workoutId = crypto.randomUUID();
  weId = crypto.randomUUID();
  expect((await api(U.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId, name: "Input tests" } })).status()).toBe(200);
  expect((await api(U.page, "POST", `/api/workouts/${workoutId}/exercises`, { json: { workoutExerciseId: weId, exerciseId, sets: 1 } })).status()).toBe(200);
});

test.afterAll(async () => {
  await U?.ctx.close();
});

async function syncOne(o: Record<string, unknown>) {
  const r = await bodyOf(await api(U.page, "POST", "/api/sync", { json: { ops: [o] } }));
  return r;
}

async function setRow(id: string) {
  return (await rows<Record<string, unknown>>("select weight_kg, reps, rir, rpe, position, note, completed_at, client_updated_at, is_completed from workout_sets where id = ?", [id]))[0];
}

/* ------------------------------------------------------------------ */
/* Malformed requests                                                   */
/* ------------------------------------------------------------------ */

test("invalid JSON, empty body and wrong shapes are 400/422 with no stack traces", async () => {
  const bad = await bodyOf(await api(U.page, "POST", "/api/sync", { raw: "{not json" }));
  expect(bad.status).toBe(400);
  expect(bad.json).toEqual({ error: "Invalid JSON.", code: "bad_json" });

  const empty = await bodyOf(await api(U.page, "POST", "/api/sync", { raw: "" }));
  expect(empty.status).toBe(422);
  expect(Object.keys(empty.json ?? {}).sort()).toEqual(["code", "error"]);

  const arr = await bodyOf(await api(U.page, "POST", "/api/sync", { raw: "[1,2,3]" }));
  expect(arr.status).toBe(422);

  const types = await bodyOf(await api(U.page, "POST", "/api/sync", { json: { ops: "not-an-array" } }));
  expect(types.status).toBe(422);

  const start = await bodyOf(await api(U.page, "POST", "/api/workouts", { json: { kind: "empty", workoutId: 123 } }));
  expect(start.status).toBe(422);
  const kind = await bodyOf(await api(U.page, "POST", "/api/workouts", { json: { kind: "evil", workoutId: crypto.randomUUID() } }));
  expect(kind.status).toBe(422);

  for (const r of [bad, empty, arr, types, start, kind]) {
    expect(r.text).not.toMatch(/at .*\(.*\.(ts|js):\d+/); // no stack frames
    expect(r.text).not.toMatch(/node_modules|C:\\\\|\/src\//);
  }
});

test("oversize bodies are refused before parsing (256 KB default, 1 MB for sync)", async () => {
  const big = JSON.stringify({ kind: "empty", workoutId: crypto.randomUUID(), name: "x".repeat(300_000) });
  const r = await bodyOf(await api(U.page, "POST", "/api/workouts", { raw: big }));
  expect(r.status).toBe(413);
  expect(r.json?.code).toBe("too_large");
  const huge = JSON.stringify({ ops: [], pad: "x".repeat(1_100_000) });
  const s = await bodyOf(await api(U.page, "POST", "/api/sync", { raw: huge }));
  expect(s.status).toBe(413);
  // just under the limit with a valid payload still works
  const ok = await bodyOf(await api(U.page, "POST", "/api/sync", { raw: JSON.stringify({ ops: [], pad: "x".repeat(900_000) }) }));
  expect(ok.status).toBe(200);
});

test("bad UUIDs and unknown op types are rejected without touching the database", async () => {
  for (const path of ["/api/workouts/not-a-uuid", "/api/workouts/%27%20or%201%3D1--", "/api/exercises/%3Cscript%3E/history", "/api/uploads/..%2F..%2Fetc%2Fpasswd", "/api/uploads/not-a-uuid"]) {
    const r = await bodyOf(await api(U.page, "GET", path));
    expect([404, 400], path).toContain(r.status);
  }
  const r1 = await syncOne({ opId: "x", ts: Date.now(), type: "set.delete", workoutId: "abc", setId: "def" });
  expect(r1.status).toBe(422);
  const r2 = await syncOne({ opId: "x", ts: Date.now(), type: "workout.nuke", workoutId });
  expect(r2.status).toBe(422);
  const r3 = await syncOne({ ...op("set.upsert", workoutId, { workoutExerciseId: weId, set: set("not-a-uuid") }) });
  expect(r3.status).toBe(422);
  const r4 = await bodyOf(await api(U.page, "POST", `/api/workouts/${workoutId}/exercises`, { json: { workoutExerciseId: "nope", exerciseId } }));
  expect(r4.status).toBe(422);
  const r5 = await bodyOf(await api(U.page, "POST", `/api/workouts/${workoutId}/exercises`, { json: { workoutExerciseId: crypto.randomUUID(), exerciseId, sets: 99 } }));
  expect(r5.status).toBe(422);
  expect(await rows("select id from workout_exercises where workout_id = ?", [workoutId])).toHaveLength(1);
});

/* ------------------------------------------------------------------ */
/* Numbers and strings                                                  */
/* ------------------------------------------------------------------ */

test("numeric extremes are rejected, never stored raw or invented", async () => {
  // S-21 (round 2): an out-of-range value refuses the whole op with a plain message instead of being
  // clamped into a made-up 1000 kg set; nothing is written.
  const id = crypto.randomUUID();
  const r = await syncOne(op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(id, { weightKg: 1e9, reps: -1, rir: 99, rpe: -5, position: 1e9 }) }));
  expect(r.status).toBe(200);
  const res = r.json as { applied: string[]; rejected: { reason: string; message: string }[] };
  expect(res.applied).toHaveLength(0);
  expect(res.rejected).toEqual([expect.objectContaining({ reason: "invalid", message: expect.stringMatching(/between 0 and 1000/) })]);
  expect(await setRow(id)).toBeUndefined();
  // The edges of the range are still valid.
  const edge = crypto.randomUUID();
  const ok = await syncOne(op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(edge, { weightKg: 1000, reps: 0, rir: 10, rpe: 1, position: 500 }) }));
  expect((ok.json as { applied: string[] }).applied).toHaveLength(1);
  expect(await setRow(edge)).toMatchObject({ weight_kg: 1000, reps: 0, rir: 10, rpe: 1, position: 500 });

  // wrong types are 422 (zod), not coerced
  for (const bad of [{ weightKg: "80" }, { reps: true }, { isCompleted: "yes" }, { note: 42 }]) {
    const t = await syncOne(op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(crypto.randomUUID(), bad) }));
    expect(t.status, JSON.stringify(bad)).toBe(422);
  }

  // timestamps: absurd values must not produce an invalid date / 500
  for (const ts of [1e300, -1e300, 0]) {
    const t = await syncOne(op("set.upsert", workoutId, { ts, workoutExerciseId: weId, set: set(crypto.randomUUID(), { completedAt: ts, clientUpdatedAt: ts }) }));
    expect(t.status, `ts=${ts}`).toBeLessThan(500);
    if (t.status === 200) {
      const applied = (t.json as { applied: string[] }).applied;
      if (applied.length) {
        const stored = await rows<{ completed_at: number | null; client_updated_at: number | null }>("select completed_at, client_updated_at from workout_sets where workout_id = ? order by rowid desc limit 1", [workoutId]);
        expect(Number.isFinite(Number(stored[0].client_updated_at)), `ts=${ts} client_updated_at`).toBe(true);
        expect(stored[0].completed_at == null || Number.isFinite(Number(stored[0].completed_at)), `ts=${ts} completed_at`).toBe(true);
      }
    }
  }
});

test("notes have hard length limits (500 set / 1000 exercise / 2000 workout)", async () => {
  const id = crypto.randomUUID();
  const ok = await syncOne(op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(id, { note: "n".repeat(500) }) }));
  expect(ok.status).toBe(200);
  expect(((await setRow(id)).note as string).length).toBe(500);
  for (const [o, label] of [
    [op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(crypto.randomUUID(), { note: "n".repeat(501) }) }), "set 501"],
    [op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(crypto.randomUUID(), { note: "n".repeat(10_000) }) }), "set 10k"],
    [op("exercise.update", workoutId, { workoutExerciseId: weId, patch: { notes: "n".repeat(1001) } }), "exercise 1001"],
    [op("workout.update", workoutId, { patch: { notes: "n".repeat(2001) } }), "workout 2001"],
    [op("workout.update", workoutId, { patch: { name: "n".repeat(121) } }), "name 121"],
  ] as const) {
    const r = await syncOne(o as Record<string, unknown>);
    expect(r.status, label).toBe(422);
  }
});

test("SQL-ish, HTML and unicode strings are stored verbatim and rendered escaped", async () => {
  const sql = `Robert'); DROP TABLE workouts;--`;
  const html = `<script>alert(1)</script><img src=x onerror=alert(2)>`;
  const uni = `Übung 🏋️ 日本語 \u202Eevil`;
  const r = await bodyOf(
    await api(U.page, "POST", "/api/sync", {
      json: {
        ops: [
          op("workout.update", workoutId, { patch: { name: sql, notes: html } }),
          op("exercise.update", workoutId, { workoutExerciseId: weId, patch: { notes: uni } }),
          op("set.upsert", workoutId, { workoutExerciseId: weId, set: set(crypto.randomUUID(), { note: html, isCompleted: true, weightKg: 40, reps: 5 }) }),
        ],
      },
    }),
  );
  expect(r.status).toBe(200);
  expect((r.json as { applied: string[] }).applied).toHaveLength(3);
  const w = await rows<{ name: string; notes: string }>("select name, notes from workouts where id = ?", [workoutId]);
  expect(w[0]).toEqual({ name: sql, notes: html });
  expect((await rows<{ notes: string }>("select notes from workout_exercises where id = ?", [weId]))[0].notes).toBe(uni);
  expect(await rows("select name from sqlite_master where name = 'workouts'")).toHaveLength(1);

  // rendered in training mode and, after finishing, in history: the payload must be visible as
  // literal text somewhere, never as live markup, and never pop a dialog.
  const dialogs: string[] = [];
  U.page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  let seenAsText = 0;
  const check = async (url: string) => {
    await U.page.goto(url);
    await U.page.waitForLoadState("networkidle").catch(() => null);
    const text = (await U.page.locator("body").innerText()) ?? "";
    if (text.includes(html)) seenAsText++;
    expect(await U.page.locator("script").filter({ hasText: "alert(1)" }).count(), url).toBe(0);
    expect(await U.page.locator('img[src="x"]').count(), url).toBe(0);
  };
  await check(`/workout/${workoutId}`);
  await expect(U.page.getByText(sql).first()).toBeVisible();
  expect((await api(U.page, "POST", `/api/workouts/${workoutId}/finish`)).status()).toBe(200);
  await check(`/history/${workoutId}`);
  await expect(U.page.getByRole("heading", { level: 1 })).toContainText("DROP TABLE");
  await check(`/history`);
  expect(seenAsText, "payload rendered as literal text on at least one page").toBeGreaterThan(0);
  expect(dialogs).toEqual([]);
  // the API echoes the raw strings (JSON, not HTML)
  const state = await bodyOf(await api(U.page, "GET", `/api/workouts/${workoutId}`));
  expect(state.json?.name).toBe(sql);
  expect(state.json?.notes).toBe(html);
});

/* ------------------------------------------------------------------ */
/* Uploads                                                              */
/* ------------------------------------------------------------------ */

test("uploads: sniffed type, size limit, random storage key regardless of file name", async () => {
  const traversal = await bodyOf(
    await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "progress_photo", file: { name: "..\\..\\..\\etc\\passwd.png", mimeType: "image/png", buffer: TINY_PNG } } }),
  );
  expect(traversal.status).toBe(200);
  const key = (await rows<{ storage_key: string; mime: string }>("select storage_key, mime from uploads where id = ?", [String(traversal.json?.id)]))[0];
  expect(key.storage_key).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{32}\.png$/);
  expect(key.mime).toBe("image/png");

  // declared mime is ignored: a text file / SVG / HTML "image" is refused
  for (const [name, mime, buf] of [
    ["notes.txt", "image/png", Buffer.from("hello world, definitely not an image")],
    ["evil.svg", "image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ["page.html", "image/jpeg", Buffer.from("<html><script>alert(1)</script></html>")],
  ] as const) {
    const r = await bodyOf(await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "progress_photo", file: { name, mimeType: mime, buffer: buf } } }));
    expect(r.status, name).toBe(422);
    expect(r.json?.code).toBe("invalid_file");
  }
  // video where only images are allowed
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(64)]);
  const vid = await bodyOf(await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "avatar", file: { name: "a.mp4", mimeType: "video/mp4", buffer: mp4 } } }));
  expect(vid.status).toBe(422);
  // image over 8 MB
  const bigPng = Buffer.concat([TINY_PNG, Buffer.alloc(8 * 1024 * 1024 + 1)]);
  const big = await bodyOf(await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "progress_photo", file: { name: "big.png", mimeType: "image/png", buffer: bigPng } } }));
  expect(big.status).toBe(413);
  // bad purpose / missing file
  const purpose = await bodyOf(await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "anything", file: { name: "a.png", mimeType: "image/png", buffer: TINY_PNG } } }));
  expect(purpose.status).toBe(422);
  const nofile = await bodyOf(await api(U.page, "POST", "/api/uploads", { multipart: { purpose: "avatar" } }));
  expect(nofile.status).toBe(400);
  // served back with hardening headers
  const served = await api(U.page, "GET", `/api/uploads/${traversal.json?.id}`);
  expect(served.headers()["content-type"]).toBe("image/png");
  expect(served.headers()["x-content-type-options"]).toBe("nosniff");
  expect(served.headers()["content-security-policy"]).toContain("sandbox");
  expect(await rows("select id from uploads where user_id = ?", [U.id])).toHaveLength(1);
});

/* ------------------------------------------------------------------ */
/* Information exposure, headers, dev/cron routes                       */
/* ------------------------------------------------------------------ */

test("API responses carry no other users' identifiers, emails or hashes", async () => {
  const demo = (process.env.DEMO_EMAIL ?? "demo@strng.test").toLowerCase();
  const admin = (process.env.ADMIN_EMAIL ?? "").toLowerCase();
  const others = await rows<{ id: string }>("select id from users where id != ?", [U.id]);
  const texts: string[] = [];
  for (const path of ["/api/exercises/search?q=", `/api/exercises/${exerciseId}`, `/api/exercises/${exerciseId}/substitutes`, `/api/exercises/${exerciseId}/history`, `/api/workouts/${workoutId}`, "/api/export"]) {
    const r = await bodyOf(await api(U.page, "GET", path));
    expect(r.status, path).toBe(200);
    texts.push(r.text);
  }
  const all = texts.join("\n");
  expect(all).not.toContain(demo);
  if (admin) expect(all).not.toContain(admin);
  expect(all).not.toMatch(/scrypt\$|password_hash|passwordHash/);
  for (const o of others) expect(all, "foreign user id").not.toContain(o.id);
});

test("export is rate limited (10 per hour) and never includes secrets", async () => {
  let last = 0;
  for (let i = 0; i < 12; i++) {
    const r = await api(U.page, "GET", "/api/export");
    last = r.status();
    if (last === 429) {
      expect(i, "exports allowed before 429").toBeGreaterThanOrEqual(9);
      break;
    }
    const text = await r.text();
    expect(text).not.toMatch(/scrypt\$|password_?hash|datum_session|auth_?tokens?/i);
  }
  expect(last).toBe(429);
});

test("security headers on pages and API; dev mailbox and cron route behaviour", async () => {
  const page = await U.page.request.get("/history");
  const h = page.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("microphone=()");
  // documented gaps (see findings): no CSP / frame-ancestors, no HSTS (HSTS belongs on the TLS terminator)
  test.info().annotations.push({ type: "note", description: `content-security-policy: ${h["content-security-policy"] ?? "(absent)"}; strict-transport-security: ${h["strict-transport-security"] ?? "(absent)"}` });
  const apiRes = await api(U.page, "GET", `/api/workouts/${workoutId}`);
  expect(apiRes.headers()["cache-control"]).toBe("no-store");
  expect(apiRes.headers()["x-content-type-options"]).toBe("nosniff");

  // /dev/mail lists live reset / verification tokens: 404 in production, and outside production the proxy
  // sends anonymous visitors to /login and the page itself 404s for a signed-in non-admin (X-10).
  const anon = await U.ctx.browser()!.newContext();
  const mail = await anon.request.get(`${ORIGIN}/dev/mail`, { maxRedirects: 0 });
  expect([302, 303, 307, 308, 404]).toContain(mail.status());
  // A plain user gets the not-found UI streamed into the shell (HTTP 200, like the admin pages): no mail may render.
  const mailAsUser = await U.page.request.get(`${ORIGIN}/dev/mail`, { maxRedirects: 0 });
  const mailBody = await mailAsUser.text();
  expect(mailBody).not.toMatch(/token=/);
  expect(mailBody).not.toMatch(/>To /);
  // cron: without CRON_SECRET the route is disabled (404); with it, a missing/wrong bearer is 401
  const cron = await anon.request.get(`${ORIGIN}/api/cron/reminders`);
  expect([401, 404]).toContain(cron.status());
  const cronBad = await anon.request.get(`${ORIGIN}/api/cron/reminders`, { headers: { authorization: "Bearer definitely-wrong" } });
  expect([401, 404]).toContain(cronBad.status());
  // unauthenticated API access is refused by the proxy and by route()
  expect((await anon.request.get(`${ORIGIN}/api/export`)).status()).toBe(401);
  expect((await anon.request.get(`${ORIGIN}/api/uploads/${crypto.randomUUID()}`)).status()).toBe(401);
  await anon.close();
});
