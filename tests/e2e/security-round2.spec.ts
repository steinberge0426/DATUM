/**
 * Security round 2: the surface added since round 1 — barcode foods (lookup, cache, entry),
 * the scan focus page, the static-file exclusions in proxy.ts, the service worker, the
 * admins-only dev mailbox, and the restyled onboarding / program / body actions.
 *
 * Barcode lookups are made against a stub product database that this spec runs itself.
 * Start the dev server with `FOOD_LOOKUP_BASE_URL=http://127.0.0.1:3102` and set the same
 * variable for the test process; without it the network-lookup cases skip rather than call
 * Open Food Facts. Server Actions are replayed raw (see security-support.ts) and the
 * database is the oracle for "nothing changed".
 */
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { dbClient, rows, signIn } from "./helpers";
import { api, callAction, newActor, newContext, ORIGIN, snapshot, TINY_PNG, type Actor } from "./security-support";

test.use({ trace: "off", screenshot: "off" }); // other suites clear test-results/artifacts mid-run; tracing would then throw ENOENT inside API calls
test.describe.configure({ mode: "serial" });

const NUTRITION = "src/app/(app)/nutrition/actions.ts";
const PROGRAMS = "src/app/(app)/programs/actions.ts";
const ONBOARDING = "src/app/(app)/onboarding/actions.ts";
const BODY = "src/app/(app)/body/actions.ts";

/* ---------- GS1 codes ---------- */

/** Appends the GS1 check digit (EAN-8 / UPC-A / EAN-13 / GTIN-14). */
function gs1(prefix: string): string {
  const digits = prefix.split("").map(Number);
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return `${prefix}${(10 - (sum % 10)) % 10}`;
}
const YOGURT = "5000112637922"; // valid EAN-13 with a maker's serving
const NOT_FOUND_404 = gs1("400638133393");
const NOT_FOUND_STATUS0 = gs1("737628064502");
const UPSTREAM_500 = gs1("300000000000");
const NO_NUTRIMENTS = gs1("300000000001");
const HOSTILE = gs1("300000000002");
const NO_SERVING = gs1("300000000004");
let fresh = 0;
/** A valid EAN-13 the stub answers generically; never the same one twice in a run. */
const freshCode = () => gs1(`3${String(Date.now() % 1_000_000).padStart(6, "0")}${String(fresh++).padStart(5, "0")}`);

/* ---------- stub product database ---------- */

type StubCall = { path: string; ua: string };
class Stub {
  calls: StubCall[] = [];
  private server: Server | null = null;
  constructor(readonly port: number) {}
  async start() {
    this.server = createServer((req, res) => {
      this.calls.push({ path: req.url ?? "", ua: req.headers["user-agent"] ?? "" });
      const m = /^\/api\/v2\/product\/([^/?]+)\.json/.exec(req.url ?? "");
      const code = m ? decodeURIComponent(m[1]) : null;
      const json = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const product = (p: Record<string, unknown>) => json(200, { status: 1, code, product: { code, ...p } });
      if (!code || !/^\d+$/.test(code)) return json(404, { status: 0, status_verbose: "no code" });
      if (code === NOT_FOUND_404) return json(404, { status: 0, status_verbose: "product not found" });
      if (code === NOT_FOUND_STATUS0) return json(200, { status: 0, status_verbose: "product not found" });
      if (code === UPSTREAM_500) return json(500, { error: "internal", host: "stub-internal.example" });
      if (code === NO_NUTRIMENTS) return product({ product_name: "Mystery bar", nutriments: {} });
      if (code === HOSTILE)
        return json(200, {
          status: 1,
          product: {
            code: `<script>alert(1)</script>${"Z".repeat(5000)}`,
            product_name: `<img src=x onerror=alert(1)>${"A".repeat(300)}`,
            brands: `${"B".repeat(500)}, Other brand`,
            serving_size: "1 pot (1000000000 g)",
            serving_quantity: 1e9,
            nutriments: { "energy-kcal_100g": 1e12, proteins_100g: 1e6, carbohydrates_100g: -5, fat_100g: "NaN" },
          },
        });
      if (code === YOGURT)
        return product({
          product_name: "Greek yogurt, 0% fat",
          brands: "Oikos",
          serving_size: "1 pot (170 g)",
          serving_quantity: 170,
          nutriments: { "energy-kcal_100g": 59, proteins_100g: 10.6, carbohydrates_100g: 3.5, fat_100g: 0.2 },
        });
      // Anything else that is digits: a generic product without a maker's serving.
      return product({ product_name: `Product ${code}`, nutriments: { "energy-kcal_100g": 100, proteins_100g: 5, carbohydrates_100g: 10, fat_100g: 2 } });
    });
    await new Promise<void>((resolve, reject) => this.server!.once("error", reject).listen(this.port, "127.0.0.1", resolve));
  }
  async stop() {
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

let stub: Stub | null = null;
let A: Actor; // victim: owns a cached product, an entry, a progress photo
let B: Actor; // attacker
let aFoodId: string;
let aMealId: string;
let aPhotoId: string;
let aUploadId: string;
let before: Record<string, unknown>;
let todayA: string; // "today" in A's own time zone (the server decides dates per user, not in UTC)
let todayB: string;

/** The calendar day the server considers "today" for this user (signup stored the browser's time zone). */
async function userToday(userId: string): Promise<string> {
  const tz = (await rows<{ timezone: string }>("select timezone from user_settings where user_id = ?", [userId]))[0]?.timezone ?? "UTC";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const lookup = (who: Actor, code: unknown) => callAction(who.page, NUTRITION, "lookupBarcodeAction", [code]);

/**
 * Waits out a lookup bucket's current minute when it holds at least `atLeast` misses. One person
 * gets 6 misses a minute (X-14), and the cases below spend several of B's (a miss is counted even
 * when the upstream answers "not found" or fails), so a case that needs a fresh miss waits here.
 */
async function waitForLookupWindow(key: string, atLeast = 1) {
  const row = (await rows<{ window_start: number; count: number }>("select window_start, count from rate_limits where key = ?", [key]))[0];
  if (!row || Number(row.count) < atLeast) return;
  const remaining = Number(row.window_start) + 60_000 - Date.now();
  if (remaining > 0) await new Promise((r) => setTimeout(r, remaining + 500));
}
const foodsFor = (userId: string) => rows<{ id: string; barcode: string | null; external_ref: string | null; name: string; brand: string | null; calories: number; protein_g: number; carbs_g: number; fat_g: number; product_serving_grams: number | null; source: string }>("select id, barcode, external_ref, name, brand, calories, protein_g, carbs_g, fat_g, product_serving_grams, source from foods where owner_user_id = ? order by created_at", [userId]);
const entriesFor = (userId: string) => rows<{ id: string; name: string; servings: number; calories: number; source: string; food_id: string | null }>("select id, name, servings, calories, source, food_id from nutrition_entries where user_id = ? and deleted_at is null order by created_at", [userId]);

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  test.setTimeout(240_000);
  const base = process.env.FOOD_LOOKUP_BASE_URL;
  if (base && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(base)) {
    stub = new Stub(Number(new URL(base).port || 80));
    await stub.start();
  }
  // The shared lookup bucket (12 misses a minute for everyone) survives between runs: a run that
  // starts within a minute of the previous one's burst would see misses refused. Wait it out.
  const all = (await rows<{ window_start: number; count: number }>("select window_start, count from rate_limits where key = 'barcode:all'"))[0];
  if (all) {
    const remaining = Number(all.window_start) + 60_000 - Date.now();
    if (remaining > 0 && Number(all.count) >= 6) await new Promise((r) => setTimeout(r, remaining + 500));
  }
  A = await newActor(browser, "r2-victim");
  B = await newActor(browser, "r2-attacker");
  todayA = await userToday(A.id);
  todayB = await userToday(B.id);
  // Compile the pages that import the actions under test so their IDs are in the dev manifest.
  const slug = (await rows<{ slug: string }>("select slug from programs where status = 'published' and deleted_at is null limit 1"))[0].slug;
  for (const who of [A, B]) {
    for (const p of ["/nutrition", "/nutrition/scan", "/programs", `/programs/${slug}`, "/body", "/onboarding", "/onboarding/recommendations"]) {
      await who.page.goto(p);
      await who.page.waitForLoadState("networkidle").catch(() => null);
    }
  }
  // A's data: one logged entry and one progress photo (the victim rows the attacks aim at).
  const add = await callAction(A.page, NUTRITION, "quickAddEntryAction", [{ date: todayA, mealName: "Breakfast", name: "Oats r2", calories: 300, proteinG: 10, carbsG: 50, fatG: 5 }]);
  expect(add.result).toMatchObject({ ok: true });
  aMealId = (await rows<{ meal_id: string }>("select meal_id from nutrition_entries where user_id = ?", [A.id]))[0].meal_id;
  const up = await api(A.page, "POST", "/api/uploads", { multipart: { purpose: "progress_photo", file: { name: "me.png", mimeType: "image/png", buffer: TINY_PNG } } });
  expect(up.status(), await up.text()).toBe(200);
  aUploadId = (await up.json()).id;
  const photo = await callAction(A.page, BODY, "addProgressPhotoAction", [{ uploadId: aUploadId, date: todayA, pose: "front" }]);
  expect(photo.result).toEqual({});
  aPhotoId = (await rows<{ id: string }>("select id from progress_photos where user_id = ?", [A.id]))[0].id;
});

test.afterAll(async () => {
  await A?.ctx.close();
  await B?.ctx.close();
  await stub?.stop();
});

/* ------------------------------------------------------------------ */
/* Barcode lookup                                                      */
/* ------------------------------------------------------------------ */

test("lookup: digits only reach the product database, once per owner; one person's cache is never another's", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  const n0 = stub!.calls.length;
  const first = await lookup(A, YOGURT);
  expect(first.status).toBe(200);
  expect(first.result).toMatchObject({ ok: true, data: { name: "Greek yogurt, 0% fat", brand: "Oikos", barcode: YOGURT, productServing: { grams: 170 } } });
  aFoodId = (first.result as { data: { foodId: string } }).data.foodId;
  expect(stub!.calls.length).toBe(n0 + 1);
  expect(stub!.calls[n0].path).toBe(`/api/v2/product/${YOGURT}.json?fields=code,product_name,product_name_en,brands,quantity,serving_size,serving_quantity,nutriments`);
  expect(stub!.calls[n0].ua).toMatch(/^DATUM\//);
  // The candidate carries no internal columns.
  expect(first.text).not.toMatch(/externalRef|ownerUserId|owner_user_id/);

  // Formatting variants normalise onto the same key: cache hits, no second fetch, no limit spent.
  for (const variant of [` 5000 1126 3792 2 `, "5000-1126-3792-2", `0${YOGURT}` /* GTIN-14 */, `${YOGURT}\n`]) {
    const again = await lookup(A, variant);
    expect(again.result, variant).toMatchObject({ ok: true, data: { foodId: aFoodId } });
  }
  expect(stub!.calls.length).toBe(n0 + 1);
  const mine = await foodsFor(A.id);
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ barcode: YOGURT, external_ref: YOGURT, source: "barcode", calories: 59, product_serving_grams: 170 });

  // Another person scanning the same code gets their own row from the database, not A's cache.
  const theirs = await lookup(B, YOGURT);
  expect(theirs.result).toMatchObject({ ok: true, data: { name: "Greek yogurt, 0% fat" } });
  const bFoodId = (theirs.result as { data: { foodId: string } }).data.foodId;
  expect(bFoodId).not.toBe(aFoodId);
  expect(stub!.calls.length).toBe(n0 + 2);
  expect(await rows("select owner_user_id from foods where barcode = ? order by owner_user_id", [YOGURT])).toEqual(expect.arrayContaining([{ owner_user_id: A.id }, { owner_user_id: B.id }]));
});

test("lookup: a poisoned cache row of one account is never served to another", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  // Suppose A's cache held a fake product under a real code (a tampered row, or an upstream record
  // that has since been corrected). B's lookup must come from the product database, not from A.
  const code = freshCode();
  await dbClient().execute({
    sql: `insert into foods (id, owner_user_id, name, brand, serving_label, calories, protein_g, carbs_g, fat_g, barcode, source, external_ref, created_at)
          values (?, ?, 'POISONED', null, '100 g', 1, 0, 0, 0, ?, 'barcode', ?, ?)`,
    args: [crypto.randomUUID(), A.id, code, code, Date.now()],
  });
  const n0 = stub!.calls.length;
  const res = await lookup(B, code);
  expect(res.result).toMatchObject({ ok: true, data: { name: `Product ${code}` } });
  expect(stub!.calls.length).toBe(n0 + 1);
  expect((await foodsFor(B.id)).filter((f) => f.barcode === code).map((f) => f.name)).toEqual([`Product ${code}`]);
  // and A keeps seeing its own row (cache-first for the owner, no fetch)
  const own = await lookup(A, code);
  expect(own.result).toMatchObject({ ok: true, data: { name: "POISONED" } });
  expect(stub!.calls.length).toBe(n0 + 1);
});

test("lookup: codes that are not retail barcodes never reach the product database or the limiter", async () => {
  const n0 = stub?.calls.length ?? 0;
  const bucket = async () => (await rows<{ count: number }>("select count from rate_limits where key = ?", [`barcode:${B.id}`]))[0]?.count ?? 0;
  const b0 = await bucket();
  const bad: unknown[] = [
    "5000112637921", // wrong check digit
    "50001126379221", // 14 digits not starting with 0
    "1234567", // 7 digits
    "12345678901", // 11 digits
    "'; drop table foods;--",
    "../../../admin",
    "%2e%2e/admin",
    "<script>alert(1)</script>",
    "",
    null,
    12345678,
    { code: YOGURT },
    [YOGURT],
    "9".repeat(100_000),
  ];
  for (const code of bad) {
    const r = await lookup(B, code);
    expect(r.status, JSON.stringify(code).slice(0, 40)).toBeLessThan(500);
    expect(r.result, JSON.stringify(code).slice(0, 40)).toMatchObject({ ok: false, reason: "invalid" });
  }
  // Digits wrapped in a path: only the digits survive, so the request can never leave the product
  // path. B holds this code (fetched from the stub here if this case runs alone), so it is a cache
  // hit and nothing is fetched.
  if (stub) {
    expect((await lookup(B, YOGURT)).result).toMatchObject({ ok: true, data: { barcode: YOGURT } });
    const n1 = stub.calls.length;
    const wrapped = await lookup(B, `${YOGURT}/../../admin?x=y#z`);
    expect(wrapped.result).toMatchObject({ ok: true, data: { barcode: YOGURT } });
    expect(stub.calls.length).toBe(n1);
  }
  // A body over the Server Action size limit (1 MB) is refused by the framework before the action
  // runs: the flight payload carries an error row (dev: the "Body exceeded" message; production: a
  // digest only) and never a stack or a file path. The status is Next's choice (200 flight error or
  // 500), recorded as a note; what matters here is that nothing ran.
  const huge = await lookup(B, "9".repeat(1_100_000));
  test.info().annotations.push({ type: "note", description: `1.1 MB action body: HTTP ${huge.status}, ${huge.text.length} bytes` });
  console.log(`[security-round2] 1.1 MB action body: HTTP ${huge.status}, ${huge.text.length} bytes: ${huge.text.slice(0, 200).replace(/\n/g, " ")}`);
  expect([200, 413, 500]).toContain(huge.status);
  expect(huge.text).not.toMatch(/node_modules|\\dev\\STRNG|\/dev\/STRNG|at [A-Za-z_$][\w$]* \(/);
  if (huge.status === 200 && huge.result && typeof huge.result === "object" && "ok" in huge.result) expect(huge.result).toMatchObject({ ok: false });
  // Only the warm-up above may have fetched (one miss at most); none of the bad inputs did.
  expect((stub?.calls.length ?? 0) - n0).toBeLessThanOrEqual(1);
  expect((await bucket()) - b0).toBeLessThanOrEqual(1);
});

test("lookup: a hostile upstream record is clamped and rendered as text, never as markup", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  const res = await lookup(A, HOSTILE);
  expect(res.result).toMatchObject({ ok: true });
  const row = (await foodsFor(A.id)).find((f) => f.barcode === HOSTILE)!;
  expect(row, "row stored").toBeTruthy();
  expect(row.name.length).toBeLessThanOrEqual(120);
  expect(row.name.startsWith("<img src=x onerror=alert(1)>")).toBe(true);
  expect(row.brand!.length).toBeLessThanOrEqual(80);
  expect(row.brand).not.toContain(",");
  expect(row.calories).toBeLessThanOrEqual(10_000);
  expect(row.protein_g).toBeLessThanOrEqual(1000);
  expect(row.carbs_g).toBeGreaterThanOrEqual(0);
  expect(row.fat_g).toBe(0);
  expect(row.product_serving_grams).toBeNull();
  // X-13: external_ref used to take the upstream `code` verbatim (a 5 KB script string here).
  expect(row.external_ref).toBe(HOSTILE);

  // The scan page renders the name as text: no element is created from it.
  let dialogs = 0;
  A.page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  await A.page.goto(`/nutrition/scan?code=${HOSTILE}`);
  await expect(A.page.getByRole("form", { name: /onerror=alert\(1\)/ })).toBeVisible({ timeout: 15_000 });
  expect(await A.page.locator('img[src="x"]').count()).toBe(0);
  expect(dialogs).toBe(0);
});

test("lookup: upstream failures answer with a reason and leak nothing about the upstream", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  const cases: [string, string][] = [
    [NOT_FOUND_404, "not_found"],
    [NOT_FOUND_STATUS0, "not_found"],
    [UPSTREAM_500, "offline"],
    [NO_NUTRIMENTS, "no_data"],
  ];
  for (const [code, reason] of cases) {
    const r = await lookup(B, code);
    expect(r.result, code).toMatchObject({ ok: false, reason });
    const msg = (r.result as { error: string }).error;
    expect(msg, code).not.toMatch(/127\.0\.0\.1|localhost|3102|stub-internal|openfoodfacts|status 5|500|stack|TypeError/i);
    expect(r.text).not.toMatch(/stub-internal|at fetchProduct|node_modules/);
  }
  expect((await foodsFor(B.id)).map((f) => f.barcode)).not.toEqual(expect.arrayContaining([NOT_FOUND_404, NOT_FOUND_STATUS0, UPSTREAM_500, NO_NUTRIMENTS]));
});

/* ------------------------------------------------------------------ */
/* Logging a scanned product                                           */
/* ------------------------------------------------------------------ */

test("addBarcodeEntryAction: another person's product, bad units, bad servings and foreign meals add nothing", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  before = await snapshot(A.id);
  const bEntries0 = (await entriesFor(B.id)).length;
  const bYogurt = (await foodsFor(B.id)).find((f) => f.barcode === YOGURT)!.id;
  const base = { date: todayB, mealName: "Breakfast", foodId: bYogurt, unit: "product", servings: 1 };
  const attempt = async (patch: Record<string, unknown>, label: string) => {
    const r = await callAction(B.page, NUTRITION, "addBarcodeEntryAction", [{ ...base, ...patch }]);
    expect(r.status, label).toBeLessThan(500);
    expect(r.result, label).toMatchObject({ ok: false });
    return (r.result as { error: string }).error;
  };

  // A's product (and A's product through the generic add-food path, both source ids).
  expect(await attempt({ foodId: aFoodId }, "A's foodId")).toMatch(/product/i);
  for (const sourceId of ["barcode", "saved"]) {
    const r = await callAction(B.page, NUTRITION, "addFoodEntryAction", [{ date: todayB, mealName: "Breakfast", sourceId, ref: aFoodId, servings: 1 }]);
    expect(r.result, sourceId).toMatchObject({ ok: false });
  }
  // A's meal as the target.
  await attempt({ mealId: aMealId }, "A's mealId");
  // Units outside the allowed set, and the maker's serving on a product that has none.
  for (const unit of ["kg", "", "PRODUCT", "100G", null, 7]) await attempt({ unit }, `unit ${JSON.stringify(unit)}`);
  // B has used its six misses of this minute on the lookup cases above; this one needs a seventh.
  test.setTimeout(150_000);
  await waitForLookupWindow(`barcode:${B.id}`, 6);
  const generic = await lookup(B, NO_SERVING);
  expect(generic.result).toMatchObject({ ok: true, data: { productServing: null } });
  expect(await attempt({ foodId: (generic.result as { data: { foodId: string } }).data.foodId }, "product unit without a serving")).toMatch(/serving/i);
  // Servings outside 0.05..50 or not a number.
  for (const servings of [-1, 0, 0.049, 50.01, 1e308, -1e308, "abc", "", null, {}, [2], true]) await attempt({ servings }, `servings ${JSON.stringify(servings)}`);
  // Dates and meal names outside the rules.
  for (const date of ["1999-12-31", "2099-01-01", "2026-02-31", "today", 20260105]) await attempt({ date }, `date ${JSON.stringify(date)}`);
  for (const mealName of ["", "M".repeat(41), null]) await attempt({ mealName }, `mealName ${JSON.stringify(mealName)}`);
  for (const foodId of ["not-a-uuid", crypto.randomUUID(), "", null]) await attempt({ foodId }, `foodId ${JSON.stringify(foodId)}`);

  expect((await entriesFor(B.id)).length).toBe(bEntries0);
  expect(await snapshot(A.id)).toEqual(before);

  // Positive control: two pots of B's own yogurt.
  const ok = await callAction(B.page, NUTRITION, "addBarcodeEntryAction", [{ ...base, servings: 2 }]);
  expect(ok.result).toMatchObject({ ok: true });
  const added = (await entriesFor(B.id)).at(-1)!;
  expect(added).toMatchObject({ name: "Greek yogurt, 0% fat", servings: 2, calories: 201, source: "barcode", food_id: bYogurt });
  // Editing it to an impossible amount is refused; the stored row keeps its value.
  const edit = await callAction(B.page, NUTRITION, "updateEntryServingsAction", [{ entryId: added.id, servings: 1e9 }]);
  expect(edit.result).toMatchObject({ ok: false });
  expect((await entriesFor(B.id)).at(-1)!.servings).toBe(2);
});

/* ------------------------------------------------------------------ */
/* The scan page                                                       */
/* ------------------------------------------------------------------ */

test("scan page: anonymous visitors are sent to login; params are sanitised; the back link stays on /nutrition", async () => {
  const anon = await A.ctx.browser()!.newContext();
  const r = await anon.request.get(`${ORIGIN}/nutrition/scan?meal=Lunch&date=2026-01-05`, { maxRedirects: 0 });
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location!, ORIGIN).href).toBe(`${ORIGIN}/login?next=${encodeURIComponent("/nutrition/scan?meal=Lunch&date=2026-01-05")}`);
  await anon.close();

  const n0 = stub?.calls.length ?? 0;
  let dialogs = 0;
  B.page.on("dialog", (d) => {
    dialogs++;
    void d.dismiss();
  });
  const hostile = new URLSearchParams({
    meal: `<script>alert(1)</script>${"M".repeat(100)}`,
    date: "javascript:alert(1)//2099-01-01",
    mealId: "../../admin",
    code: "<img src=x onerror=alert(1)>",
  });
  await B.page.goto(`/nutrition/scan?${hostile}`);
  await expect(B.page.getByRole("heading", { level: 1, name: /scan a\s*barcode/i })).toBeVisible();
  // The eyebrow shows the meal as text, cut to 40 characters.
  const eyebrow = B.page.getByText(/^Add to </);
  await expect(eyebrow).toBeVisible();
  const eyebrowText = (await eyebrow.textContent()) ?? "";
  expect(eyebrowText.startsWith("Add to <script>alert(1)</script>")).toBe(true);
  expect(eyebrowText.length).toBeLessThanOrEqual("Add to ".length + 40);
  expect(await B.page.locator('img[src="x"]').count()).toBe(0);
  expect(dialogs).toBe(0);
  // Back link: today's date, never the injected one; no link leaves the origin.
  const back = B.page.locator('a[href^="/nutrition"]').first();
  await expect(back).toHaveAttribute("href", `/nutrition?date=${todayB}`);
  const hrefs = await B.page.locator("a[href]").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? ""));
  expect(hrefs.filter((h) => /^(javascript:|https?:\/\/(?!localhost|127\.0\.0\.1))/i.test(h))).toEqual([]);
  // A code that is not digits triggers no lookup.
  expect(stub?.calls.length ?? 0).toBe(n0);

  // Other date shapes fall back to today as well.
  for (const date of ["2026-02-31", "2099-12-31", "1999-01-01", "%00"]) {
    await B.page.goto(`/nutrition/scan?date=${date}`);
    await expect(B.page.locator('a[href^="/nutrition"]').first()).toHaveAttribute("href", `/nutrition?date=${todayB}`);
  }
});

/* ------------------------------------------------------------------ */
/* Static files, proxy exclusions, service worker                      */
/* ------------------------------------------------------------------ */

test("static files: intended files only, no listing, no traversal, no dynamic route reached through /vendor or /licenses", async () => {
  const anon = await A.ctx.browser()!.newContext();
  const get = (ctx: BrowserContext, path: string) => ctx.request.get(`${ORIGIN}${path}`, { maxRedirects: 0 });

  // What must be served.
  const wasm = await get(anon, "/vendor/zxing/zxing_reader.wasm");
  expect(wasm.status()).toBe(200);
  expect(wasm.headers()["content-type"]).toContain("application/wasm");
  for (const f of ["barcode-detector", "react-body-highlighter", "zxing-cpp"]) {
    const lic = await get(anon, `/licenses/${f}.txt`);
    expect(lic.status(), f).toBe(200);
    expect(lic.headers()["content-type"], f).toContain("text/plain");
    expect(lic.headers()["x-content-type-options"], f).toBe("nosniff");
  }
  const sw = await get(anon, "/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["cache-control"]).toBe("no-cache, no-store, must-revalidate");
  expect(sw.headers()["service-worker-allowed"]).toBe("/");

  // No directory listing: the folder URLs resolve to a redirect, then a login redirect (anonymous)
  // or the not-found page (signed in) that names no files.
  for (const dir of ["/vendor/", "/vendor", "/vendor/zxing/", "/licenses/", "/licenses"]) {
    const r = await get(anon, dir);
    expect([307, 308], dir).toContain(r.status());
    const asUser = await A.page.request.get(`${ORIGIN}${dir}`);
    expect(asUser.status(), dir).toBe(404);
    expect(await asUser.text(), dir).not.toMatch(/zxing_reader|barcode-detector\.txt|Index of/i);
  }

  // Traversal and smuggling variants never return a 200 that is not the static file itself. Variants
  // the server normalises (`%2e%2e` is a dot segment) land on the real route with its real guard:
  // anonymous must still be refused there, which proves the proxy exclusion opened nothing.
  const variants = [
    "/vendor/..%2f..%2f.env.local",
    "/vendor/zxing/..%2f..%2f..%2fsrc%2fproxy.ts",
    "/vendor/..%5c..%5c.env.local",
    "/vendor/..;/api/export",
    "/vendor/..%2fapi%2fexport",
    "/vendor/..%2fnutrition",
    "/vendor/%252e%252e/nutrition",
    "/vendor/zxing/..%2f..%2fnutrition",
    "/licenses/..%2fpackage.json",
    "/licenses/zxing-cpp.txt%00.html",
    "/_next/static/..%2f..%2f.env.local",
  ];
  for (const ctx of [anon, A.ctx]) {
    for (const v of variants) {
      const r = await get(ctx, v);
      const body = r.status() === 200 ? await r.text() : "";
      expect(r.status(), v).not.toBe(200);
      expect(body, v).not.toMatch(/DATABASE_URL|ADMIN_PASSWORD|"dependencies"|export function proxy/);
    }
  }
  for (const v of ["/vendor/%2e%2e/%2e%2e/.env.local", "/vendor/%2e%2e/api/export", "/vendor/%2e%2e/nutrition", "/licenses/%2e%2e/admin", "/vendor/%2e%2e/dev/mail"]) {
    const r = await get(anon, v);
    expect([307, 401, 404], v).toContain(r.status());
    if (r.status() === 307) expect(r.headers().location, v).toContain("/login?next=");
    const signedIn = await get(A.ctx, v);
    expect(await signedIn.text(), v).not.toMatch(/DATABASE_URL|ADMIN_PASSWORD|token=/);
  }
  await anon.close();
});

test("service worker: nothing under /vendor/ can be a page, so its cache-first bucket cannot hold user HTML", async () => {
  // Signed in: anything that 200s under /vendor/ must be the static asset type, never text/html.
  for (const p of ["/vendor/zxing/zxing_reader.wasm", "/vendor/zxing/zxing_reader.wasm?x=1", "/vendor/..%2fnutrition", "/vendor/%252e%252e/history", "/vendor/zxing/..%2f..%2fhistory"]) {
    const r = await A.page.request.get(`${ORIGIN}${p}`, { maxRedirects: 0 });
    if (r.status() === 200) expect(r.headers()["content-type"], p).not.toContain("text/html");
  }
  // The worker's own rules (read from the served script): assets are only /_next/static, /icons, /vendor;
  // API responses are never cached; pages are network-first and the user cache is dropped on sign-in/out.
  const src = await (await A.page.request.get(`${ORIGIN}/sw.js`)).text();
  expect(src).toMatch(/startsWith\("\/vendor\/"\)/);
  expect(src).toMatch(/startsWith\("\/api\/"\)\) return;/);
  expect(src).toMatch(/clear-user-cache/);
  expect(src).toMatch(/!res\.redirected/);
});

/* ------------------------------------------------------------------ */
/* Dev mailbox (X-10)                                                   */
/* ------------------------------------------------------------------ */

test("dev mailbox: anonymous 307 to login, plain user sees no mail or tokens, admin reads it", async () => {
  const anon = await A.ctx.browser()!.newContext();
  const r = await anon.request.get(`${ORIGIN}/dev/mail`, { maxRedirects: 0 });
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location!, ORIGIN).href).toBe(`${ORIGIN}/login?next=%2Fdev%2Fmail`);
  await anon.close();

  const asUser = await A.page.request.get(`${ORIGIN}/dev/mail`, { maxRedirects: 0 });
  expect([200, 404]).toContain(asUser.status());
  const body = await asUser.text();
  expect(body).not.toMatch(/token=/);
  expect(body).not.toMatch(/Confirm your email for DATUM|Reset your DATUM password|You already have a DATUM account/);
  expect(body).not.toMatch(/>To [^<]*@/);
  // also through the RSC fetch a client-side navigation would make
  const rsc = await A.page.request.get(`${ORIGIN}/dev/mail`, { headers: { RSC: "1" }, maxRedirects: 0 });
  expect(await rsc.text()).not.toMatch(/token=/);

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  test.skip(!email || !password, "ADMIN_EMAIL / ADMIN_PASSWORD not set");
  const admin = await newContext(A.ctx.browser()!);
  await signIn(admin.page, email!, password!);
  await admin.page.goto("/dev/mail");
  await expect(admin.page.getByRole("heading", { level: 1, name: /dev mailbox/i })).toBeVisible();
  await expect(admin.page.getByText(/Confirm your email for DATUM/).first()).toBeVisible();
  await admin.ctx.close();
});

/* ------------------------------------------------------------------ */
/* Restyled flows: onboarding, programs, body, export                  */
/* ------------------------------------------------------------------ */

test("programs: unpublished programs cannot be started by either entry point; bad schedules are refused", async () => {
  const unpublished = (await rows<{ id: string }>("select id from programs where status != 'published' and deleted_at is null limit 1"))[0]?.id ?? crypto.randomUUID();
  const published = (await rows<{ id: string; days_per_week: number }>("select id, days_per_week from programs where status = 'published' and deleted_at is null limit 1"))[0];
  const enrolments = async () => (await rows("select id from program_enrollments where user_id = ?", [B.id])).length;
  const e0 = await enrolments();

  const rec = await callAction(B.page, ONBOARDING, "startRecommendedAction", [unpublished]);
  expect(rec.result).toMatchObject({ error: expect.stringMatching(/no longer available/i) });
  const start = await callAction(B.page, PROGRAMS, "startProgramAction", [{ programId: unpublished, trainingWeekdays: [1, 3, 5], startDate: todayB }]);
  expect(start.result).toMatchObject({ error: expect.stringMatching(/no longer available/i) });
  for (const [patch, label] of [
    [{ trainingWeekdays: Array(published.days_per_week).fill(1) }, "duplicate weekdays"],
    [{ trainingWeekdays: [0, 8] }, "weekdays out of range"],
    [{ startDate: "2099-01-01" }, "start too far ahead"],
    [{ startDate: "2020-01-01" }, "start in the past"],
    [{ startDate: "2026-13-45" }, "impossible date"],
    [{ startDate: "today" }, "not a date"],
  ] as [Record<string, unknown>, string][]) {
    const r = await callAction(B.page, PROGRAMS, "startProgramAction", [{ programId: published.id, trainingWeekdays: [1, 3, 5].slice(0, published.days_per_week), startDate: todayB, ...patch }]);
    expect(r.status, label).toBeLessThan(500);
    expect(r.result, label).toMatchObject({ error: expect.any(String) });
  }
  expect(await enrolments()).toBe(e0);
  // Onboarding answers outside the rules do not mark the profile onboarded.
  const onb = await callAction(B.page, ONBOARDING, "saveOnboardingAction", [{ goal: "build_muscle", experience: "beginner", daysPerWeek: 7, equipment: ["barbell"], location: "home_gym", units: "metric", bodyweight: 80, heightCm: 180 }]);
  expect(onb.result).toMatchObject({ error: expect.any(String) });
  const onb2 = await callAction(B.page, ONBOARDING, "saveOnboardingAction", [{ goal: "build_muscle", experience: "beginner", daysPerWeek: 3, equipment: ["barbell"], location: "home_gym", units: "metric", bodyweight: -80, heightCm: 999 }]);
  expect(onb2.result).toMatchObject({ error: expect.any(String) });
  expect((await rows<{ onboarded_at: number | null }>("select onboarded_at from profiles where user_id = ?", [B.id]))[0]?.onboarded_at ?? null).toBeNull();
});

test("body: A's progress photo cannot be deleted or re-used by B; export of A holds nothing of B's", async () => {
  before = await snapshot(A.id);
  const del = await callAction(B.page, BODY, "deleteProgressPhotoAction", [aPhotoId]);
  expect(del.result).toMatchObject({ error: expect.stringMatching(/not found/i) });
  const reuse = await callAction(B.page, BODY, "addProgressPhotoAction", [{ uploadId: aUploadId, date: todayB, pose: "front" }]);
  expect(reuse.result).toMatchObject({ error: expect.any(String) });
  for (const id of [aPhotoId, "x".repeat(65), ""]) {
    const r = await callAction(B.page, BODY, "deleteBodyEntryAction", [id]);
    expect(r.result, id.slice(0, 10)).toMatchObject({ error: expect.any(String) });
  }
  expect((await rows<{ deleted_at: number | null }>("select deleted_at from progress_photos where id = ?", [aPhotoId]))[0].deleted_at).toBeNull();
  expect(await rows("select id from progress_photos where user_id = ?", [B.id])).toHaveLength(0);
  expect(await snapshot(A.id)).toEqual(before);

  // X-15: dates must be real calendar days. A photo on "2026-02-31" (shape-valid, impossible) is refused...
  const up = await api(B.page, "POST", "/api/uploads", { multipart: { purpose: "progress_photo", file: { name: "b.png", mimeType: "image/png", buffer: TINY_PNG } } });
  expect(up.status()).toBe(200);
  const bUploadId = (await up.json()).id;
  for (const date of ["2026-02-31", "2026-13-01", "2026-00-10"]) {
    const r = await callAction(B.page, BODY, "addProgressPhotoAction", [{ uploadId: bUploadId, date, pose: "front" }]);
    expect(r.result, date).toMatchObject({ error: expect.stringMatching(/valid date/i) });
  }
  expect(await rows("select id from progress_photos where user_id = ?", [B.id])).toHaveLength(0);
  // ...and so is a weigh-in whose date input was retyped to send an impossible day.
  await B.page.goto("/body");
  const dateInput = B.page.locator('input[name="date"]');
  await dateInput.evaluate((el) => {
    (el as HTMLInputElement).type = "text";
    (el as HTMLInputElement).removeAttribute("max");
  });
  await dateInput.fill("2026-02-31");
  await B.page.locator('input[name="weight"]').fill("80");
  await B.page.getByRole("button", { name: /save weigh-in/i }).click();
  await expect(B.page.getByText(/enter a valid date/i)).toBeVisible();
  expect(await rows("select id from body_metrics where user_id = ? and date = '2026-02-31'", [B.id])).toHaveLength(0);

  // Export isolation in the other direction: B's rows never appear in A's export.
  const marker = `intruder-${Math.random().toString(36).slice(2, 10)}`;
  expect((await callAction(B.page, NUTRITION, "quickAddEntryAction", [{ date: todayB, mealName: "Lunch", name: marker, calories: 1, proteinG: 0, carbsG: 0, fatG: 0, saveAsFood: true }])).result).toMatchObject({ ok: true });
  const exp = await api(A.page, "GET", "/api/export");
  expect(exp.status()).toBe(200);
  const text = await exp.text();
  expect(text).not.toContain(marker);
  expect(text).not.toContain(B.id);
  expect(text).not.toContain(B.email);
  expect(text).toContain("Oats r2");
  expect(text).not.toMatch(/password_hash|scrypt\$/);
});

/* ------------------------------------------------------------------ */
/* Lookup rate limits (last: it drains the shared minute)              */
/* ------------------------------------------------------------------ */

test("lookup limits: one person gets half the shared minute, the rest stays free for others; hits and bad codes stay free", async () => {
  test.skip(!stub, "FOOD_LOOKUP_BASE_URL does not point at a local stub");
  test.setTimeout(150_000);
  // A needs its cached product for the "hits stay free" check (set by the first case; fetched here
  // when this case runs alone).
  if (!aFoodId) aFoodId = ((await lookup(A, YOGURT)).result as { data: { foodId: string } }).data.foodId;
  // Start from fresh windows, shared and B's own (the cases above spent part of this minute), so
  // the burst below measures the limiter itself.
  await waitForLookupWindow("barcode:all");
  await waitForLookupWindow(`barcode:${B.id}`);
  const n0 = stub!.calls.length;
  // Twenty misses at once from one account: one person gets half of the shared twelve (X-14).
  const burst = await Promise.all(Array.from({ length: 20 }, () => lookup(B, freshCode())));
  const okCount = burst.filter((r) => (r.result as { ok: boolean }).ok).length;
  const limited = burst.filter((r) => (r.result as { reason?: string }).reason === "rate_limited").length;
  const fetched = stub!.calls.length - n0;
  const note = `20 concurrent misses: ${okCount} served, ${limited} rate-limited, ${fetched} upstream fetches`;
  test.info().annotations.push({ type: "note", description: note });
  console.log(`[security-round2] ${note}`);
  expect(okCount + limited).toBe(20);
  // The limiter is a single atomic statement, so the burst gets exactly B's share, never more.
  expect(okCount).toBe(6);
  expect(fetched).toBe(okCount);
  // B's share is spent: B is refused with the retry time and nothing is fetched...
  const n1 = stub!.calls.length;
  expect((await lookup(B, freshCode())).result).toMatchObject({ ok: false, reason: "rate_limited", error: expect.stringMatching(/try again in \d+ seconds/i) });
  expect(stub!.calls.length).toBe(n1);
  // ...but A still gets the other half of the minute.
  expect((await lookup(A, freshCode())).result).toMatchObject({ ok: true });
  expect(stub!.calls.length).toBe(n1 + 1);
  // Cache hits and invalid codes are free during the limit.
  expect((await lookup(A, YOGURT)).result).toMatchObject({ ok: true, data: { foodId: aFoodId } });
  expect((await lookup(A, "5000112637921")).result).toMatchObject({ ok: false, reason: "invalid" });
  expect(stub!.calls.length).toBe(n1 + 1);
  const all = (await rows<{ count: number }>("select count from rate_limits where key = 'barcode:all'"))[0];
  expect(all.count).toBe(okCount + 1);
});
