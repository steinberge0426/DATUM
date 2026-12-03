# DATUM — end-to-end QA findings

Tester: a daily lifter walking through two weeks of **First Barbell** (Mon / Wed / Fri) with Playwright
(Chromium; projects `mobile` = iPhone 13, `desktop` = 1440×900) against the dev server on
http://localhost:3000. Every journey creates its own account (`<journey>+<id>@datum.test`) and drives the
simulated clock (`datum_test_now` cookie + Playwright clock) from **Monday 5 January 2026**.

Specs: `tests/e2e/day1-new-user.spec.ts` … `day7-rest-day.spec.ts`, `week2.spec.ts`, `mobile-ux.spec.ts`,
`desktop.spec.ts`. Shared code: `tests/e2e/fixtures.ts` (monotonic clock, per-test client identity for the
sign-up rate limiter, UTC) and `tests/e2e/flows.ts` (onboarding, enrolling, training-mode actions, whole
sessions, read-only DB lookups).

Run: `npx playwright test --output test-results/e2e-artifacts` (both projects). Evidence paths are under
`test-results/e2e-artifacts/<test-dir>/` (`test-failed-1.png`, `trace.zip`, `error-context.md`); desktop
timings in `test-results/desktop-page-timings.json`.

---

## Bugs

### E-1 Rest timer + dock cover the whole screen on short viewports (landscape, keyboard up)
- **Severity:** High
- **Location:** `src/features/workout/rest-timer.tsx`, `src/features/workout/workout-mode.tsx` (bottom dock)
- **Steps:** Start a session, tick a set so the rest timer shows. Rotate the phone (812×375) or focus a weight / rep input so the keyboard takes the lower ~40 % of an 812-px screen (viewport ≈ 487 px).
- **Expected:** The set being edited and its Log button stay reachable.
- **Actual:** The fixed dock was 72 px (pager) + ~200 px (timer figure, −30 / Skip / +30, Pause row) ≈ 272 px, plus the 56-px sticky header. In landscape that left ~49 px of content; with the keyboard up Playwright could not click "Set 3 reps" at all: `<div class="fixed inset-x-0 bottom-0 …"> subtree intercepts pointer events` (mobile-ux, step "375×812: training mode", first run — the click retried for the full 300 s against the dock, then the sticky header).
- **Root cause:** The timer always used its tall two-row layout, regardless of viewport height.
- **Fix:** Under `@media (max-height: 560px)` the timer collapses to one 48-px row (label + time, −30, Skip, +30, Pause) and the pager row shrinks from 72 to 56 px; nothing changes on tall screens. Dock now ≈ 108 px on short viewports.
- **Fix (cont.):** Below 640 px the Pause / Resume word becomes screen-reader-only in compact mode (icon + `aria-label` stay) so five cells fit 375 px without clipping.
- **Status:** Fixed + retested for landscape (812×375) and for any browser that shrinks the layout viewport for the keyboard (mobile-ux: 375 / 390 / 430 at 60 % height — focused input and Log button in viewport, `elementFromPoint` hits the button; screenshots `test-results/compact-812x375.png`, `test-results/compact-375x487.png`; no horizontal overflow). Partly open: iOS Safari and current Android Chrome resize only the *visual* viewport when the keyboard opens, so the media query does not fire there and the dock still covers ~270 px above the keyboard. Follow-up outside this suite's area: `interactive-widget=resizes-content` in the viewport meta (`src/app/layout.tsx`), or anchoring the dock to `visualViewport`.

### E-2 Unsynced set disappears from the screen after a reload when the server row looks newer
- **Severity:** Medium (data looks lost until the next full load; needs the device clock to run behind the server's, which is what the simulated January 2026 clock did against a December 2026 server)
- **Location:** `src/features/workout/store.ts` (`hydrate` → `mergeLocal`)
- **Steps:** With `/api/sync` failing (dead gym Wi-Fi), tick a set, reload the page.
- **Expected:** The ticked set is still ticked (it is in the outbox and will replay).
- **Actual:** The row came back unticked while the outbox still replayed it to the server, so UI and database disagreed (day5-interruption, step "a failing sync endpoint", first run). `mergeLocal` picked the server copy because it compared `clientUpdatedAt`, and a server-created set carries the server's `updatedAt` (`getWorkoutState` falls back to it), which beats a device clock that runs behind.
- **Root cause:** Last-write-wins by timestamp applied to rows that by definition have a queued, un-acknowledged local op.
- **Fix:** Sets with a pending `set.upsert` in the outbox always win the merge; the timestamp rule remains for everything else.
- **Status:** Fixed + retested (day5-interruption on both projects: reload with aborted sync, outbox replays once, DB has exactly one completed row per set, no duplicates).

### E-3 Warm-up (and drop / myo / rest-pause) rows share one accessible name
- **Severity:** Medium (accessibility / testability)
- **Location:** `src/features/workout/set-row.tsx`, `src/features/workout/workout-mode.tsx`
- **Steps:** Open a First Barbell session; inspect the two warm-up rows of Back Squat.
- **Expected:** Unique names: "Set warm-up 1 weight in kg", "Complete set warm-up 2".
- **Actual:** Both rows were "Set W weight in kg" / "Complete set W"; a screen-reader user cannot tell which warm-up they are editing, and strict locators fail (day2, first run).
- **Root cause:** The visible label ("W", "D", "M", "RP") was reused as the accessible name.
- **Fix:** `SetRow` takes a `warmupIndex` and builds a separate `name` ("warm-up 1", "drop after 2") for every `aria-label`; the visible label is unchanged.
- **Status:** Fixed + retested (day2, day5).

### E-4 Every effort picker is named "Reps in reserve"; duplicate `id="effort-label"`
- **Severity:** Medium (accessibility)
- **Location:** `src/features/workout/set-row.tsx` (`EffortPicker`)
- **Steps:** Tick two sets of one exercise.
- **Expected:** Each `radiogroup` says which set it rates; ids are unique.
- **Actual:** Two groups named "Reps in reserve" and two elements with `id="effort-label"` (day3, first run: strict-mode violation).
- **Fix:** The group is now "Reps in reserve for set 2" / "Rate of perceived exertion for set 2"; the unused id was removed.
- **Status:** Fixed + retested (day3, day6, week2).

### E-5 Sync state has no accessible text on phones
- **Severity:** Low (accessibility)
- **Location:** `src/features/workout/workout-mode.tsx` (`SyncIndicator`)
- **Expected:** "Saved" / "Saving set…" are announced even when only the icon fits.
- **Actual:** The text was `hidden sm:inline`, so under 640 px the live region held an unlabeled icon.
- **Fix:** `sr-only sm:not-sr-only` (same visual).
- **Status:** Fixed + retested (day5 asserts "Saved", "Offline · n queued" on the mobile project).

### E-6 Inline weight / rep stepper buttons are 32 px wide
- **Severity:** Low (tap target in phone landscape and on tablets)
- **Location:** `src/features/workout/set-row.tsx` (`NumberField`, the `sm:flex` −/+ buttons)
- **Actual:** 32 × 56 px (mobile-ux, "812×375 landscape weight stepper width", first run).
- **Fix:** `w-8` → `w-11` (44 px).
- **Status:** Fixed + retested.

### E-7 Recommendations heading reads "Your bestmatch"
- **Severity:** Cosmetic (accessibility)
- **Location:** `src/app/(app)/onboarding/recommendations/page.tsx`
- **Actual:** Two block spans with no whitespace: screen readers and `textContent` get "Your bestmatch" (day1, first run).
- **Fix:** Space inside the first span; layout unchanged.
- **Status:** Fixed + retested.

### E-8 Dashboard says "Log a weigh-in" under the weigh-in logged today
- **Severity:** Cosmetic
- **Location:** `src/app/(app)/page.tsx` (`Snapshot`)
- **Actual:** "82.5 kg — Log a weigh-in" right after onboarding with a bodyweight.
- **Fix:** Hint reads "Latest weigh-in" when a value exists but no 30-day delta yet.
- **Status:** Fixed + retested (day1).

### E-9 "PRs / 30 days", "Volume / 7 days" and "Last 90 days" use the wall clock, not the app clock
- **Severity:** Low (wrong under the test clock; in production only an inconsistency with the timezone-aware "today")
- **Location:** `src/server/services/today.ts` lines 195–196 (`since30`, `since7` from `Date.now()`), `src/server/services/analytics.ts` line 277 (`since90`)
- **Steps:** With the clock at January 2026, set a PR on Fri 9 Jan; open the home page.
- **Expected:** "PRs / 30 days 1", "Volume / 7 days 900 kg" (Monday's 600 kg are still inside the window), Records "Last 90 days 1".
- **Actual:** All stay at 0 because the window is measured from the real December 2026 date; every other "today" (schedule, week strip, history calendar, streak) honours `src/server/clock.ts`.
- **Fix:** needs src/server (route those windows through `now()` from `@/server/clock`). Test parked as `day6-pr.spec.ts › dashboard PR and volume tiles follow the app clock` (`test.skip` with the reason).
- **Status:** Fixed + retested — `today.ts` and `analytics.ts` window on the app clock (S-1); the parked check in `day6-pr.spec.ts` runs.

### E-10 Rest timer's "Next" names an untouched warm-up after a working set
- **Severity:** Low (UX)
- **Location:** `src/features/workout/workout-mode.tsx` (`nextSetLabel`)
- **Steps:** Skip the warm-ups, tick working set 1.
- **Actual:** "Next: Back Squat, 30 × 8" (the first warm-up) although the lifter is clearly on working sets (exploration run aria snapshot: `timer "Rest timer, 03:00 remaining"` → "Next Back Squat, 30 × 8").
- **Expected:** The first unticked set *after* the one just logged, falling back to earlier ones only when nothing follows.
- **Fix:** product call; not changed (the warm-ups may be intentional reminders).
- **Status:** Fixed, not retested by an automated assertion — `nextSetLabel` prefers the first open set after the last logged one; verified by reading the code path only.

### E-11 Previous e1RM and the gain are plate-rounded on the summary ("was 46.75 kg · +13.25")
- **Severity:** Cosmetic
- **Location:** `src/app/(focus)/workout/[id]/summary/page.tsx` (`recordWas`); the same formatter (`formatWeight` → `roundDisplayWeight`, 0.25 kg / 0.5 lb steps) is used on `/progress/records`, `/history/[id]` and the exercise page
- **Steps:** Baseline bench 40 × 5 on Monday, then 50 × 6 on Friday; open the summary.
- **Expected:** Epley for 40 × 5 is 46.67 kg, so "was 46.7 kg · +13.3" (an estimate is not a loadable weight).
- **Actual:** "was 46.75 kg · +13.25": the previous value and the difference are each rounded to the nearest plate step before display (consistent with each other and with the 60 kg headline, but not with the formula). `day6-pr.spec.ts` asserts the rounded text and says why.
- **Fix:** product call — format est_1rm values with one decimal everywhere, or keep plate rounding; not changed (touches four pages' number formatting).
- **Fix (round 3):** `formatEstimate` / `formatEstimateValue` in `src/domain/units.ts` print estimates to one decimal with no plate rounding; used for every estimated 1-rep max (summary record, was / gain, records page, progress, exercise page, workout history sheet, record pop-up). Loadable weights keep plate rounding. The summary now reads "Was 46.7 kg +13.3 kg"; `day6-pr.spec.ts` updated, unit tests in `tests/unit/set-format.test.ts`.
- **Status:** Fixed (round 3, owner decision: show the formula value). Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): `day6-pr.spec.ts` (2 tests) passes on mobile and desktop with "Was 46.7 kg +13.3 kg"; `/progress` screenshots show estimates to one decimal (373.3 lb, best 385.8 lb).

### E-18 — Editing a scanned entry's servings previews 151 kcal, saves 150
- **Severity:** Cosmetic
- **Location:** `src/features/nutrition/edit-entry-sheet.tsx` (preview), `src/server/services/nutrition.ts` (`updateEntryServings`)
- **Steps:** On `/nutrition`, log a scanned Greek yogurt (59 kcal per 100 g) as 2 × "1 pot (170 g)" (stored 201 kcal), open the entry and type 1.5 servings.
- **Expected:** The preview shows what Save stores.
- **Actual:** The preview read "Calories 151"; the saved entry and the meal total read 150.
- **Root cause:** Two calculations. The sheet rescaled the stored, rounded total (`rescaleEntry`: 201 × 0.75 = 150.75 → 151); the server recomputes from the product's per-100 g values (S-32, `macrosFor`: 59 × 1.7 × 1.5 = 150.45 → 150). Common foods take the same recompute path, so their preview could drift too.
- **Fix:** One calculation for both. `macrosForServings(entry, basis, servings)` and the `ServingBasis` type in `src/domain/barcode.ts`; `servingBasis()` in `src/server/services/nutrition.ts` picks the basis (catalogue per-100 g + portion grams for a common food, product per-100 g + serving grams for a scanned product, a saved food's per-serving values, else none: rescale the entry). `updateEntryServings` saves with it, and `getNutritionDay` sends it on each entry (`NutritionEntryView.basis`) so the edit sheet previews with it. Note: this ID was given as E-12, which was already taken (carries), so it is filed as E-18.
- **Tests:** `tests/unit/barcode.test.ts > servings edit preview (E-18)`; `tests/integration/barcode-actions.test.ts > the edit sheet's preview equals what the save stores (QA E-18)` and the common-food check in `tests/integration/common-foods.test.ts`; `day7-nutrition-scan.spec.ts` now expects 150 for the preview and for the saved row.
- **Status:** Fixed + retested (round 3): unit and integration tests pass; `day7-nutrition-scan.spec.ts` passes on mobile and desktop against the :3100 dev server (preview "Calories 150", meal 150 kcal, row 150, copy to the next day 150).

### Observations that are not bugs
- Round 3 browser retest (2026-12-03): `admin-accounts.spec.ts` failed on its second project run (desktop after mobile) with a strict-mode violation: the mobile run had left a second "Coach Check" account, and the spec looked the role menus up page-wide by name. The app was right; the spec now checks this run's rows only (by position and email). Passes on mobile and desktop.
- Round 3 browser retest: one sign-in in `visual.spec.ts`'s setup (right after source edits had recompiled the server) posted an empty email ("Enter a valid email address."); the immediate rerun passed and no other sign-in of the ~40 in this retest failed. Not reproduced; noted only.
- `api-ownership.spec.ts` (another agent) failed in its `beforeAll` on the mobile project during the full run (`locator.check: Clicking the checkbox did not change its state` on `input[name="primaryMuscles"]`, an `sr-only` checkbox clicked with force) and its 18 dependents "did not run"; it passed on desktop and passed when rerun alone on mobile afterwards, so it is intermittent. Not in this suite's scope.
- `npx tsc --noEmit` is clean for the whole repository at hand-off (an earlier run showed a transient syntax error in `tests/e2e/security-auth.spec.ts`, since fixed by its owner).
- Playwright empties its output directory on every run, so the `test-failed-1.png` / `trace.zip` of the first-run failures quoted above are gone; the quoted error text is the evidence. Durable artefacts: `test-results/compact-812x375.png`, `test-results/compact-375x487.png`, `test-results/desktop-page-timings.json`.
- Next.js' dev-tools badge ("N") overlaps the Prev button in the dock on phones. Dev only.
- Sheets measured 4–6 px below the viewport bottom when inspected during their 220-ms rise animation (translateY 6px → 0); after the animation they fit. The spec waits it out.
- First visit of a route in dev is a Turbopack compile (several seconds); timings below are warm.

---

## Test cases

| Spec | Mobile (iPhone 13) | Desktop (1440×900) |
|---|---|---|
| day1-new-user — register, /dev/mail verification link (single use), sign out / in, onboarding (metric, 82.5 kg, 180 cm), library, week-1 schedule, enrol, dashboard, reload, profile / settings, DB rows | pass | pass |
| day2-first-workout — imperial; info / history sheets; change load + target reps (later sets and warm-ups follow); rest timer start / pause / +30 / skip; add + remove set; note; next / prev; finish 52 min, 11 sets, 5,145 lb, 0 PR; history, e1RM 162 lb, dashboard, program progress; `weight_kg = lb × 0.45359237` | pass | pass |
| day3-progression — squat 60 → 65 → 70 → 75 after clean sessions; bench changed 42.5 → 45; row 42.5 × 3 reps → next week 40 ("Reps fell to 3"), never 45 | pass | pass |
| day4-substitution — barbell → dumbbell bench (coach pick); history shows the substitute, program week unchanged; `original_exercise_id` set; previous performance stays on the barbell bench (40 × 5 → 42.5) | pass | pass |
| day5-interruption — reload, second tab, sign out / in, offline (two sets queued → "Saved" after reconnect), aborted `/api/sync` + reload replay; rest timer resumes at 02:30; exactly 5/5/5/2 set rows, no duplicates | pass | pass |
| day6-pr — baseline not celebrated; 50 × 6 bench = live PR banner; summary "01 PR", "60 kg", "was 46.75 kg · +13.25"; records page, exercise page, progress chart; reload / re-finish adds no rows | pass | pass |
| day6-pr — dashboard PR / volume tiles follow the app clock | skipped (E-9) | skipped (E-9) |
| day7-rest-day — Tuesday home ("Recover today", next = Day B tomorrow, week strip, 1/3), yesterday's workout reachable; bodyweight log → edit (same row) → delete (soft); quick-add Oats 380 kcal → 1.5 servings 570 kcal → remove; totals in UI and DB | pass | pass |
| week2 — six sessions on the right slots (W1 D1 … W2 D3), right exercises per day, squat carry-over 60 → 85, no duplicate workouts, 6/36 · 17 %, streak 02 weeks, 3/3 sessions, Mon 19 = W3 D1 at 90 kg | pass | pass |
| mobile-ux — 375 / 390 / 430 / 812×375: tap targets ≥ 44 px (log, dock, timer, card actions, inputs), inputs usable, keyboard scenario, three sheets fit, bottom nav + More sheet, no horizontal overflow on 15 pages | pass | skipped (phone only) |
| desktop — 1024 / 1280 / 1440 / 1920: sidebar rail, two-column dashboard, charts (progress, exercise, body), program pages side by side, centred training mode, no overflow, timings, console errors | skipped (desktop only) | pass |
| smoke (existing) | pass ×2 | pass ×2 |

Totals for this suite (final state): **22 executed, 22 passed, 0 failed, 4 skipped** (2 project gates, 2 parked on E-9).
Full repository run `npx playwright test` (both projects, 19 min): 123 passed, 3 failed, 12 skipped, 18 did not run —
the 3 failures were day2 (×2, a locator the compact timer had just invalidated; fixed and re-run green on both
projects) and `api-ownership` (another agent's setup failure on mobile); the "did not run" are its dependents.

Bugs: **11 found, 8 fixed + retested, 3 open** (E-9 needs src/server, E-10 and E-11 are product calls); E-1 is fixed for landscape and partly open for the keyboard-up case on real phones (needs `src/app/layout.tsx`).

## Performance (desktop spec, warm routes, dev server with Turbopack, `page.goto` until `load` + network idle)

| Page | 1024 | 1280 | 1440 | 1920 |
|---|---|---|---|---|
| / | 671 | 651 | 714 | 724 |
| /workout | 598 | 597 | 598 | 600 |
| /programs | 603 | 598 | 599 | 599 |
| /programs/first-barbell | 599 | 587 | 581 | 595 |
| /exercises | 612 | 622 | 642 | 600 |
| /exercises/back-squat | 595 | 593 | 597 | 597 |
| /progress | 596 | 583 | 587 | 582 |
| /progress/records | 564 | 581 | 589 | 565 |
| /history | 598 | 583 | 583 | 582 |
| /nutrition | 582 | 585 | 598 | 580 |
| /body | 613 | 582 | 566 | 585 |
| /profile | 582 | 627 | 629 | 582 |
| /settings | 583 | 586 | 598 | 642 |

Nothing over 2 s (the ~580 ms floor is the 500-ms network-idle wait); no console errors, no uncaught page errors on
any page at any width. Cold compiles of a route in dev take 2–6 s and are excluded.

## What could not be tested
- A real on-screen keyboard: Chromium emulation has none. Approximated by shrinking the viewport to 60 % height after focusing an input; `visualViewport` behaviour on iOS Safari is untested.
- The service worker / offline page: not registered in dev (`NEXT_PUBLIC_SW_DEV` unset); offline was tested with `context.setOffline` and an aborted `/api/sync` only.
- Wall-clock-windowed dashboard tiles (E-9) and anything needing a real elapsed rest (the browser clock is fixed per step; the timer logic was checked through ±30 s and clock jumps instead).
- Push / Notification API, Web Share, wake lock, vibration: headless no-ops.
- Imperial progression increments (5 / 10 lb) were only exercised for one session (day2); progression rules were verified in metric.

---

## Round 2 (2026-12-02)

Tester: the same daily lifter, now on the plasma-glow build and the new catalogue. Round 1 walked
**First Barbell** only; round 2 walks **Push Pull Legs** (six days: rollover, rest day, missed day and
make-up, the superset block), **5/3/1 Boring But Big** (switched to from PPL: history kept, waves from
the earned e1RMs, the Easy week), **Blood and Guts** (16 sessions over four simulated weeks, the one
all-out set and its week-4 switch to failure), **Strongman Base** (events day: carries in metres, timed
holds) and the section-18 acceptance flow on one fresh account. Journey (b) was asked for on Olympia
Split or Blood and Guts "including a superset day": neither programme has a superset in the seed, so
the superset behaviour is asserted in the Push Pull Legs journeys (Push A ends with Overhead Cable
Triceps Extension + Cable Triceps Pushdown) and the 14+ days run on Blood and Guts.

Method: an isolated worktree app on **http://localhost:3001** with its own `data/strng.db` (never the
owner's :3000). Every spec creates its own account and drives the simulated clock (`datum_test_now`
cookie + Playwright clock) from Monday 5 January 2026; every spec asserts the database (`rows()`)
after each step and ends with `expectHealthy` (a `health` fixture in `tests/e2e/fixtures.ts` that
records console errors, uncaught page errors, failed requests and the same GET fired three times on
one page; the offline / aborted-sync steps pause it).

Specs added (`tests/e2e/`): `acceptance.spec.ts` (section 18, one account, PPL), `ppl-to-531.spec.ts`
(journey a), `blood-and-guts.spec.ts` (journey b, 26 simulated days), `strongman-events.spec.ts`
(journey c), `interruption-ppl.spec.ts` (journey d on the new workout mode), `day7-nutrition-scan.spec.ts`
(journey e incl. the typed-barcode flow and the no-camera fallback), `engine-checklist.spec.ts`
(journey f, section 5). Changed: `mobile-ux.spec.ts` now runs 375×667 (not 375×812), shrinks the
viewport to ≈487 px for the keyboard case and asserts the rest band and Skip rest stay in view;
`fixtures.ts` (health fixture, `E2E_VIEWPORT=WxH` override), `flows.ts` (carry / hold helpers,
`discardWorkout`, `startRecommended`, `dbEnrollments`, `dbExerciseSets`, `seedScannedProduct`),
`playwright.config.ts` (opt-in `mobile-webkit` project behind `E2E_WEBKIT=1`; no `webServer` when
`E2E_BASE_URL` is set, so a run can never start or attach to :3000 by accident).

Run: `E2E_BASE_URL=http://localhost:3001 npx playwright test <specs> --project=mobile --output test-results/r2-<name>`
(then `--project=desktop`; WebKit: `E2E_WEBKIT=1 … --project=mobile-webkit`; other sizes:
`E2E_VIEWPORT=1024x900`). Evidence paths below are under `test-results/` in the worktree; Playwright
empties an `--output` folder on every run, so each run got its own folder and the quoted strings are
the durable evidence.

### Round 2 re-check of E-11 (plate-rounded previous estimate)
- **Status:** Open — the new Summary still shows it. The record card's second pill now reads "Was 46.75 kg" over "+13.25 kg" (`src/app/(focus)/workout/[id]/summary/page.tsx`, `wasLine` / `gainLine` → `formatWeightValue` → `roundDisplayWeight`); `day6-pr.spec.ts` line 66 asserts exactly that text and passed on both projects on 2026-12-02 (`test-results/r2-baseline-desktop`). Epley for 40 × 5 is 46.67 kg. Still a product call (one-decimal estimates on four pages, or keep plate steps).

### E-12 — Carries are prescribed as "3 sets of 8 reps, leave 2 reps in the tank" and the home table says "3 sets —"
- **Severity:** Medium (the events day is the point of Strongman Base; a lifter reading "8 reps" for a yoke walk has no idea the plan is 3 × 15 m)
- **Location:** `src/features/workout/exercise-card.tsx` (prescription line), `src/app/(app)/page.tsx` (`LiftsTable`), `src/features/workout/workout-mode.tsx` (`nextSetInfo`); root cause shared with `src/server/services/program-content.ts` `prescriptionFor` (defaults `repsMin`/`repsMax` to 8 when a set has no rep target) and `src/lib/format.ts` `prescriptionWords` (no distance branch)
- **Steps:** Enrol in Strongman Base; on Saturday 10 Jan open home, then start the events day and page to Yoke Walk (or Farmer's Carry, Sandbag Carry).
- **Expected:** Home: "Yoke Walk · 3 carries · 15 m". Card: "3 carries of 15 m, rest 2 min 30 sec between sets". Rest band after a carry: "Up next: set 2 of 3 · 15 m".
- **Actual:** Home: "Yoke Walk 3 sets —". Card: "3 sets of 8 reps, leave 2 reps in the tank, rest 2 min 30 sec between sets" (exploration aria snapshot of the Yoke Walk card; `test-results/r2-journeys-run4-evidence/strongman-events-*/` holds a failing run: `Received string: "Yoke Walk3 sets—"`). The rest band had no load line for a carry (`nextSetInfo` only knew weight, reps and seconds).
- **Root cause:** The prescription object carries `distanceM` (the server sends it, like `durationSec` for holds) but neither the card nor the home table read it; the card fell through to the reps wording with the server's 8-rep default; the effort words were added for every non-hold.
- **Fix:** Card: "N carries of D m" when the exercise tracks distance (or the prescription has `distanceM`), no effort words for a carry. Home: "N carries" and "D m" in the Today column. Rest band: a "D m" line. The seed, the server default and `prescriptionWords` are untouched (other tracks); `src/lib/workout-types.ts` still types `prescription` without `distanceM` — hand-off below.
- **Status:** Fixed, retested (`strongman-events.spec.ts` asserts all three on mobile and desktop).

### E-13 — Superset markers glue to the lift name in the home table's accessible names ("A1Barbell Curl")
- **Severity:** Cosmetic (accessibility; the E-7 pattern again)
- **Location:** `src/app/(app)/page.tsx` (`LiftsTable`, the `groupKey` span)
- **Steps:** Enrol in Push Pull Legs; read the home "Exercises today" table with a screen reader or `ariaSnapshot`.
- **Expected:** "A1 Overhead Cable Triceps Extension".
- **Actual:** `row "A1Overhead Cable Triceps Extension 3 sets Find your load"` (exploration aria snapshot of home on Monday 5 Jan): the marker span had a visual margin but no whitespace, so `textContent` and the accessible name run the two together.
- **Fix:** A real space after the marker (margin reduced to keep the same gap).
- **Status:** Fixed, retested (`acceptance.spec.ts` reads the rows by name).

### E-14 — A huge load is accepted by the field but silently clamped by the server; after a reload the set reads 1,000 kg
- **Severity:** Low (data looks different on the next load with no message)
- **Location:** `src/features/workout/set-row.tsx` (`NumberField`); server ceilings in `src/server/services/workouts.ts` (`num(s.weightKg, 0, 1000)`, reps 1000, duration 86,400, distance 1,000,000, calories 10,000)
- **Steps:** In a set's weight field type `100000`, press Enter; reload.
- **Expected:** The field never shows more than the app will keep, or says so.
- **Actual:** The field showed 100000 kg and the row synced; the server stored 1000 kg; the reload showed 1000 kg with no explanation (engine-checklist exploration, first run).
- **Fix:** `NumberField` takes the same ceilings (`LIMITS`) and caps typed and stepped values, so the field, the outbox and the database agree (`typeValue(w, "100000")` → `1000`, DB 1000). No server change.
- **Status:** Fixed, retested (`engine-checklist.spec.ts`, "decimals, commas, zero, empty, invalid, negative and huge values").

### E-15 — The history sheet of a carry shows "— · — · —" for last week's sets
- **Severity:** Low (the only place in workout mode a lifter can see last week's carry distances; the card has no Target / Last time pills for distance exercises)
- **Location:** `src/server/services/exercise-history.ts` (`ExerciseSession.sets` has `weightKg`, `reps`, `durationSec`, no `distanceM`); consumer `src/features/workout/sheets/history-sheet.tsx` (`setLine` falls back to "—" when reps are null)
- **Steps:** Strongman Base, events day on Sat 10 Jan: log Yoke Walk 15 / 15 / 20 m and finish. Sat 17 Jan: start the events day, Yoke Walk → Exercise options → History.
- **Expected:** "Jan 10 · 15 m · 15 m · 20 m".
- **Actual:** "Jan 10 · Events — Carry & Load · — · — · —" (`test-results/r2-journeys-run4-evidence/strongman-events-*/error-context.md`; `strongman-events.spec.ts` pins the dashes with a comment so the change is visible when it lands).
- **Root cause:** The per-session history query does not select `workout_sets.distance_m`, so the sheet has nothing to print.
- **Fix:** `exerciseSessions` now selects `distance_m` and `calories` (and orders by block, S-42); the sheet prints "15 m", "30 cal" or "45s" when a set has no reps (`measuredLine` in `history-sheet.tsx`). Done on `qa/round-2` after the merge (services commit 41e4696).
- **Status:** Fixed, retested (`qa-substitutions.test.ts` asserts the metres on the service; `strongman-events.spec.ts` now expects "15 m · 15 m · 20 m" in the sheet).

### E-16 — "Add exercise" from the Exercises list closes itself at once; an exercise cannot be added to a session
- **Severity:** High (the list's Add exercise button is the only way to add a lift to a running workout; the sheet flashes and is gone, every time)
- **Location:** `src/features/workout/workout-mode.tsx` (the `Exercises` `<Sheet open={sheet?.kind === "list"}>` and its `onClose`), with `src/components/ui/sheet.tsx` (a `<dialog>` that fires `close` for a programmatic `close()` too)
- **Steps:** Start any workout; tap the "1 of 5" pager; tap "Add exercise" at the foot of the list.
- **Expected:** The "Add exercise" sheet with its search box.
- **Actual:** No dialog at all: `engine-checklist.spec.ts` waited 8 minutes for `getByRole('dialog', { name: 'Add exercise' }) › textbox "Search exercises"`, and the page snapshot at the timeout shows workout mode with no sheet (`test-results/r2-journeys-run4-evidence/engine-checklist-add-exercise-E16/error-context.md`, `trace.zip` alongside).
- **Root cause:** The list sheet stays mounted and is closed by flipping `open`; `d.close()` fires the dialog's `close` event, whose handler was `setSheet(null)`, which wiped the `add-exercise` state that had just replaced `list`. The other sheets are unmounted instead of closed, which is why History from the exercise menu works.
- **Fix:** The list sheet's `onClose` only clears the state when the list is still what is open (`setSheet((s) => (s?.kind === "list" ? null : s))`).
- **Status:** Fixed, retested (`engine-checklist.spec.ts`, "a custom exercise, created in the library and added to this session": search, add, the block appears as 7 of 7, a set logs and lands in the database).

### E-17 — A set to failure does not count as a working set: from Blood and Guts week 5 the target ignores every "all out" week
- **Severity:** High for Blood and Guts (weeks 4–7 are the programme; after week 4 the lifter is asked for the same load every week and "Last time" names a set from three weeks ago), Medium elsewhere (any set a lifter re-types as Failure in the set menu vanishes from progression)
- **Location:** `src/domain/progression.ts` — `WORKING_TYPES = new Set(["working", "top", "backoff", "amrap", undefined])`; `workingSets()` filters by it, and `recommend()` drops exposures with no working set (`history = allHistory.filter(... workingSets(e.sets).length > 0)`). Records (`src/domain/records.ts`) do count the set, so the week-4 PR is detected while the target is not.
- **Steps:** Enrol in Blood and Guts. Incline Barbell Bench Press: week 1 60 × 8 (1 RIR), week 2 62.5 × 7, week 3 62.5 × 8 (0 RIR), week 4 (the set is now type `failure`) 65 × 8 (0 RIR). Open home on Monday 2 February (week 5).
- **Expected:** "Incline Barbell Bench Press today 67.5 kg × 6 reps · Last time 65 kg × 8" (65 × 8 at the programme's 0-RIR target is a clean top of the range: add 2.5 kg).
- **Actual:** "Incline Barbell Bench Press today 65 kg × 6 reps · Last time 62.5 kg × 8" — week 4's own target repeated, judged from the week-3 set (`blood-and-guts.spec.ts`, step "week 5…", run of 2026-12-02: `Received string: "…Incline Barbell Bench Press today65 kg × 6 repsLast time62.5 kg × 8…"`). The week-4 workout stored the set as `set_type = failure`, `weight_kg 65`, `reps 8`, and `pr_count 1`.
- **Root cause:** The programme seeds the all-out set as `type: "failure"` (`scripts/seed-data/programs.ts`, `oneSet`), but the progression engine's notion of a working set predates that type.
- **Fix:** Same defect as S-29, fixed on the services track in parallel (`failure` joined `WORKING_TYPES` in `src/domain/progression.ts`). After the merge the spec's week-5 step asserts the fixed lines ("Last time 65 kg × 8", "today 67.5 kg × 6 reps").
- **Status:** Fixed, retested (duplicate of S-29; `blood-and-guts.spec.ts` week 5).

### After the merge (overnight, 2026-12-02/03): test corrections, not app defects
The three tracks' changes met in one tree for the first time. These journey failures were the specs, not the app, and were corrected:
- **acceptance.spec.ts:** the bench sets were read from the database the instant the screen ticked them; the outbox batches saves for 600 ms, so the read now polls (15 s) like the other database checks. The records step now expects "Estimated 1-rep max" (the visual track's plain-words records page; "Est. 1RM" is gone by design).
- **blood-and-guts.spec.ts:** the closing step runs on Monday 2 February, the first day of week 5, so History, Progress and the program page rightly say "week 5 of 8" and week 5 is "this week"; the spec expected week 4. The Recent records list is now a table with heads (design rule), so rows are matched instead of list items.
- **engine-checklist.spec.ts:** the custom exercise's set was read before its save landed; now polls.
- **flows.ts:** the first visit to the workout and summary routes on a freshly started dev server compiles them (10–40 s here); `startTodaysWorkout` and `finishWorkout` wait 60 s instead of 20 / 30.
- **security-admin.spec.ts:** the app-wide not-found page (V-35) says "Page not found"; the refusal check accepts it, and `/admin/accounts` (new) is in the admin-only list.
- **strongman-events.spec.ts:** now also covers the carry's LOAD field (S-37), LAST TIME for a carry (S-30) and "100 kg for 20 m" in the history sheet; its first run found S-45.

Environment note: the dev server slowed to 40–66 s a page after hours of running. The side sessions' worktrees under `.claude/worktrees/` (with their own `node_modules` and `.next`) were inside the TypeScript `include` and Tailwind's source scan; both now exclude `.claude/` (`tsconfig.json`, `@source not` in `globals.css`). A fresh server answers compiled pages in about 0.15 s.
