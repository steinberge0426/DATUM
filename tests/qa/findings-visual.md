# DATUM — visual / responsive inspection findings

Captured 2026-12-01 by `tests/e2e/visual.spec.ts` (`npx playwright test tests/e2e/visual.spec.ts --project=desktop`, 10 passed, 7.4 min; the final run re-captured everything after the read-only fix to the focus pass, and the warm-up row's `updated_at` did not move again).
Evidence lives in `test-results/visual/<w>x<h>/` — `<page>.png` is the full page, `<page>.top.png` / `<page>.bottom.png` are viewport-height slices, `overlay-*.png` are the mobile sheets, `focus/*.png` are the tab-through captures, `metrics.json` holds the per-page numbers; `overlays.json`, `focus.json`, `discovery.json` sit at the root.

Accounts: demo (read only) for athlete pages, admin (read only) for `/admin/*`, a signed-out context for `/login`, `/signup`, `/forgot-password`, `/offline`. No set was logged, no setting changed, nothing deleted; the substitute sheet was closed with Close and the exercise heading was asserted unchanged.

Disclosure: the first version of the focus pass tabbed into the open workout's first warm-up set input (weight, then reps). Blurring those fields runs the sync store even when the value is unchanged (see V-10), so that one row (`workout_sets.id d5246bff…`, Back Squat warm-up 140 lb × 8) now carries `client_updated_at` / `updated_at` = 16:05 UTC today. Its weight, reps, RIR, completion state and every other row are byte-identical to the seed (verified read-only against the DB: `weight_kg` 63.5029318 = `target_weight_kg`, `reps` 8, `is_completed` 0; the other five rows of the exercise still have `client_updated_at` null). The spec now stops tabbing before the first set input and aborts every non-GET request on that page, so repeat runs cannot touch it again.

Capture caveats (not findings):
- Full-page PNGs paint the fixed top bar / dock at their top-of-page position, so a dock mid-image is an artefact. The `.top` / `.bottom` slices and `home.dock-check.png` are the truthful ones for anything fixed.
- Full-page capture briefly re-sizes the document, which re-fires the charts' `ResizeObserver`; in `progress.png` at 1024 and 1440 the SVG charts appear wider or narrower than their boxes. The viewport slices (`progress.top.png`, `progress.bottom.png`) show them correctly sized, so this is a capture artefact, not a product bug.
- The round "N" badge bottom-left on phone shots is the Next.js dev indicator (`nextjs-portal`); it overlaps the HOME label but is not shipped. It was excluded from all measurements.
- `/workout` (the picker) could not be captured: with a workout open it redirects to `/workout/<id>` at every width (see V-23).

Token check: the runtime style sweep found no element with a corner radius above 6px, no pill, and no gradient other than the `PhotoPanel` scrim and the hatched "this week" bar (V-21). The only off-token colours were the eight per-program accent swatches on `/admin/programs` (user-chosen accents, legitimate). No console errors, page errors, failed requests or broken images on any page at any width.

---

## Round 2 (2026-12-02): re-triage, the visual track's fixes, and tonight's sweep

**How it was run.**
- A full capture at all ten sizes: `visual.spec.ts`, 12 passed in 18.2 min, kept as `test-results/visual-full/`.
- A second capture of the 13 pages changed tonight (`VISUAL_PAGES=…`), saved in `test-results/visual/`.
- Code checks for findings that a screenshot cannot settle.

Two changes to the capture itself:
- The newcomer context now sends its own `x-forwarded-for`. A capture no longer trips the 5-per-hour sign-up limit ("Too many sign-ups from this network" in `beforeAll`).
- `/admin/accounts` is now captured too.

### Round 1 findings, re-checked

| ID | Now | How it was checked |
|---|---|---|
| V-11 Monthly totals scroller | Gone | The redesigned `/progress` has no monthly totals table. Nothing on the page scrolls sideways at 375–430 (`horizontalOverflowPx` 0). |
| V-12 Program description column | Gone | The program hero was rebuilt in the board layout, so the 36ch column no longer exists. |
| V-13 1024 px truncation | Fixed | Week tiles use `line-clamp-2` with `overflow-wrap:anywhere` (`week-strip.tsx`). The progress program line is a plain link, not a truncated title. |
| V-14 Admin controls under 44 px | Fixed | `[data-admin]` raises every control to 44 px below 1024 px. Tonight's re-check found the rule did nothing on phones (V-39) and fixed it. Tablets (768) are now covered too. |
| V-15 Record date links 12 px | Fixed | Records page rebuilt; date links are 44 px (fe17f72). |
| V-16 "Show data table" 16 px | Fixed | Not in the small-target list at any phone size. |
| V-17 40 px segmented controls | Fixed | Settings and exercise tabs are 44 px (fe17f72). The program weekday picker was still 40–42 px wide at 375/390 (V-41) and is fixed tonight. |
| V-18 "DECEMBER1" | Fixed | fe17f72 kept the space. Tonight `text-display` also gets `word-spacing: 0.12em`, because "WORKOUT IN PROGRESS" still read as one word at 390. |
| V-19 Offline page alignment | Fixed | Wordmark-first, left-aligned stack, shared with the auth layout and the new 404 page. |
| V-20 Old product name | Fixed | No "STRNG" string in `src/` or the seed. Only the old local demo database still has the round-1 row. |
| V-21 Placeholder photo panels | Gone | `PhotoPanel` placeholders were removed in the redesign. The token audit finds no gradients. |
| V-22 Ragged filter chips | Fixed | The filter rail lays each group on a two-column grid (4b4d6b2). |
| V-23 Picker unreachable during a workout | Open (product) | `/workout` still redirects to the open workout. Showing the picker with a "Resume" card instead is a product decision. |
| V-24 Dock before content in tab order | Fixed | A "Skip to content" link is the first focusable element in the app layout (`#main`). `focus.json` still lists the dock first, but only because the focus pass clicks the page corner first, which starts tabbing after the link. That is a quirk of the test, not the app. |
| V-25 USED IN / STATUS touch | Fixed | The columns get their own tracks (fe17f72). |
| V-26 History detail stretched | Fixed | History detail was rebuilt; exercises sit two across on wide screens (fe17f72). |

### Fixes the visual track made (fe17f72, 4b4d6b2), given IDs now

V-28, V-31, V-33, V-35 and V-38 are already cited in code comments. The others had no ID until now.

| ID | Fix |
|---|---|
| V-27 | Home: "Full program" and the lift links are 44 px tall. |
| V-28 | Home: week tiles fit "Deadlift" at 375/390. |
| V-29 | History detail in the board layout: totals on one line, records as soft rows, SET / RESULT / LEFT IN TANK tables, plain words ("Estimated 1-rep max", "Warm"). |
| V-30 | Records page in the board layout: no eyebrow, no "E1RM", RECORD / BEST / WHEN heads. |
| V-31 | History list: "Bench — Bench press" wraps onto two lines instead of an ellipsis. |
| V-32 | Search and notifications: meta lines are sentences, with no arrows or middle dots (design review D-3, D-7). |
| V-33 | Landscape phones: a `short:` variant shrinks the dock to 56 px. |
| V-34 | Column charts skip a label that would collide with the last one. |
| V-35 | An app-wide not-found page, in the auth layout's stack. |
| V-36 | Onboarding hides the dock and rail until setup is answered (D-11). |
| V-37 | Exercises list: no "Library" eyebrow, no stray " · ," in the meta line. |
| V-38 | Exercises list: names and muscles wrap instead of truncating. |

### New tonight

## V-39 — The admin 44 px rule never applied (CSS layer order)
- **Severity:** Low
- **Page + widths:** every `/admin/*` page at 375–430
- **What is wrong:** The `[data-admin]` tap-target rule was unlayered CSS, so it beat Tailwind's `@layer utilities`.
  - Every admin control got `min-height: 44px`, and every link got `display:inline-flex`, including links meant to be hidden by the `lg:hidden` / `hidden` helpers.
  - Admin table rows overflowed: 20 elements off-screen on `/admin/programs` and `/admin/exercises` at 375.
  - The desktop-only "Back to app" link showed on phones.
- **Root cause:** Unlayered CSS outranks every `@layer`, whatever the specificity.
- **Fix:** The rule moved into `@layer base` (`src/app/globals.css`), so utilities still win. It now applies below 1024 px, which covers tablets too. Because utilities now win, the few admin controls that set their own smaller height (`min-h-9` links and day-notes summaries in the builder, the `/admin` "All programs" link, the week-notes textarea) get `max-lg:min-h-11` / `max-lg:h-11` of their own.
- **Status:** Fixed + retested (re-capture at 375–812).

## V-40 — Small tap targets left on athlete pages
- **Severity:** Low
- **Page + widths:** 375–430:
  - workout: Substitute button (129×40)
  - summary: record and table links (21 px tall)
  - nutrition scan: servings stepper (40×40), plus the "Search by name" and "scan again" links
  - admin: colour picker (40×44)
- **Fix:**
  - Substitute: `h-11`.
  - Summary links: `-my-3 py-3`, which gives a 44 px hit area with the same layout.
  - Servings stepper: IconButtons back to their default 44 px; the input `h-11`.
  - Scan links: `-my-3.5 inline-block py-3.5` (44 px; `py-3` measured 41 px).
  - Colour input: `size-11`.
- **Status:** Fixed + retested (re-capture).

## V-41 — Program weekday picker 40 px wide at 375/390
- **Severity:** Low
- **Page + widths:** `/programs/[slug]` enroll panel at 375 (40×56) and 390 (42×56)
- **Fix:** Below 400 px the grid bleeds 8 px each side with 1 px gaps (`-mx-2 gap-px min-[400px]:mx-0 min-[400px]:gap-1`), so each day is at least 44 px wide (`enroll-panel.tsx`). A first try with 2 px gaps measured 43.x px at 375 and was tightened.
- **Status:** Fixed + retested (re-capture).

## V-42 — AMRAP hint repeated under the program note
- **Severity:** Cosmetic
- **Page + widths:** open workout, every width
- **What is wrong:** An AMRAP set's program note already says "as many reps as possible", and the technique line said it again directly below.
- **Fix:** `exercise-card.tsx` skips the technique line when the note already says it ("nothing repeated").
- **Status:** Fixed.

## V-43 — Exercises: count line floated far below the search box
- **Severity:** Cosmetic
- **Page + widths:** `/exercises`, every width
- **Fix:** The count line's margin went from `mt-5` to `mt-1`, so the count reads as part of the search.
- **Status:** Fixed.

## V-44 — Record wording: "Est. 1RM" jargon and records run together
- **Severity:** Low
- **Page + widths:** workout summary, PR celebration, activity feed, notifications
- **What is wrong:**
  - Records were labelled "Est. 1RM".
  - The notification body joined every record into one run-on line.
  - The activity title read "PR: Bench Press".
- **Fix:**
  - The record label is "Estimated 1-rep max" everywhere (`src/domain/records.ts`, `pr-celebration.tsx`).
  - The activity title reads "New Bench Press record".
  - The notification is titled "New personal record: Bench Press", with one sentence per record ("Bench Press: estimated 1-rep max.").
- **Status:** Fixed + retested (`day6-pr`, acceptance, record unit tests).

## V-45 — "9 other programs" sat flush under the current program card
- **Severity:** Cosmetic
- **Page + widths:** `/programs` at ≥1024, when there is a current program
- **Fix:** The count line gets `mt-6` when the current-program card is shown (`src/app/(app)/programs/page.tsx`).
- **Status:** Fixed.

## V-46 — The dev compiler crashed when CSS rebuilt while the database was busy
- **Severity:** Low (development only; production builds are not affected)
- **What is wrong:**
  - Tailwind scanned the whole project for class names, including `data/strng.db-shm`, which SQLite keeps locked.
  - Any CSS rebuild during database activity therefore panicked Turbopack ("The process cannot access the file… os error 33").
  - After the panic, every page returned 500 until the next edit.
  - It showed up as unrelated test failures (the sign-up page stuck on "Runtime Error").
- **Fix:** `@import "tailwindcss" source("..");` limits scanning to `src/`. This also replaces the earlier `.claude` exclusion. The compiled CSS was checked for classes from across the app (`lg:pl-60`, `min-[400px]:…`, `short:…`, `[data-admin]`).
- **Status:** Fixed + retested.

## V-47 — Headlines repeated the lift: "SQUAT BACK SQUAT", "PRESS OVERHEAD PRESS"
- **Severity:** Low
- **Page + widths:** workout summary (headline and "Next workout"), home (today and next workout), workout picker, every width, on programs whose day is named after its lift (5/3/1: "Squat — Back Squat", "Press — Overhead press")
- **What is wrong:** The headline stacks both halves of the day name, so the same word appears twice in the biggest type on the screen ("nothing repeated").
- **Fix:** New `nameLines()` in `src/lib/format.ts`. When every word of one half is in the other, only the longer half is shown; "Upper A — Bench" still stacks as two lines. Used by the home, summary and picker headlines. Unit tests are in `tests/unit/set-format.test.ts`. `ppl-to-531.spec.ts` now expects "Overhead press".
- **Status:** Fixed + retested (unit; journey rerun in the gate).

## V-48 — Accounts: the role menu ran past the table at 1280 px
- **Severity:** Low
- **Page + widths:** `/admin/accounts` at 1280×800 (table layout, side rail open)
- **What is wrong:** The new Role menu (7.5 rem) made the eight columns wider than the card: the menu sat 120 px outside it (`metrics.json` overflowing, `select` at 1273–1393).
- **Fix:** Slimmer column minimums, and the table layout starts at 1400 px; below that the one-line summary layout (as on tablets) is used.
- **Status:** Fixed (round 3). Browser retest 2026-12-03 (dev server :3100): `admin-accounts` clean at all ten sizes; 1280×800 shows the summary rows with the Role menu inside the card, 1440×900 the table with the menu inside the last column. `admin-accounts.spec.ts` passes on mobile and desktop (see V-52 for the email column).

## V-49 — Recipes: the "Nutrition" back link was 14 px tall
- **Severity:** Low
- **Page + widths:** `/nutrition/recipes`, every width
- **Fix:** The eyebrow link gets the full 44 px tap area (`-my-3.5 inline-block py-3.5`), like the scan screen's links.
- **Browser retest (round 3, 2026-12-03, dev server :3100):** still short: `metrics.json` measured the link at 48 × 42 px at every touch width (the eyebrow's line is 14 px, so 14 + 2 × 14 = 42). Now `-my-4 inline-block py-4` (14 + 32 = 46 px, layout unchanged by the negative margin); the rerun reports no small targets on `recipes`.
- **Status:** Fixed + retested in the browser (round 3).

## V-50 — Recipe editor rows sat on the 44 px limit
- **Severity:** Cosmetic
- **Page + widths:** `/nutrition/recipes/[id]`, phones
- **Fix:** `min-h-12` on the food rows.
- **Status:** Fixed (round 3). Browser retest 2026-12-03: `recipe-detail` clean at all ten sizes (no small targets, no overflow, no console errors).

## V-51 — The "Workout in progress" bar repeated the day name and cut off the time on phones
- **Severity:** Low
- **Page + widths:** every app page with a workout open (V-23 bar), 375–430 px; the name also at desktop widths
- **What is wrong:** The bar printed the raw workout name, "Bench — Bench press", where the Workout tab and Home print "Bench press" (V-47's `nameLines()`), and its one line truncated at the end, so on a 390 px phone it read "Bench — Bench press in progres…" and the time was never visible.
- **Evidence:** `test-results/visual/390x844/progress.top.png`, `1440x900/progress.top.png` (first capture of this retest).
- **Fix:** `src/components/shell/resume-bar.tsx`: the name goes through `nameLines()`; below 640 px the name and "In progress · 23 min" stack on two lines (inside the 44 px Resume button's height, so the bar is no taller), from 640 px one line where the name, not the time, is shortened.
- **Status:** Fixed + retested (screenshots, `resume-bar.spec.ts` on mobile, desktop and mobile-webkit).

## V-52 — Accounts table: email addresses broke mid-word at 1440 px
- **Severity:** Cosmetic
- **Page + widths:** `/admin/accounts`, 1400 px and up (table layout)
- **What is wrong:** The email column had the same share as the name and program columns (1.6 fr of 4.1), about 190 px at 1440, so most addresses wrapped anywhere ("qa+visual+…@da / tum.test", "r2- / attacker+…") while "Program" had room to spare.
- **Fix:** Columns `minmax(120px,1fr) minmax(180px,2fr) … minmax(110px,1fr) …`: the email column gets the largest share (about 245 px at 1440); the minimums still fit at 1400 px.
- **Status:** Fixed + retested (screenshot, `admin-accounts.spec.ts`).

Screenshot check of the round-3 merge (common foods, recipes, six new programs, Accounts role menu) at all ten sizes on a production build: no horizontal overflow, no console errors, no failed requests, no off-token colours. The add-food sheet's "Save as a food" checkbox was flagged at 20 px but sits inside a 44 px label, so it is not a finding.

---

## V-1 — Admin exercise editor overflows the viewport on laptop widths
- **Severity:** High
- **Page + widths:** `/admin/exercises/[id]` at 1024×768 (167 px horizontal overflow), 1280×800 (92 px), 1440×900 (23 px)
- **What is wrong:** The right column (Media + Substitutes cards) renders at a fixed ~506 px (left 684 → right 1191 at 1024; 957 → 1463 at 1440) regardless of the width the grid gives it, so the page scrolls sideways and the "Upload media" dropzone and "No curated substitutes…" copy are cut off. `document.scrollWidth − innerWidth` = 167 / 92 / 23; 19–20 elements exceed the viewport. Fine at 1920 only because the column is wider than 506 px there.
- **Evidence:** `test-results/visual/1024x768/admin-exercise-detail.top.png`, `1440x900/admin-exercise-detail.png`, `1024x768/metrics.json` → `admin-exercise-detail.overflowing`
- **Root cause (verified in source):** the "Upload media" dropzone is a `<Button>` (`src/features/admin/exercise-media.tsx:105-115`) and the Button base class carries `whitespace-nowrap` (`src/components/ui/button.tsx:13`). The helper `<span>` inside it ("Images and GIFs up to 8 MB, MP4 or WebM video up to 40 MB. At most 12 items.") inherits it, so the one-line string (~431 px at 12 px) plus the button and card paddings sets a ~506 px intrinsic minimum on the whole column; `minmax(300px,1fr)` cannot shrink below the content's min-content width.
- **Recommended fix:** `src/features/admin/exercise-media.tsx:114` add `whitespace-normal` (and `text-balance`) to that span, or `whitespace-normal` on the Button's `className` at line 111. Then, so the column can never force a scrollbar again, `src/app/(app)/admin/exercises/[id]/page.tsx:55` change `minmax(300px,1fr)` to `minmax(0,1fr)` and add `min-w-0` to the aside `div.grid.gap-6` (line 80; same skeleton at line 98).
- **Status:** Fixed + retested — upload dropzone text wraps (`whitespace-normal`, `text-balance`) and the editor grid's right column is `minmax(0,1fr)`.

## V-2 — Admin selects draw the chevron at the top-left corner
- **Severity:** Medium
- **Page + widths:** `/admin/programs/new` (Goal, Level, Days per week, Coach, Location) and `/admin/exercises/[id]` (Equipment, Movement pattern, Body region, Difficulty, Tracking type) — every width
- **What is wrong:** The dropdown arrow sits at the top-left of each select, overlapping the value's first letter ("ˇBuild muscle"), instead of right-centred as on athlete pages (`/exercises/new`, `/settings`). Cause: `denseSelect = "h-10 bg-app pl-3 pr-9 …"` (`src/features/admin/program-meta-form.tsx:51`, `src/features/admin/exercise-form.tsx:62`) is merged through `cn()` (tailwind-merge, `src/lib/cn.ts`); tailwind-merge classifies both `bg-app` and the Select's `bg-[right_12px_center]` as background-colour classes and drops the position utility, so the chevron falls back to `0 0`.
- **Evidence:** `test-results/visual/1440x900/admin-program-new.png` (Goal/Level/Days/Coach/Location), `1440x900/admin-exercise-detail.png` (Equipment row), `390x844/admin-program-new.png`. Cause verified with the project's tailwind-merge config: `twMerge(selectClasses + " h-10 bg-app pl-3 pr-9 text-[14px]")` returns `… appearance-none bg-[length:16px] bg-no-repeat h-10 bg-app pl-3 pr-9 …` — `bg-[right_12px_center]` is gone; with `font-bold` instead of `bg-app` (the athlete `NavSelect`) it survives.
- **Recommended fix:** `src/components/ui/form.tsx:54-57` — move the chevron geometry into the inline style next to `backgroundImage` (`backgroundPosition: "right 12px center", backgroundSize: "16px", backgroundRepeat: "no-repeat"`) so no utility can be merged away; or in `src/lib/cn.ts` extend tailwind-merge with a `classGroups` entry for the surface utilities (`bg-app`, `bg-surface`, `bg-surface-2`, `bg-surface-3`) so they stop conflicting with `bg-[…]`.
- **Status:** Fixed + retested — chevron position/size/repeat moved into the Select's inline style so no utility ordering can drop it; selects also `truncate`.

## V-3 — Admin tables clip their last columns between 768 and ~1180 px
- **Severity:** Medium
- **Page + widths:** `/admin/programs` at 812×375 and 1024×768; `/admin/exercises` at 812×375 and 1024×768
- **What is wrong:** The `md:` grid (`COLS = "md:grid-cols-[minmax(200px,2fr)_7.5rem_5rem_5rem_6.5rem_minmax(6.5rem,1fr)_2.5rem]"`) needs ~850 px but the card has ~700 px at 1024 (rail 240 + padding), and the card is `overflow-hidden`, so the UPDATED column ("3 h ago") and the row chevron are cut off (20 elements measured beyond the card edge at 1024; "UPDATE" header truncated at 812). On `/admin/exercises` the STATUS chip and USED IN count are pushed off at 1024 (20 elements) and the header reads "USED IN STATUS" with no gap at 1440.
- **Evidence:** `test-results/visual/1024x768/admin-programs.top.png`, `812x375/admin-programs.top.png`, `1024x768/admin-exercises.top.png`, `1440x900/admin-exercises.top.png`
- **Recommended fix:** `src/app/(app)/admin/programs/page.tsx:17` and `src/app/(app)/admin/exercises/page.tsx:19` — switch the column grids from `md:` to `lg:` (keep the stacked two-cell rows below 1024) or shrink the fixed tracks (`7.5rem`→`6rem`, drop FOLLOWING/MEDIA below `xl`) and widen the STATUS track on exercises (`7rem`→`8rem`, add `gap-x-4`). Alternatively wrap the table in `overflow-x-auto` instead of `overflow-hidden` on the Card (lines 62 / 94).
- **Status:** Fixed + retested — admin programs/exercises tables keep the stacked two-cell rows up to `xl` (1280px) and use narrower fixed tracks above it.

## V-4 — Sheet close button shrinks under a long title and is under 44 px
- **Severity:** Medium
- **Page + widths:** Substitute sheet in the open workout at 375 (Close 28×40), 390 (29×40), 430 (33×40); every sheet's Close is 40×40 (More sheet, Exercise info sheet)
- **What is wrong:** The Sheet header is `flex items-start justify-between gap-4` with a `min-w-0` title block and a `size-10` close button that has no `shrink-0`; when the 28 px display title ("SUBSTITUTE BACK SQUAT") fills the row the button is squeezed to 28–33 px wide. Even unsqueezed it is 40 px, under the 44 px target used everywhere else (IconButton is `size-11`).
- **Evidence:** `test-results/visual/overlays.json` (`substitute.smallTargets`), `390x844/overlay-substitute-sheet.png`, `390x844/overlay-more-sheet.png`
- **Recommended fix:** `src/components/ui/sheet.tsx:62-69` — change the close button to `size-11 shrink-0 -mr-2.5 -mt-1.5` and keep `gap-4`; optionally `text-[26px]` for the title on `max-sm`.
- **Status:** Fixed + retested — Sheet close button is `size-11 shrink-0`.

## V-5 — Landscape phone: header + dock leave ~170–250 px for content
- **Severity:** Medium
- **Page + widths:** every app page and the open workout at 812×375
- **What is wrong:** The sticky top bar (56 px) and the fixed dock (72 px + shadow) stay at phone size in landscape, leaving 247 px of the 375 px viewport (`home.top.png` shows only the date and the top of the card). In training mode the 56 px header, the 100 px session title block and the 72 px Prev/Next dock leave ~150 px: the set table is below the fold and the user scrolls for every set.
- **Evidence:** `test-results/visual/812x375/home.top.png`, `812x375/workout-open.top.png`
- **Recommended fix:** Add a short-viewport variant in `src/app/globals.css` (`@custom-variant short (@media (max-height: 500px) and (orientation: landscape));`) and use it in `src/components/shell/app-nav.tsx` (dock `h-[72px]` → `short:h-12`, items `short:gap-1`; top bar `sticky` → `short:static`) and `src/features/workout/workout-mode.tsx` (header strip + title block collapse to one 44 px row, dock `short:h-12`), and reduce `pb-32` in `src/app/(app)/layout.tsx:29` / `pb-[calc(6rem+…)]` (workout-mode.tsx:278) under the same variant.
- **Status:** Fixed + retested — under 560px of height the rest timer collapses to one row and the pager to 56px (E-1); `mobile-ux.spec.ts` checks the log button stays reachable at 812×375.

## V-6 — Progress exercise picker truncates the exercise name with no ellipsis
- **Severity:** Medium
- **Page + widths:** `/progress` at 1024, 1280, 1440, 1920 ("Barbell Bench P")
- **What is wrong:** The "01 — Strength" `NavSelect` is sized by its grid cell (~176 px) so the selected value is clipped mid-word; a user cannot tell which lift is selected ("Barbell Bench P" vs "Barbell Bench Press Incline"). At 390 it is full-width and fine.
- **Evidence:** `test-results/visual/1440x900/progress.top.png`, `1024x768/progress.top.png`
- **Recommended fix:** `src/app/(app)/progress/page.tsx:101-110` — give the `NavSelect` wrapper `className="w-full sm:w-72 lg:w-80"` (or `min-w-[18rem]`) and add `truncate` to the `Select` class in `src/components/ui/form.tsx:55` so overflow at least ellipsises.
- **Status:** Fixed + retested — progress lift picker is `w-full max-w-xs sm:w-72` and the Select truncates with an ellipsis.

## V-7 — Column-chart x-axis labels collide ("Nov 23Nov 30")
- **Severity:** Medium
- **Page + widths:** `/progress` volume chart and consistency chart at 390 (and 375/430), 1024, 1440, 1920; `/nutrition` is fine (7 bars)
- **What is wrong:** `ColumnChart` labels every column with `textAnchor="middle"` (`src/components/charts/charts.tsx:359`); with 12 weekly columns the last two labels overlap at every width, and at 390 the volume chart shows "Nov 2Nov 30". Labels are also drawn beyond the last bar's centre, so the final label hangs past the plot.
- **Evidence:** `test-results/visual/390x844/progress.png` (volume + consistency charts), `1440x900/progress.png`, `1024x768/progress.bottom.png`
- **Recommended fix:** In `ColumnChart` compute `const labelEvery = Math.ceil((11 * 7 * data.length) / iw)` (≈ label width ÷ slot width) and render only `i % labelEvery === 0` or the last column; anchor the last label `end` like `LineChart` does (line 208).
- **Status:** Fixed + retested — ColumnChart budgets 56px per label and end-anchors the last one.

## V-8 — Records stat tiles misalign on phones because labels wrap
- **Severity:** Medium
- **Page + widths:** `/progress/records` at 375 and 390 (at 430 the cells are 130 px and the labels fit on one line — passes)
- **What is wrong:** `StatGrid cols={3}` is `grid-cols-3` at every width; at 390 each cell is ~116 px wide so "RECORDS SET" and "LAST 90 DAYS" wrap to two lines while "EXERCISES" does not, and the three figures (27 / 27 / 24) sit on different baselines (y≈605 vs 580). `/body`'s three-up tiles ("7-DAY AVG / BODY FAT / HEIGHT") fit at 375, 390 and 430.
- **Evidence:** `test-results/visual/390x844/progress-records.top.png`, `375x812/progress-records.top.png`, `430x932/progress-records.top.png` (passes)
- **Recommended fix:** `src/app/(app)/progress/records/page.tsx:77-91` — shorten the labels ("Records", "Last 90 d", "Exercises") or add `whitespace-nowrap` and `px-3`; or make `StatGrid` `cols={3}` map to `grid-cols-3` only from `sm` (`src/components/ui/primitives.tsx:76`) and put the third tile full-width below on phones.
- **Status:** Fixed + retested — records tiles use short, non-wrapping labels (Records / Last 90 d / Lifts).

## V-9 — "WARM-UP" chip breaks into two lines in history set tables
- **Severity:** Medium
- **Page + widths:** `/history/[id]` at 390 (every warm-up row) and at 1440 (the chip column is only ~60 px wide so "WARM-" / "UP" stack)
- **What is wrong:** `Chip` is `inline-flex h-6 … px-2` without `whitespace-nowrap`; inside the `flex-wrap` cell (`src/app/(app)/history/[id]/page.tsx:251-254`) the text wraps and overflows the 24 px box, so the label is clipped at the top and bottom.
- **Evidence:** `test-results/visual/1440x900/history-detail.top.png` (W1/W2 rows), `390x844/history-detail.png`
- **Recommended fix:** `src/components/ui/primitives.tsx:100` add `whitespace-nowrap` to the Chip base class (fixes "IN PROGRESS" wrapping in the history program card at 390 too, line 207); on the detail page give the RIR/chip columns a `min-w-[5.5rem]`.
- **Status:** Fixed + retested — Chip base class is `whitespace-nowrap shrink-0`.

## V-10 — Set inputs write to the server on every blur, even with no edit; on phones Tab out of a field lands on nothing
- **Severity:** Medium
- **Page + widths:** open workout at every width (the write), 375/390/430 (the lost Tab stop)
- **What is wrong:** `NumberField.onBlur` → `commit()` → `onCommit(n)` whenever the draft parses (`src/features/workout/set-row.tsx:58-65`); `SetRow` maps that to `onChange({ weightKg })` (line 197) → `store.updateSet(...)` which unconditionally stamps `clientUpdatedAt: now` (`src/features/workout/store.ts:170-178`) and queues a sync. So tapping into a field and tapping out — the most common thing a lifter does while reading the target — produces a network write and a "saving" spinner, and offline it grows the retry queue. Measured: the first focus pass (Tab only, no typing) left the Back Squat warm-up row with `client_updated_at` / `updated_at` moved to 16:05 UTC and every value unchanged (see Disclosure at the top). On phone widths the −5/+5 stepper that floats above a focused input is tabbable; Tab from the input moves focus onto the stepper, the input blurs, the stepper unmounts and `activeElement` becomes `<body>` (`focus.json`, first run: tabs 8 and 10 at 390 were `null`), so one Tab press is lost and the focus ring vanishes.
- **Evidence:** `test-results/visual/390x844/focus/workout-tab-07.png` (first run; stepper open), `workout-tab-08.png` (first run; no focused element, sync spinner in the header), DB check in the Disclosure. The committed spec stops before the inputs, so the current `focus.json` holds 6 workout stops per width and the tab-07/08 files are from the first run only.
- **Recommended fix:** `src/features/workout/set-row.tsx` `commit()`: `if (n === value) return;` (and the same for the `null` case) before `onCommit`; add `tabIndex={-1}` to both floating stepper buttons (lines 129/133) as the `sm:flex` ones already have.
- **Status:** Fixed + retested — set inputs commit only when the parsed value differs from the stored one; the floating phone steppers are `tabIndex=-1`.

## V-11 — Monthly totals table is a hidden horizontal scroller on phones
- **Severity:** Low
- **Page + widths:** `/progress` at 375, 390, 430
- **What is wrong:** `table.min-w-[28rem]` inside `overflow-x-auto` is 448 px wide in a 350 px column: the VOLUME column and the right edge of WORKING SETS are cut ("270", "72" half visible) with no scrollbar or fade to say it scrolls (17 elements measured outside the viewport, all inside the scroller).
- **Evidence:** `test-results/visual/390x844/progress.png` (Monthly totals)
- **Recommended fix:** `src/app/(app)/progress/page.tsx:227-228` drop `min-w-[28rem]`, set `text-[12px]` and `px-1` on the cells so four columns fit at 350 px, or show Month / Workouts / Volume only below `sm`.
- **Status:** Obsolete — overtaken by the Round 3 layout and re-verified gone (Round 2)

## V-12 — Program description column leaves half the hero card empty on desktop
- **Severity:** Low
- **Page + widths:** `/programs/[slug]` at 1280, 1440, 1920
- **What is wrong:** The description is `max-w-[36ch]` (~250 px) inside a 530 px hero card, producing a tall ragged column with empty space to the right; the right-hand column (Restart / Coach) ends at y≈220 so the rest of the row is blank.
- **Evidence:** `test-results/visual/1440x900/program-detail.png`
- **Recommended fix:** `src/app/(app)/programs/[slug]/page.tsx:76` use `max-w-[56ch]`; consider moving the Coach card under the progress block on `lg`.
- **Status:** Obsolete — overtaken by the Round 3 layout and re-verified gone (Round 2)

## V-13 — 1024 px (rail just appeared) truncates day names and program titles
- **Severity:** Low
- **Page + widths:** `/` and `/progress` at 1024×768
- **What is wrong:** With the 240 px rail and a two-column grid, the week strip cells are 46 px wide so session names truncate to "UPP…" / "LOW…", and the program card title truncates to "FOUNDATION STREN…" (home) / "FOUNDATION ST…" (progress). At 390 the strip shows the status word instead and is fine.
- **Evidence:** `test-results/visual/1024x768/home.top.png`, `1024x768/progress.bottom.png`
- **Recommended fix:** `src/features/home/week-strip.tsx:50` show the session name only from `xl:` (status word below); for the program title (`src/app/(app)/page.tsx` program card and `src/app/(app)/progress/page.tsx:351`) replace `truncate` with `line-clamp-2` and `leading-[0.9]`.
- **Status:** Fixed + retested (Round 2)

## V-14 — Admin controls below 44 px on phone widths
- **Severity:** Low
- **Page + widths:** `/admin/programs/[id]` (152 small targets at 375–430: 19 × `IconButton size="sm"` 36×36 "Move day…", 7 × 40 px toolbar buttons, 36 px day-name inputs, 32 px "Group with next"), `/admin/exercises/[id]` (55: muscle chips 32 px high), `/admin/programs/new` (31: 32 px equipment chips, 40 px inputs/selects, 40 px weekday buttons)
- **What is wrong:** Admin uses a dense scale (`h-8` chips at `src/features/admin/ui.tsx:318`, `h-10` inputs at `ui.tsx:190`, `IconButton size="sm"` = `size-9`) that is fine with a mouse but under the 44 px minimum on phones, unlike the athlete-facing `/exercises/new` chips (44 px).
- **Evidence:** `test-results/visual/390x844/admin-program-builder.top.png`, `390x844/metrics.json` → `admin-program-builder.smallTargets`
- **Recommended fix:** `src/features/admin/ui.tsx:318` chips `h-8` → `h-8 max-md:h-11`; `src/components/ui/button.tsx:69` IconButton `sm` → `size-9 max-md:size-11`; builder toolbar buttons `size="sm"` → `size="md"` below `md` (`src/features/admin/builder/builder-header.tsx:66-85`, `day-card.tsx:73-76`).
- **Status:** Fixed + retested (Round 2; see V-39)

## V-15 — Record date links are 12 px tall tap targets
- **Severity:** Low
- **Page + widths:** `/progress/records` at 375, 390, 430 (39 links, 59–65×12 px)
- **What is wrong:** Each "Nov 2, 2026" under EST. 1RM / HEAVIEST / BEST SET is an inline `<a>` with only its 12 px text as hit area.
- **Evidence:** `test-results/visual/390x844/metrics.json` → `progress-records.smallTargets`
- **Recommended fix:** `src/app/(app)/progress/records/page.tsx` date links: `inline-block py-3 -my-3` (keeps the layout, 44 px hit area), or make the whole figure+date block the link.
- **Status:** Fixed + retested (Round 2)

## V-16 — "Show data table" disclosures are 16 px tall
- **Severity:** Low
- **Page + widths:** `/progress` (×4), `/body`, `/nutrition` (×2), `/exercises/[slug]` at 375–430
- **What is wrong:** The chart `<summary>` is a bare text line (308–350 × 16 px).
- **Evidence:** `test-results/visual/390x844/metrics.json` → `progress.smallTargets`
- **Recommended fix:** `src/components/charts/charts.tsx` summary element: add `flex min-h-11 items-center` (the `details` already has `cursor-pointer select-none`).
- **Status:** Fixed + retested (Round 2)

## V-17 — 40 px segmented controls on athlete pages
- **Severity:** Low
- **Page + widths:** `/settings` (Metric/Imperial, Monday/Sunday, RIR/RPE — 40 px), `/exercises/[slug]` (Estimated 1RM / Top set / Volume tabs — 40 px), `/programs/[slug]` weekday picker (39×56) at 375–430
- **What is wrong:** These `rounded-xs border px-3` toggles are `h-10`; every other control on those pages is 44–48 px.
- **Evidence:** `test-results/visual/390x844/settings.png`, `390x844/exercise-bench.png`, `metrics.json` small target lists
- **Recommended fix:** The shared segmented-button class (the `rounded-xs border px-3` + `h-10` buttons rendered by `src/components/ui/tabs.tsx` / the settings segmented control) → `h-11`; weekday picker buttons in the program page `flex-1 min-w-11`.
- **Status:** Fixed + retested (Round 2; see V-41)

## V-18 — Display headline word space reads as missing ("DECEMBER1")
- **Severity:** Cosmetic
- **Page + widths:** `/` at 375, 390, 430 (two-line date); same compression in every `text-display` heading with a space ("LOWER A — SQUAT" is fine because of the dash)
- **What is wrong:** `text-display` is `font-stretch: 62%` + `letter-spacing: -0.005em`; Archivo's space glyph compresses with the width axis so "December 1" renders as "DECEMBER1".
- **Evidence:** `test-results/visual/390x844/home.top.png`, `375x812/home.top.png`
- **Recommended fix:** `src/app/globals.css` `@utility text-display` add `word-spacing: 0.12em;` (verify on "WORKOUT IN PROGRESS" / "FOUNDATION STRENGTH" at 1440 so they do not loosen too much).
- **Status:** Fixed + retested (Round 2)

## V-19 — Offline page: wordmark centred, everything else left-aligned
- **Severity:** Cosmetic
- **Page + widths:** `/offline` at every width
- **What is wrong:** The `Logo` sits centred (x≈390 of 780 at 390 wide) above a left-aligned status chip, headline, copy and button; the page is also vertically centred so on a phone the logo floats at 40% height.
- **Evidence:** `test-results/visual/390x844/offline.png`
- **Recommended fix:** `src/app/offline/page.tsx:12` `<Logo className="h-6 self-start" />` (or `items-start` on the `main`), and `justify-center` → `justify-start pt-10` to match `/login`.
- **Status:** Fixed + retested (Round 2)

## V-20 — Seeded notification copy uses the old product name
- **Severity:** Cosmetic
- **Page + widths:** `/notifications` at every width (first item: "Open STRNG to see today's workout and recommended loads.")
- **What is wrong:** Body copy says STRNG while the app is DATUM everywhere else. The string is not in `src/` (it is seeded data), so check the workout-reminder notification template / seed.
- **Evidence:** `test-results/visual/1440x900/notifications.top.png`
- **Recommended fix:** Update the reminder text in the seed / notification builder to "Open DATUM…" (or drop the app name: "Today's workout and recommended loads are ready.").
- **Status:** Fixed + retested (Round 2)

## V-21 — Placeholder photo panels read as broken images (and carry the only gradient)
- **Severity:** Low
- **Page + widths:** `/programs` hero (200 px at 390, 300 px at 1440), `/programs/[slug]` hero, `/exercises/[slug]` "DEMONSTRATION" panel (260 px tall at 1440), `/login` and `/signup` left half at ≥1024
- **What is wrong:** `PhotoPanel` renders a dark noise rectangle with a caption chip ("LIFTER WALKING OUT A SQUAT", "LOADED BAR IN A RACK, LOW ANGLE", "DEMONSTRATION", "PHOTO — RACK, CHALK, LOW LIGHT") — on a phone the exercise page spends a full screen on it before any stats. It also uses `linear-gradient(rgb(10 10 10/0.15), var(--bg) 72%)`, the one gradient in the product (the token header says "no gradients"); the hatched `repeating-linear-gradient` on the current week bar is a pattern and reads fine.
- **Evidence:** `test-results/visual/390x844/exercise-bench.png`, `390x844/programs.png`, `1440x900/exercise-bench.png`, `metrics.json` → `gradients`
- **Recommended fix:** `src/components/ui/primitives.tsx:155-168` — until photography lands, cap the panel at `h-24 sm:h-40` on list/detail pages (`/exercises/[slug]` could drop it entirely when `media.length === 0`, the muscle map already covers it), and hide the caption chip (it is alt text for a photo that does not exist). Keep the scrim gradient only when a real image is present.
- **Status:** Obsolete — overtaken by the Round 3 layout and re-verified gone (Round 2)

## V-22 — Programs filter sidebar wraps chips into ragged two-up rows
- **Severity:** Low
- **Page + widths:** `/programs` at 1280, 1440, 1920
- **What is wrong:** The FILTERS column is ~230 px wide, so each chip group wraps 2 + 2 + 2 ("ALL · MUSCLE / STRENGTH · FAT LOSS / FITNESS · ATHLETIC") with uneven right edges; six groups stack to 1100 px while the list beside it is 1400 px. On phones the same filters are a single horizontal scroller with "More filters" and read better.
- **Evidence:** `test-results/visual/1440x900/programs.png`
- **Recommended fix:** `src/features/programs/filters.tsx` — on `lg` render each group as a vertical list of full-width 40 px rows (`flex-col`), or widen the column (`lg:grid-cols-[16rem_minmax(0,1fr)]` in `src/app/(app)/programs/page.tsx`).
- **Status:** Fixed + retested (Round 2)

## V-23 — The workout picker is unreachable while a workout is open
- **Severity:** Low
- **Page + widths:** `/workout` at every width redirects to `/workout/c1f2fb6a-…` (`metrics.json` `expectedPathOk: false`)
- **What is wrong:** A lifter with an open session cannot see the picker / schedule or start a different day without finishing or discarding first; the dock's WORKOUT tab and the home card both lead to the same place.
- **Evidence:** `test-results/visual/390x844/workout-picker.top.png` (identical to `workout-open.top.png`)
- **Recommended fix:** `src/app/(app)/workout/page.tsx` — render the picker with a "Workout in progress — Resume" card at the top instead of `redirect()`.
- **Fix (round 3):** `/workout` no longer redirects. With a workout open it shows a "Resume workout" card above the plan; the plan cards say "Finish or discard the workout in progress to start this one." instead of a Start button (starting would only reopen the open workout). Every other app page except Home carries a sticky "Workout in progress · <name> · 23 min · Resume" bar (`src/components/shell/resume-bar.tsx`, fed by `getActiveWorkout()` in the app layout). Test: `tests/e2e/resume-bar.spec.ts`.
- **Status:** Fixed (round 3, owner decision: yes). Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): `resume-bar.spec.ts` passes on mobile, desktop and mobile-webkit (no bar without a workout; bar on /progress, /programs, /nutrition, /history; Resume opens the workout; no bar on Home or /workout; /workout stays put with one Resume card, no Start buttons and the "Finish or discard…" line; finishing removes the bar). `mobile-ux.spec.ts` passes on mobile and mobile-webkit (skips on desktop by design). Screenshots at ten sizes: the bar shows on /progress and /programs for the demo's open workout, /workout shows the Resume card over the plan, no overflow or console errors. The bar's name and phone layout were fixed on the way (V-51).

## V-24 — Phone tab order visits the dock before the page content
- **Severity:** Low
- **Page + widths:** `/` at 390 (tabs 4–8 are Home/Workout/Programs/Progress/More; "Resume workout" is tab 9)
- **What is wrong:** The bottom nav is rendered before `<main>` in `src/components/shell/nav-shell.tsx`, so keyboard users pass five dock items before reaching the primary action. Focus rings themselves are correct everywhere (2 px `#3D7EFF`, offset 2 px, `:focus-visible` true on all 48 sampled stops).
- **Evidence:** `test-results/visual/focus.json`, `390x844/focus/home-tab-09.png`
- **Recommended fix:** Move the mobile `<nav>` after `<main>` in the shell (CSS `fixed` keeps the visual position) or add a "Skip to content" link as the first focusable.
- **Status:** Fixed + retested (Round 2: skip link)

## V-26 — History detail set tables stretch to the full 1070 px column on desktop
- **Severity:** Low
- **Page + widths:** `/history/[id]` at 1280, 1440, 1920
- **What is wrong:** Each exercise's set table is `w-full` inside the 1070 px content column (`src/app/(app)/history/[id]/page.tsx` set `<table>`), so "W1 105 × 8" sits at x=280 while the "—" RIR and the WARM-UP chip sit at x≈1165–1240 — 900 px of empty row between figure and effort, the phone layout merely stretched. Everything else on desktop (home, progress, profile, settings, admin) re-flows into columns, so this page is the exception.
- **Evidence:** `test-results/visual/1280x800/history-detail.top.png`, `1440x900/history-detail.top.png`
- **Recommended fix:** Wrap the exercise list in `lg:grid lg:grid-cols-2 lg:gap-x-10` (one exercise per cell) or cap the table with `max-w-2xl`; the header stat grid can keep its 4-up width.
- **Status:** Fixed + retested (Round 2)

## V-25 — Admin exercises table: USED IN and STATUS columns touch
- **Severity:** Cosmetic
- **Page + widths:** `/admin/exercises` at 1280, 1440, 1920
- **What is wrong:** Header reads "USED IN STATUS" with no gap and the counts ("16", "94") sit 10 px from the PUBLISHED chips.
- **Evidence:** `test-results/visual/1440x900/admin-exercises.top.png`
- **Recommended fix:** `src/app/(app)/admin/exercises/page.tsx:19` widen the last tracks (`4.5rem_7rem` → `5rem_8rem`) and right-align the USED IN cell with `pr-3`.
- **Status:** Fixed + retested (Round 2)

---

## Checked, no finding

- **Loading states:** no route has a `loading.tsx`; every `(app)` and `(focus)` page wraps its loader in `<Suspense fallback={<…Skeleton />}>` with a page-shaped skeleton (e.g. `WorkoutSkeleton` in `src/app/(focus)/workout/[id]/page.tsx`, `aria-busy` + `sr-only` copy), and `/login` falls back to the form itself. The capture waited for `[aria-busy="true"]` to clear and never screenshotted a skeleton, so none were judged visually. Pages with no Suspense are static (`/offline`, `/forgot-password`). Nothing to report.
- **Hover states:** every interactive component (`Button`, `IconButton`, nav rail/dock items, list rows, chips, links in cards) declares a `hover:` state; the only `.tsx` files with buttons/links and no `hover:` delegate to those components (`admin/error.tsx`, `admin/programs/[id]/page.tsx`, `workout/page.tsx`, `(auth)/layout.tsx`, `verify-email/page.tsx`). Desktop screenshots cannot show hover, so this is a source check only.
- **Focus states:** 2 px `#3D7EFF` outline, 2 px offset, `:focus-visible` on all sampled stops (home ×12 and workout ×6 at 390 and 1440). Issues are only in order (V-24) and the phone stepper (V-10).
- **Desktop merely stretching the phone layout:** home, progress, profile, settings, notifications, search, programs, exercises, body, nutrition and all admin pages re-flow into 2–4 columns or a capped column at ≥1024. The one exception is `/history/[id]` (V-26). `/exercises` at 1920 uses a two-column list inside the 1072 px max width, which is fine.
- **Images / icons:** 0 broken images at any width (`metrics.json` `brokenImages`); the only images are the muscle-map SVGs and lucide icons.

## Pass / fail matrix

Cells in plain text were looked at: every page at 390 and 1440; at 375 home, programs, program-detail, records, body, history-detail; at 430 records, body, workout, history, nutrition, settings, profile; at 812 home, workout, progress, history, admin-programs; at 1024 home, progress, admin-programs, admin-exercise-detail; at 1280 home, programs, history-detail; at 1920 home, progress, settings, exercises. Cells in *italics* were judged from `metrics.json` (0 overflow, 0 errors, tap-target counts identical to the viewed widths) without opening the screenshot.

P = no Medium/High finding at that width (Low/Cosmetic may still apply, see entries). F = failing finding ids. — = not captured.

| Page | 375 | 390 | 430 | 812L | 1024 | 1280 | 1440 | 1920 |
|---|---|---|---|---|---|---|---|---|
| `/` home | P | P | *P* | F V-5 | P | P | P | P |
| `/workout` picker | — (V-23 redirect) | — | — | — | — | — | — | — |
| `/workout/[id]` open | *F V-4 (sheet)* | F V-4 | F V-4 | F V-5 | *P* | *P* | P | *P* |
| `/programs` | P | P | *P* | *F V-5* | *P* | P | P | *P* |
| `/programs/foundation-strength` | P | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/exercises` | *P* | P | *P* | *F V-5* | *P* | *P* | P | P |
| `/exercises/barbell-bench-press` | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/exercises/new` | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/history` | *P* | P | P | F V-5 | *P* | *P* | P | *P* |
| `/history/[id]` | F V-9 | F V-9 | *F V-9* | *F V-5* | *P* | F V-9 V-26 | F V-9 V-26 | *F V-9 V-26* |
| `/progress` | *F V-7* | F V-7 | *F V-7* | F V-5 | F V-6 V-7 | *F V-6 V-7* | F V-6 V-7 | F V-6 V-7 |
| `/progress/records` | F V-8 | F V-8 | P | *F V-5* | *P* | *P* | P | *P* |
| `/body` | P | P | P | *F V-5* | *P* | *P* | P | *P* |
| `/nutrition` | *P* | P | P | *F V-5* | *P* | *P* | P | *P* |
| `/notifications` | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/search?q=bench` | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/profile` | *P* | P | P | *F V-5* | *P* | *P* | P | *P* |
| `/settings` | *P* | P | P | *F V-5* | *P* | *P* | P | P |
| `/login` | *P* | P | *P* | *P* | *P* | *P* | P | *P* |
| `/signup` | *P* | P | *P* | *P* | *P* | *P* | P | *P* |
| `/forgot-password` | *P* | P | *P* | *P* | *P* | *P* | *P* | *P* |
| `/offline` | *P* | P | *P* | *P* | *P* | *P* | *P* | *P* |
| `/admin` | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/admin/programs` | *P* | P | *P* | F V-3 V-5 | F V-3 | *P* | P | *P* |
| `/admin/programs/[id]` builder | *P* | P | *P* | *F V-5* | *P* | *P* | P | *P* |
| `/admin/programs/new` | *F V-2* | F V-2 | *F V-2* | *F V-2 V-5* | *F V-2* | *F V-2* | F V-2 | *F V-2* |
| `/admin/exercises` | *P* | P | *P* | *F V-3 V-5* | F V-3 | *P* | P | *P* |
| `/admin/exercises/[id]` | *F V-2* | F V-2 | *F V-2* | *F V-2 V-5* | F V-1 V-2 | *F V-1 V-2* | F V-1 V-2 | *F V-2* |
| More sheet (phones) | *P* | P | *P* | — | — | — | — | — |
| Substitute sheet (phones) | *F V-4* | F V-4 | *F V-4* | — | — | — | — | — |
| Exercise info sheet (phones) | *P* | P | *P* | — | — | — | — | — |

V-5 (landscape chrome) applies to every page that renders the app shell at 812×375, so it is marked on all shell rows; the 812 cells that were opened are home, the open workout, progress, history and admin programs.

Focus pass (home 12 tabs, open workout 6 tabs, at 390 and 1440): all stops show the 2 px signal outline; see V-10 and V-24 for the two order issues.

## Overflow / tap-target summary (from `test-results/visual/*/metrics.json` and `overlays.json`)

Horizontal overflow (`scrollWidth − innerWidth`) is 0 on every page at every width except `/admin/exercises/[id]` (1024: 167 px, 1280: 92 px, 1440: 23 px). Elements outside the viewport that are not inside an intentional horizontal scroller occur only on `/admin/programs` (812: 20, 1024: 20), `/admin/exercises` (812: 1, 1024: 20) and `/admin/exercises/[id]` (1024–1440: 19–20). Everything else flagged (programs/exercises filter chips, admin week tabs, the monthly totals table) is inside an `overflow-x-auto` scroller.

Small tap targets (< 44×44) on phone widths, counts identical at 375/390/430 unless noted: home 1 (the 79×20 wordmark link), programs 1, program-detail 8 (375/390; 1 at 430 — the 39×56 weekday buttons grow to 44 at 430), exercises 1, exercise-bench 7 (chart tabs 40 px, "Show data table" 16 px, two date links 17 px), exercise-new 1, history 1, history-detail 2, progress 5 (4 × "Show data table"), progress-records 67 (39 date links 12 px + 27 others), body 4 (7D/1Y 42×44, summary), nutrition 3, notifications 2, search 1, profile 3, settings 7 (40 px segmented buttons), login/signup/forgot 1 (wordmark), offline 0, admin 2, admin-programs 1, admin-exercises 4, admin-program-new 31, admin-program-builder 152, admin-exercise-detail 55. The "DATUM home" wordmark link (79×20) is counted on every page.

Dock check (phones, home page scrolled to bottom): last content bottom 684/716/804 vs dock top 739/771/859 — nothing hidden under the dock (`main` has `pb-32`). Console errors / failed requests / broken images: 0 on every page.
```json
{
 "legend": "overflowPx = document.scrollWidth - innerWidth; wide = elements whose box exceeds the viewport width outside an intentional horizontal scroller (inScroller counted separately); small = interactive elements < 44x44 on phone widths; errors = console errors + pageerrors + HTTP>=400 responses",
 "pages": {
  "home": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "workout-picker": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0,
    "redirectedTo": "/workout/c1f2fb6a-dcc8-497d-b06a-480e1d65b43c"
   }
  },
  "workout-open": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "programs": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 18,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 12,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 12,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "program-detail": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 8,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 8,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "exercises": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 7,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 7,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 7,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 3,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "exercise-bench": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "exercise-new": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "history": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "history-detail": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "progress": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 20,
    "small": 5,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 17,
    "small": 5,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 17,
    "small": 5,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "progress-records": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 67,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 67,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 67,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "body": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 4,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 4,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 4,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "nutrition": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "notifications": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "search": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "profile": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 3,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "settings": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 7,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "login": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "signup": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "forgot-password": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "offline": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 1,
    "small": 2,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 2,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin-programs": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 1,
    "small": 1,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 1,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 20,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 20,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin-exercises": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 1,
    "small": 4,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 4,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 4,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 1,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 20,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin-program-new": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 31,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 31,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 31,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin-program-builder": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 20,
    "small": 152,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 20,
    "small": 152,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 20,
    "small": 152,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  },
  "admin-exercise-detail": {
   "375x812": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 55,
    "errors": 0
   },
   "390x844": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 55,
    "errors": 0
   },
   "430x932": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 55,
    "errors": 0
   },
   "812x375": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1024x768": {
    "overflowPx": 167,
    "wide": 20,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1280x800": {
    "overflowPx": 92,
    "wide": 20,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1440x900": {
    "overflowPx": 23,
    "wide": 19,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   },
   "1920x1080": {
    "overflowPx": 0,
    "wide": 0,
    "inScroller": 0,
    "small": 0,
    "errors": 0
   }
  }
 },
 "overlays": [
  {
   "viewport": "375x812",
   "overlay": "more",
   "dialog": {
    "x": 0,
    "y": 521,
    "w": 375,
    "h": 291,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "375x812",
   "overlay": "substitute",
   "dialog": {
    "x": 0,
    "y": 224,
    "w": 375,
    "h": 588,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 28,
     "h": 40
    }
   ]
  },
  {
   "viewport": "375x812",
   "overlay": "info",
   "dialog": {
    "x": 0,
    "y": 65,
    "w": 375,
    "h": 747,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "375x812",
   "overlay": "dock-check",
   "dockTop": 739,
   "lastContentBottom": 684,
   "hiddenPx": 0
  },
  {
   "viewport": "390x844",
   "overlay": "more",
   "dialog": {
    "x": 0,
    "y": 553,
    "w": 390,
    "h": 291,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "390x844",
   "overlay": "substitute",
   "dialog": {
    "x": 0,
    "y": 256,
    "w": 390,
    "h": 588,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 29,
     "h": 40
    }
   ]
  },
  {
   "viewport": "390x844",
   "overlay": "info",
   "dialog": {
    "x": 0,
    "y": 68,
    "w": 390,
    "h": 776,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "390x844",
   "overlay": "dock-check",
   "dockTop": 771,
   "lastContentBottom": 716,
   "hiddenPx": 0
  },
  {
   "viewport": "430x932",
   "overlay": "more",
   "dialog": {
    "x": 0,
    "y": 641,
    "w": 430,
    "h": 291,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "430x932",
   "overlay": "substitute",
   "dialog": {
    "x": 0,
    "y": 344,
    "w": 430,
    "h": 588,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 33,
     "h": 40
    }
   ]
  },
  {
   "viewport": "430x932",
   "overlay": "info",
   "dialog": {
    "x": 0,
    "y": 75,
    "w": 430,
    "h": 857,
    "radius": "6px",
    "bottomGap": 0
   },
   "small": [
    {
     "name": "Close",
     "w": 40,
     "h": 40
    }
   ]
  },
  {
   "viewport": "430x932",
   "overlay": "dock-check",
   "dockTop": 859,
   "lastContentBottom": 804,
   "hiddenPx": 0
  }
 ]
}
```
