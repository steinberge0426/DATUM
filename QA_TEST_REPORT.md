# DATUM — QA test report

Date: 2026-12-01 · Build under test: branch `main` (post design-system commit `d9cd2f2` + QA fixes) · Environment: local dev server (Next.js 16, Turbopack) on `http://localhost:3000` with the seeded SQLite database, plus a production build (`next build` / `next start`) on port 3001 for the service-worker and header checks.

Companion files (screenshots under `test-results/` are git-ignored and regenerated on every run, so the "before" captures are not kept): [BUG_TRACKER.md](BUG_TRACKER.md) (every finding, generated from the four findings files) · `tests/qa/findings-services.md` (S-#) · `tests/qa/findings-e2e.md` (E-#) · `tests/qa/findings-security.md` (X-#) · `tests/qa/findings-visual.md` (V-#) · screenshots and metrics under `test-results/visual/`.

---

## 1. Application audit

**Routes (35 pages):** `/` home · `/workout` picker · `/workout/[id]` training mode · `/workout/[id]/summary` · `/programs`, `/programs/[slug]` · `/exercises`, `/exercises/[slug]`, `/exercises/new` · `/history`, `/history/[id]` · `/progress`, `/progress/records` · `/body` · `/nutrition` · `/notifications` · `/search` · `/profile` · `/settings` · `/onboarding`, `/onboarding/recommendations` · auth: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` · `/offline` · `/dev/mail` (development only) · admin: `/admin`, `/admin/programs`, `/admin/programs/new`, `/admin/programs/[id]` (builder), `/admin/exercises`, `/admin/exercises/new`, `/admin/exercises/[id]`.

**API routes (16):** `POST /api/workouts` (start, idempotent by client id) · `GET /api/workouts/[id]` · `POST …/finish`, `…/discard`, `…/exercises`, `…/exercises/[weId]/substitute` · `POST /api/sync` (set/exercise/workout ops, last-write-wins) · `GET /api/exercises/search`, `/api/exercises/[id]`, `…/history`, `…/substitutes` · `GET /api/export` · `POST/GET /api/uploads`, `/api/uploads/[id]` · `GET /api/admin/exercises/search` · `POST /api/cron/reminders` (secret-protected). Twelve server-action modules cover auth, onboarding, profile, settings, programs, history, body, nutrition, notifications, custom exercises and the admin console.

**Data model:** users/sessions/tokens · profiles/settings · exercises (+media, substitutions, custom per user) · programs → weeks → days → day-exercises → day-sets · enrollments · workouts → workout-exercises → workout-sets (soft deletes, client timestamps) · personal records · milestones · activity events · notifications · body metrics, progress photos · nutrition (foods, meals, entries, targets) · uploads · mail outbox · rate-limit buckets · community tables (`follows`, shared-workout visibility) with no UI.

**Auth and permissions:** scrypt passwords; opaque session cookie (`datum_session`, httpOnly, SameSite=Lax, Secure in production) looked up by SHA-256 in the sessions table; roles `user` / `coach` / `admin`; every page and API scopes queries by the session's user id; admin routes answer 404 to non-admins; mutating APIs require a same-origin `Origin`.

**Existing automated tests before this pass:** 98 Vitest cases (unit: progression, records, one-rm, schedule, units, nutrition, workout store, tempo; integration: auth, workouts, wave programs, nutrition, reminders). No browser tests.

### Feature status

| Feature | Status |
|---|---|
| Registration, email verification, sign in/out, password reset, session expiry, sign out everywhere | Fully implemented |
| Onboarding (goal, experience, equipment, frequency, bodyweight/height, units) → recommendations | Fully implemented |
| Program library, filters, detail, week structure, enrol with weekday choice and start date, leave, switch, restart | Fully implemented |
| Home: today's session, rest day, done today, make-up, not started, program complete, no program | Fully implemented (program-complete state wired during this pass, S-19) |
| Training mode: pre-filled recommendations, set logging, add/remove sets, child sets (drop/myo/rest-pause), notes, substitution, add exercise, skip, reorder, info/history sheets | Fully implemented |
| Autosave and offline: local persistence, outbox with coalescing/backoff, reload/second tab/sign-out recovery, idempotent replay | Fully implemented |
| Rest timer: auto-start, pause/resume, ±30 s, skip, next-set preview, notification | Fully implemented |
| Tempo prescription display + PACE pacer | Fully implemented (new this release) |
| Progression engine: double progression, RIR/RPE, top-set/back-off, % waves, deload, stall detection, plate rounding | Fully implemented |
| Personal records (weight / reps / est. 1RM), milestones, activity feed | Fully implemented |
| Workout summary and share card | Fully implemented |
| History (list, month calendar, detail, delete), exercise history, progress analytics, records page | Fully implemented |
| Body: weight, body fat, measurements, photos, ranges and charts | Fully implemented |
| Nutrition: meals, foods (built-in sources + custom), servings, copy meal, targets, day/week views | Fully implemented (secondary feature) |
| Custom exercises with media | Fully implemented |
| Admin console: overview, programs table, program builder (weeks/days/exercises/sets), exercise editor with media and substitutions | Fully implemented |
| PWA: manifest, icons, service worker (shell + visited pages + offline fallback), install prompt | Fully implemented — verified on a production build during this pass |
| Reminders cron job | Implemented, tested at the service level only |
| Community: follows, shared-workout visibility, `profileVisibility` setting | Not implemented (schema and a saved setting only; nothing reads them) |
| Food-source extension points | Not implemented (documented placeholders) |
| Light theme | Removed by design (dark only) |

---

## 2. Test environment and accounts

- Dev server reused by Playwright (`playwright.config.ts`, projects **mobile** = iPhone 13 and **desktop** = 1440×900); `.env.local` loaded for the seeded demo and admin credentials.
- **Controlled time:** `src/server/clock.ts` — every "today", window and workout start/finish honours a `datum_test_now` cookie (browser tests, paired with Playwright's fake `Date`) or `DATUM_TEST_NOW` (service tests); ignored in production. The 14-day and two-week simulations run on a fixed calendar starting Monday 2026-01-05 / 2026-10-05 (UTC).
- **Accounts:** USER A-type accounts created per spec (`qa+…@datum.test`) with program, history, records, body and nutrition data; USER B-type accounts created empty for ownership tests; the seeded **demo** account used read-only (one stray test workout from the design session was left open on it); the seeded **admin** account used for admin-only checks on content the tests created.
- Vitest integration suites use a fresh migrated SQLite file per test file.

---

## 3. What was executed

| Track | Method | Cases | Result |
|---|---|---:|---|
| Service-level daily routine and engine (`tests/integration/qa-*.test.ts`, `tests/unit/*`) | Vitest against the real services and DB; 14 consecutive simulated days on Dumbbell Foundations (Mon/Wed/Fri), progression, substitution, sync replay, program system, records, nutrition/body, concurrency, whole-DB integrity sweep after each suite | 166 (68 new) | **166 passed** |
| Browser daily-use journeys (`tests/e2e/day1…day7`, `week2`, `mobile-ux`, `desktop`, `smoke`) | Playwright, both projects, simulated clock, DB assertions after every action | 22 journey executions across the two projects | **all pass** (final suite state; see §4) |
| Security and API (`tests/e2e/api-*`, `security-*`) | Playwright requests and raw server-action replays as USER B against USER A's ids, admin boundary, auth/rate limits/CSRF/input, header checks | 56 (+2 production) | **all pass** |
| Visual/responsive (`tests/e2e/visual.spec.ts`) | 27 pages × 8 viewports (375, 390, 430, 812×375 landscape, 1024, 1280, 1440, 1920) + overlays + focus walk; 699 screenshots captured, all pages reviewed at 390 and 1440 and a sample at the other widths, the rest judged from overflow/tap-target/console metrics | 10 | **green**; 26 findings |
| Production build | `next build`, `next start`, `tests/e2e/sw.spec.ts` | 2 | **pass** — service worker registers and controls the page, offline fallback served, CSP/HSTS/X-Frame-Options/nosniff present |
| Static | `tsc --noEmit`, `eslint` | — | clean |

**Daily routine (Days 1–7, then week 2), all verified end to end:** register → verification mail (single-use link) → sign out/in → onboarding → library → enrol → correct session on the dashboard, survives reload → first workout (info/history sheets, changed load and reps, rest timer start/pause/+30/skip, add/remove set, note, next/prev, finish) → summary, history, exercise history, dashboard, program progress and records updated with exact DB rows (kg storage, unit conversion) → progression (increase only after criteria met; fewer reps → hold, never bumped) → substitution (program untouched, history shows the substitute, previous performance on the right lift) → interruption (reload, second tab, sign out/in, offline logging with queued state, aborted sync replay; exact set counts, no duplicates, timer resumes) → PR (banner, summary, records, exercise page, chart; Epley e1RM; no duplicates on reload/re-finish) → rest day (correct state, bodyweight log/edit/delete, meal add/edit/delete with exact totals) → second week (right slots and exercises, carry-over, streak, weekly stats, no duplicate records).

---

## 4. Results

- **Features tested:** 20 of the 22 feature areas above (community and food-source extension points are not implemented).
- **Test cases:** 166 Vitest + 81 Playwright test definitions (run on two device projects) + 2 production-build checks. Full Playwright regression run after the fix pass: see the line at the end of this section.
- **Bugs discovered:** 75 (S 26 · E 11 · X 12 · V 26).
- **Fixed and retested:** 47 (every High, 24 of 25 Medium). **Partially fixed:** 1 (X-2, counted as the open Medium). **Open:** 26 — 1 Medium (X-2's unproxied signup/reset buckets), 17 Low, 8 Cosmetic, 2 informational. None of the open items loses data or blocks a daily workflow; they are listed in §7.
- **Security issues:** 12 findings; the 3 Medium ones (open redirect via `?next`, spoofable rate-limit key / no per-account login throttle, password change not revoking other sessions) and the Medium-Low sync crash are fixed. No IDOR: every route, page and server action refused USER B's access to USER A's data with no row changed. Open: signup email enumeration (product trade-off), `/dev/mail` relying on `NODE_ENV`, verification token consumed on GET, HSTS to be confirmed at the TLS terminator.
- **Mobile issues:** landscape/keyboard squeeze (fixed with a compact timer and pager under 560 px height and `interactive-widget=resizes-content`), accessible names on warm-up/child rows and effort pickers (fixed), 32 px steppers (fixed), remaining Low items (12 px date links, 16 px disclosures, 40 px segmented controls, dock first in tab order).
- **Desktop issues:** admin editor horizontal overflow at 1024–1440 (fixed), admin tables clipping at 768–1180 (fixed), select chevrons (fixed), chart label collisions (fixed); open: 1024 px truncations, empty hero column on program pages, wide set tables on history detail.
- **Performance:** every page 564–724 ms at 1024/1280/1440/1920 on the dev server (warm routes), nothing over 2 s; zero console errors, failed requests or broken images at any width; set completion and rest timer are immediate (optimistic store). Not profiled: production response times under load.
- **Database:** integrity sweep after every service suite — no orphan workout-exercises/sets, no live children of deleted parents, consistent owner/exercise ids, no duplicate (workout, exercise, kind) records, one live workout per user, stored volume equals live sets, sane timestamps. Fixed in this pass: removed exercises leaving sets counting (S-11), parent-set delete orphaning children (S-10), double finish writing records twice (S-16), deleted workouts leaving later bests unrecorded (S-17), concurrent writes failing with `SQLITE_BUSY` (S-13 — write transactions are now queued and retried).
- **Could not be tested:** the admin builder and exercise editor as workflows (only access control, rendering and screenshots were exercised), the progress-photo upload UI, reorder/skip/add-exercise through the UI (covered at the service level), a real on-screen keyboard (approximated with a 60 %-height viewport), push notifications / wake lock / Web Share on real devices, Resend email delivery (outbox transport only), the reminders cron under a scheduler, multi-process writers against one SQLite file, Turso/remote libSQL, timezone or week-start changes mid-program, production load.

**Final regression (full `npx playwright test`, both projects, after every fix):** first full run 115 passed · 7 failed · 16 skipped (project gates and admin-credential gates) · 24 did not run. All seven failures were test-side consequences of fixes made during the pass — the shortened records-tile labels, the new global CSP masking the upload route's stricter sandbox policy (fixed by exempting `/api/uploads/` from the global header), and the dev server's lazily compiled server-action manifest after the config change (the harness now visits the importing page first) — and the 24 "did not run" were that suite's dependents. Each was corrected and the affected specs re-run green on both projects. **Clean full run after that: 146 passed · 0 failed · 16 skipped (project and admin-credential gates) · 0 did not run (19.8 min).** Vitest: 166/166. Production build checks: 2/2.

---

## 5. Notable bugs fixed (root causes)

| ID | What a daily user would have hit | Root cause → fix |
|---|---|---|
| S-2 (High) | A lift prescribed in two rep ranges on different days bounced 24 ↔ 26 kg forever | `recommend` judged last session against *today's* range; sets now carry the range they were prescribed |
| S-11 (High) | Removing an exercise mid-workout left its sets in totals, PRs and history | `exercise.delete` did not soft-delete the sets; a late op could revive them |
| S-12 (High) | Skipping a lift once reset its progression to the starting load and blanked "Previous" | skipped sessions were treated as exposures; now ignored |
| S-13 (High) | Two overlapping saves could lose one with `SQLITE_BUSY` | libsql gives each transaction its own connection with busy-timeout 0; write transactions are serialised in-process and retried |
| E-1 (High) | In landscape or with the keyboard up, the rest timer + dock covered the log button | compact timer/pager below 560 px height; viewport resizes with the keyboard |
| E-2 (Medium) | A set ticked while the network was down came back unticked after reload | merge trusted the server timestamp over the pending outbox; pending local edits now win |
| S-5/S-6 (Medium) | "Same load" rounded 12.5 kg to 12; 27.5 lb + 5 landed on 30 | plate-grid snapping on holds; 0.01 kg storage rounding |
| S-7/S-16 (Medium) | Double-tap start made two live workouts; double finish wrote records twice | idempotent start inside the transaction; finish re-reads status inside the transaction |
| X-1 (Medium) | A login link on the real domain could land on an attacker's site | `?next` with a tab/newline became `//evil`; strict `safeNext` |
| X-3 (Medium) | A stolen session survived a password change | `destroyOtherSessions()` on password change |
| V-1/V-2/V-3 | Admin editor scrolled sideways; select chevrons over the text; tables clipped | `whitespace-nowrap` inherited into a dropzone; tailwind-merge dropping background-position; `md:` grid narrower than its tracks |

---

## 6. Final acceptance workflow

Register → onboarding → program → today's workout → start → log weight and reps → complete sets → rest timer → navigate between exercises → interrupt and recover (reload, new tab, sign out/in, offline) → finish → summary → records → exercise history → progress charts → bodyweight → nutrition → return the next day → next workout correct: **passes** on both device projects with persistent data checked in the database at each step (`day1` … `day7`, `week2` specs). Service-worker registration and the offline fallback **pass** on the production build.

---

## 7. Open items (none blocking)

- **Medium:** X-2 — signup and reset-request rate limits are per client address; behind no reverse proxy the `X-Forwarded-For` hop count must be set (`TRUSTED_PROXY_HOPS`); login has a per-account bucket now.
- **Low (product calls or polish):** S-20 edits to a finished workout don't recompute records; S-21 out-of-range values are clamped rather than rejected at the API (bounded since X-4); X-8 signup reveals registered emails; X-10 `/dev/mail` and the QA clock override (`datum_test_now`) gated only by `NODE_ENV`; X-11 verification link acts on GET; V-11…V-17, V-21…V-24, V-26 responsive polish (hidden horizontal scroller, 1024 px truncations, small tap targets on admin and record dates, tab order, placeholder photo panels); E-11 est. 1RM shown plate-rounded.
- **Cosmetic:** S-22/23/25, V-18/19/20/25; V-20 (old product name in a seeded notification) disappears on re-seed.

---

## 8. Readiness assessment

**Ready for Beta Testing.**

The daily loop — enrol, see the right session, log it without losing anything, get a correct recommendation next time, see honest records and history — works reliably under controlled multi-week simulation, interruption and concurrency, with every High and all but one Medium finding fixed and retested, server-side ownership enforced everywhere it was probed, and the production build's offline behaviour confirmed. It is not yet a production candidate: rate limiting assumes a reverse proxy, a handful of Low security hardening items are open, real-device keyboard/push/share behaviour and a multi-process database have not been exercised, and the remaining responsive polish items should be closed with a design pass.
