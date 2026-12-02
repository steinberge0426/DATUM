# DATUM — design review of the live app

Reviewed 2026-12-01 against the running build (dev server, demo account + a fresh account). Phone (390×844), read in full: login, signup, home, workout mode (with the rest timer and the tempo pacer), summary (with and without a record), programs, program detail and its open week, progress, history, history detail, body, nutrition, settings, onboarding, recommendations, the three sheets. Phone, viewport crop only: exercises, exercise detail, profile, notifications, search. Not opened: forgot-password, offline, new-exercise; Records was read at a resolution too low for type judgements. Desktop (1440×900): home, workout mode, programs, progress, history, login, onboarding, summary — eight screens, so desktop-only layout issues on the others are not covered here. Evidence: `test-results/visual/<w>x<h>/*.png` from the QA sweep (13:10 today, after the fix pass) plus `test-results/visual/extra/*.png` captured for this review. Admin screens are out of scope.

The question asked of every screen: which choices are DATUM's, and which are the defaults any generated dark app would have? The brief's choices win and are listed first so they don't get "fixed".

## 1. Keep — these are the design

| Choice | Why it is DATUM's | Where |
|---|---|---|
| Near-black ground, three graphite surfaces, one hairline grey | Chosen with the brief (dark only). The surfaces are close enough that the page reads as one slab, which is the point. | `src/app/globals.css` |
| One blue, used only for the next thing to do | The rule holds on every screen: one blue CTA, the active nav item, the logged set. No second accent crept in. | `--color-signal` |
| Condensed black uppercase Archivo as the poster voice | Gym signage / plate stencil. It is the memorable thing. The stencil-split wordmark is the only brand-specific move and it is used sparingly (login and offline only; the nav uses the unsplit form). | `text-display`, `logo.tsx` |
| One radius: 14 px soft rectangles, 2 px only on bars ≤ 8 px (superseded the "sharp corners, no pills" rule on 2 Dec, the owner's call on the plasma-glow canvas) | Consistent everywhere: cards, rows, tiles, pills, buttons, inputs, chips, sheets. The only gradients are the plasma fields under an emitter. | `--radius-soft`, `--radius-bar` |
| Film grain at 4.5 % | Subtle enough to be texture, not decoration. | `body::after` |
| Logged-set bar (3 px blue inset) and the blue tick | Encodes state, not mood. | `bar-left` |
| The coaching lines | "Same load. Push every set to 8 reps before adding weight." / "First time. Pick a load you can lift for 8 reps with about 3 left in the tank." / "Keen to start? Do it today and the schedule carries on from there." This is the voice; more of the app should sound like it. | `workout-mode.tsx`, `page.tsx` |
| Tabular numerals on every number, two-digit set and exercise counts | Board-like, scannable. | `tnum`, `pad2` |
| Onboarding: one question per screen, the user's name in the question | Good hierarchy and copy. | `onboarding-flow.tsx` |
| The tempo meter and the rest timer | Both are specific to lifting and both are controls, not decoration: the meter lights each phase and the timer names the next set (`extra/tempo-pacing-390.png`, `extra/rest-timer-390.png`). Nothing to change. | `tempo-chip.tsx`, `rest-timer.tsx` |

## 2. System-wide — the defaults that crept in

These are one-point fixes: a utility, a primitive, or a convention. Each one is applied in many places, so fixing the source fixes the app.

### D-1 · Every heading has a tracked all-caps eyebrow above it

**Screens:** Home ("READY WHEN YOU ARE, JORDAN"), Programs ("PLANS BUILT WEEK BY WEEK"), Progress ("PERFORMANCE REPORT — LAST 12 WEEKS"), History ("TRAINING JOURNAL"), Body ("ONLY YOU SEE THIS"), Exercises ("LIBRARY"), Records ("BESTS BY EXERCISE"), Summary ("TRAINING COMPLETE"), Login desktop ("STRENGTH, MEASURED"), Recommendations ("YOUR ANSWERS ARE SAVED").
**Evidence:** `390x844/programs.top.png`, `1440x900/progress.top.png`, `extra/summary-390.png`.
**Why it reads as a template:** the same small tracked caps line sits above every page title whether or not it says anything. "Training journal" above HISTORY and "Library" above EXERCISES restate the title. The one that works is the home greeting, because it carries the user's name and the time of day.
**Where:** `PageHeader` `eyebrow` prop, `src/components/ui/primitives.tsx:29–33`; callers in `src/app/(app)/{progress,history,body,exercises,notifications,nutrition}/page.tsx`, `progress/records/page.tsx:23`; hand-rolled in `programs/page.tsx:19`, `(auth)/layout.tsx:14`, summary `page.tsx:61`, recommendations.
**Change:** keep an eyebrow only where it carries information the title doesn't: Home (greeting), Notifications ("15 new"), Nutrition (the date), Body ("Only you see this" is a privacy promise), Progress (the window, "last 12 weeks", better as a sub line under the title than a caps line above it), Summary (the program context, see D-10). Remove Programs, History, Exercises, Records, Login, Recommendations. The title alone, set in `text-display`, is stronger.
**Blast radius:** 6 page files, one line each. e2e: no spec matches an eyebrow (grep of `tests/e2e` for "Training journal", "Library", "Performance report", "Bests by exercise": no hits).

### D-2 · One label style does every job

**Screens:** all.
**Evidence:** any screenshot; count the 11 px tracked caps on `390x844/home.top.png`: greeting, "THIS WEEK", "1 / 4 SESSIONS", "PROGRESS", "DETAILS", "BODYWEIGHT", "STREAK", day names, nav items.
**Why:** `text-label` (11 px / 700 / 0.08 em / uppercase) is used for section titles, stat labels, table headers, links ("DETAILS", "FULL PROGRAM"), meta lines, nav items, chips and the eyebrows above. When every secondary string is the same tracked caps, nothing is secondary to anything else, and the screen reads as a kit. This is the skill's "all caps for labels" tell, applied on every screen (`text-label` appears in about 175 source lines, comments and CSS included).
**Where:** `src/app/globals.css` `@utility text-label`; `Label` primitive `primitives.tsx:25`.
**Change (keep the system, give it tiers):**
- `text-label` stays for things that *name a measurement*: stat-tile labels ("EST. 1RM", "VOLUME / 7 DAYS"), table column heads (SET / WEIGHT / REPS / RIR), the unit after a big number. That is the board vocabulary and it earns the caps.
- Section titles ("This week", "Progress", "Recent activity", "Week by week", "Measurements", "Entries") become 13 px / 800 / sentence case / `text-ink`, no tracking. They are headings; set them like headings.
- Inline links and actions in a header row ("Details", "Full program", "Edit targets", "Log") become 12 px / 700 sentence case in `text-ink-2` with an underline on hover, so they read as links rather than as more labels.
- Meta lines (see D-3) become 12 px / 500 sentence case `text-ink-2`.
- Nav and buttons stay uppercase. That is signage and it is consistent.
**This changes the label system the brief approved, so it is your call, not a defect.** The alternative that keeps every label uppercase is to vary only size and colour (section titles 13 px `text-ink`, meta 11 px `text-ink-3`), which gets about half the benefit.
**Blast radius:** one new utility (`text-heading-sm`) in `globals.css` and the `tailwind-merge` typography group in `src/lib/cn.ts`; the `Section` and `CardHeader` primitives (`primitives.tsx`, used in 7 files) switch to it, then about a dozen per-page `<h2|h3 className="text-label …">` headings are edited by hand. e2e: the change is CSS only (`text-transform`, size, colour); accessible names and the exact-string matchers such as `day1-new-user.spec.ts:81` are unaffected. Verify with `npx playwright test tests/e2e/smoke.spec.ts` after.

### D-3 · Meta strings joined with middle dots and spaced em dashes

**Screens:** Workout mode ("QUADS · GLUTES / BARBELL", "4 × 6–8 · 1 RIR · REST 3 MIN"), History ("Foundation Strength · week 6, day 1 — Chest / Arms / Back"), Programs ("ATHLETIC PERFORMANCE · INTERMEDIATE"), Program detail ("STARTED OCT 26, 2026 · TRAINS MON, TUE, THU, FRI", "BUILD — DONE", "LOAD — THIS WEEK"), Search ("GET STRONGER · BEGINNER · 12 WEEKS · 3 DAYS…"), Notifications ("5 H AGO · WORKOUT REMINDER · OPEN"), Summary ("CHEST / ARMS / BACK — MON 11.30"), Exercises list ("CONDITIONING · MACHINES").
**Evidence:** `390x844/search.top.png`, `390x844/notifications.top.png`, `390x844/program-detail.png`.
**Why:** 'A · B · C' and 'WORD — fragment' are the skill's named template chrome. Here they also truncate: on phones Search shows "12 WEEKS · 3 DAY…" and every program-detail week row shows "Upper A — Bench · Lower A — Squat · Upper B — Press · Lowe…" — the same four names, cut off, twelve times.
**Where:** `week-structure.tsx:107` (`details.join(" · ")` — the day rows in the open week also do this: "Rest 2:30 · 2 warm-up sets", `extra/program-week1-390.png`), `workout-mode.tsx:725`, `program-card.tsx`, `search/page.tsx`, `notifications/page.tsx`, `features/history/workout-list.tsx:61` (the `Fact` row), summary `page.tsx`.
**Change:** use structure instead of punctuation.
- Two facts → two short lines, or a label + value pair ("Rest 3:00" on its own, "1 RIR" on its own) in sentence case.
- Status + phase ("BUILD — DONE") → the phase as a plain word and the status as the existing check/dim treatment the row already has (done rows are already dimmed; the word "DONE" is redundant).
- Lists of training days → the week grid that already exists on Home; in the week rows, show the day names once above the list, not in every row.
- Search result meta → one line of the two facts that distinguish results ("Intermediate, 12 weeks"), not four.
**Blast radius:** ~10 files, copy only. e2e: no spec matches a meta line (grep for "Rest 3", "RIR" in matchers: none; `Week 01 / Day 01` strings in `day1`, `day3`, `day7`, `week2` are the home/workout header, not these lines, and stay as they are). Re-run `smoke`, `day2`, `day3` after.

### D-4 · Numbered sections where there is no sequence

**Screen:** Progress — "01 — STRENGTH", "02 — VOLUME", "03 — BODYWEIGHT", "04 — CONSISTENCY".
**Evidence:** `390x844/progress.png`, `1440x900/progress.top.png`.
**Why:** numbers say "do these in order". Strength, volume, bodyweight and consistency are four independent reports. The 01/02 device belongs to the workout board (exercise 01/06, set 01) where it *is* a sequence, and using it here dilutes it there.
**Where:** `src/app/(app)/progress/page.tsx:101,179,264,313`.
**Change:** plain section titles ("Strength", "Volume", "Bodyweight", "Consistency") in the D-2 heading style; move the exercise picker ("Barbell Bench Press") next to the Strength title on desktop instead of floating right (`1440x900/progress.top.png` shows it disconnected).
**Blast radius:** one file. e2e: no spec matches "01 — Strength" or any of the four titles (grep of `tests/e2e`: no hits).

### D-5 · Placeholder "photo" panels shipped as the hero

**Screens:** Login desktop ("PHOTO — RACK, CHALK, LOW LIGHT"), Programs ("LIFTER WALKING OUT A SQUAT"), Program detail ("LOADED BAR IN A RACK, LOW ANGLE"), Exercise detail ("DEMONSTRATION"), Recommendations ("GET STRONGER"), Home empty state ("Empty rack, lights on"), Home rest day ("Chalked hands on a knurled bar").
**Evidence:** `1440x900/login.top.png`, `390x844/program-detail.png`, `390x844/exercise-bench.top.png`.
**Why:** these are design-comp notes to a photographer, rendered as a smoky noise panel with the caption in a chip. Users read them as broken images (QA V-21). They are also the only gradient in the app. The hero on three important screens is currently an empty box.
**Where:** `PhotoPanel` in `primitives.tsx:154–166`; callers `(auth)/layout.tsx:8`, `programs/page.tsx:68`, `programs/[slug]/page.tsx:57`, `exercises/[slug]/page.tsx:77`, `onboarding/recommendations/page.tsx:58`, `page.tsx:135,281`.
**Change:** until there is real photography, let the type and the data be the hero:
- Programs / program detail: replace the panel with the program's own structure — the 12×4 session grid that already exists lower on the detail page, drawn large (each session a small block, done ones chalk-white, this week's blue). It is specific to the program and it changes as the user trains. Nothing generated looks like it.
- Login desktop: the wordmark at display size, split, with the strapline — no panel.
- Exercise detail: the muscle diagram from the info sheet (already built, `overlay-info-sheet.png`) in place of "DEMONSTRATION".
- Home empty / rest-day states: drop the panel; the headline carries it.
- Keep `PhotoPanel` as a component that renders a real `<img>` when a URL is given and nothing otherwise, so photography can be added later without re-layout.
**Blast radius:** 7 call sites + the primitive. Medium effort because the session grid needs to become a shared component (`features/programs/session-grid.tsx`). Note `exercises/[slug]/page.tsx:77–81`: the panel there is the no-media fallback (`hasMedia` false) and it holds the Back link, so the link must move into the header when the panel goes. e2e: no spec references `PhotoPanel` or a caption (grep: no hits).

### D-6 · Stat-tile grids of equal weight

**Screens:** Home (six tiles: Bodyweight, Streak, Volume / 7 days, PRs / 30 days, Workouts, This week), Summary (Duration, Sets, Volume, Records), Exercise detail (four), Records (three), Nutrition "Last 7 days" (three), History (three per row ×20 rows).
**Evidence:** `390x844/home.png`, `extra/summary-390.png`, `390x844/history.png`.
**Why:** "a big number with a small label, supporting stats" is the skill's named default hero. Six equal tiles say six things matter equally; on a training day one thing matters. On the summary, "RECORDS 00" gets the same weight as the volume — the one number that should never be zero-padded and bold is a zero.
**Where:** `Stat` / `StatGrid` primitives `primitives.tsx:60`; home `page.tsx:425–442`; summary `page.tsx:80`; history `features/history/workout-list.tsx:61` (`Fact` cells).
**Change:**
- Home: one hero stat chosen by context (today's session's main lift target if a session is due; this week's sessions done on a rest day; the bodyweight trend if the user weighs in), then the rest as a single compact row of `label value` pairs. Three tiles maximum.
- Summary: two cases, both captured. With a record (`extra/summary-pr-390.png`) the PR card is already good — "NEW PR / BARBELL HIP THRUST / 275 × 10 / was 265 lb · +10" — but it sits *under* the four equal tiles, so the tiles get the first look. Put the card first and the totals after it as one line. Without a record (`extra/summary-390.png`) there is no headline at all and "RECORDS 00" fills the slot; lead with the top set of the main lift instead ("Bench 210 × 7, matched last session") and hide the records tile when it is zero.
- History rows: one line "81 min · 22 sets · 18,480 lb" becomes "81 min, 22 sets, 18,480 lb" in `text-ink-2`, not three mini stat cells. The display-face date ("11.30") competes with the title; set the date in the same 13 px bold as the volume and let the title be the only display type in the row.
**Blast radius:** home and summary are real layout work (half a day together); history is one line. e2e: `tests/e2e/day6-pr.spec.ts:61` asserts the summary's first `<dl>` contains `Records 01 PR`, so the record count must stay in a `<dl>` (it can move and lose the zero-padding when zero without breaking this, but the matcher should be updated alongside).

### D-7 · Arrows and glyph decoration on actions

**Screens:** Onboarding ("→ CONTINUE"), Progress ("FULL HISTORY FOR BARBELL BENCH PRESS ↗", "RECORDS" with trophy), History ("↗ PROGRESS"), Search results ("↗"), Programs ("LEAVE PROGRAM" with icon).
**Evidence:** `extra/onboarding-390-viewport.png`, `1440x900/progress.top.png`.
**Why:** an arrow appended to a button is the skill's named tell, and here it is inconsistent: some links get ↗, some →, some nothing.
**Where:** `onboarding-flow.tsx:338`, `progress/page.tsx:78,152–153`, `history/page.tsx:69` (the `action` link in the header), `search/page.tsx`.
**Change:** no arrows on buttons. Keep an icon only where it is the whole affordance (the back chevron, the search glass, the bell). Links within a page are words.
**Blast radius:** 5 files, one line each. e2e: buttons are matched by accessible name, which excludes `aria-hidden` icons. Safe.

### D-8 · The login desktop is a landing-page template

**Screen:** Login at 1440.
**Evidence:** `1440x900/login.top.png`.
**Why:** blue eyebrow, three-line headline, one-sentence sub, and a three-column feature strip (PROGRAMMED / PROGRESSIVE / OFFLINE-SAFE) over a placeholder image — that is the generated SaaS left panel. The headline itself ("Open the app. Lift what it says.") is good and specific; the furniture around it is not.
**Where:** `src/app/(auth)/layout.tsx:8–34`.
**Change:** wordmark large and split at the top left, the headline, one sub line, nothing else. Drop the eyebrow and the feature strip (they repeat the sub line). If three proof points are wanted, make them real numbers from the seed ("57 exercises, 9 programs, every set saved offline") set in the stat style, not three labels.
**Blast radius:** one file.

## 3. Screen-specific

### D-9 · Workout mode is top-heavy on phones

**Evidence:** `390x844/workout-open.top.png`, `extra/workout-fresh-390.png`.
**What:** measured on the demo's open Lower A workout (`extra/notes.json`): the first working set's log button spans y = 724–780 px. At 390×844 the dock starts at 772 px, so the button is clipped by the dock; at 375×667 (iPhone SE class, `extra/workout-375x667.png`) the viewport ends at the column header with the first warm-up row under the dock, so no set is reachable without scrolling. Above the sets: the app bar, the workout name at 44 px, "01 / 06 EXERCISES" + the elapsed timer, the muscle meta, the exercise name at 52 px, the prescription line, the Previous / Target pair (two 40 px numbers that here are the same number), then the coaching line. Six blocks of type before the thing the user came to touch.
**Where:** `workout-mode.tsx:586` (workout name), `:718` (exercise name), `:742–746` (previous / target).
**Change:**
- The workout name belongs in the app bar once the page has scrolled, and at 28 px when not; it is context, not the subject. The elapsed timer stays in the bar.
- Previous and Target merge into one line when they are equal ("275 × 8, same as last time") and into one row of two numbers only when they differ. The blue "TARGET" label and the coaching line are saying the same thing; keep the coaching line.
- Net: the first working set should clear the dock at 390×844 and the warm-ups should be in view at 375×667. Re-measure with the same `boundingBox` check after.
**Blast radius:** one file, but `day3-progression.spec.ts:25` parses the card's first `<dl>` text with `/Previous\s*(.*?)\s*Target\s*(.*)$/`, and `day4-substitution.spec.ts:36,49,102` and `week2.spec.ts:51` expect `Previous 40 × 5 Target 42.5 × 5` in that order. Merging the pair visually must keep both `<dt>`/`<dd>` pairs in the DOM (e.g. render the second as visually hidden text when equal), or those four matchers change with it.

### D-10 · Summary: the moment is buried and the CTA has the wrong name

**Evidence:** `extra/summary-390.png` (no record), `extra/summary-pr-390.png` (one record), `extra/summary-1440.png`.
**What:** (a) the four equal tiles come first in both cases; with a record the good PR card is second, without one "RECORDS 00" is the fourth tile (see D-6). (b) The "share card" is a smaller copy of the tiles above it, so the screen shows the same four numbers twice; the share itself is `navigator.share({ text })` (`features/workout/share-button.tsx:18`), so the card is not what gets sent. (c) The primary button says **Finish** on a workout that is already finished — the page is also reached from History → "View summary" days later. It navigates home (`summary/page.tsx:173–174`). (d) "Next session: LOWER A — SQUAT / TODAY / WEEK 06 / DAY 02" is the most useful block on the page and it is the smallest.
**Where:** `src/app/(focus)/workout/[id]/summary/page.tsx:61–174`.
**Change:** order it as *what happened → what it means → what's next*: the PR card (existing) or the top set; one line of totals; the next session as the second-largest element with its own "Start Lower A" when it is today; the existing "See the new record" secondary button stays; the share card dropped, or rendered only as the preview inside a share action if an image share is ever added. Rename the primary button **Done** (or "Back to home"): the workout was finished in the dialog one screen earlier, and this button only navigates home.
**Blast radius:** one file. e2e: every `Finish` matcher in `tests/e2e` (full grep: `day2:182`, `day3:103–104`, `day6:55–56`, `desktop:142–143`, `flows.ts:177–179`, `mobile-ux:90`) targets the workout-mode `header` button or the "Finish workout" dialog, not the summary's button, so the rename is safe; `day6-pr.spec.ts:61` reads the summary's first `<dl>` for `Records 01 PR` (see D-6).

### D-11 · The app dock renders under the onboarding Continue bar

**Evidence:** `extra/onboarding-390-viewport.png` (viewport capture, not a full-page artefact); `extra/onboarding-1440.png` shows the full desktop rail beside step 1 of 8.
**What:** during onboarding a phone shows two bottom bars: the sticky "→ CONTINUE" and, under it, the HOME / WORKOUT / PROGRAMS / PROGRESS / MORE dock; on desktop the full rail with all twelve destinations sits beside the first question. A user who has not finished setup can tap into an empty app; the Continue button also sits 72 px higher than it needs to.
**Where:** `src/app/(app)/layout.tsx:17,26` renders `AppNav` for every `(app)` route; onboarding lives at `(app)/onboarding`.
**Change:** hide the dock (and the desktop rail) while `profiles.onboardedAt` is null, or move `/onboarding` under the `(focus)` group that workout mode already uses for a chrome-free layout.
**Blast radius:** layout only. e2e: `day1-new-user.spec.ts` navigates onboarding by `main` headings and buttons, not the dock. Safe. This is a functional finding; it goes into `tests/qa/findings-e2e.md` as E-12 when fixed.

### D-12 · Programs list: chips that carry no information

**Evidence:** `390x844/programs.png`.
**What:** every one of the nine cards shows four chips, and "COACH MARA OKAFOR" is on all nine because the seed has one coach. Equipment chips ("BARBELL", "DUMBBELLS", "BENCH") repeat the filter the user just applied. Nine cards × four chips = 36 identical boxes on one phone screen.
**Where:** `src/features/programs/program-card.tsx:55–59`.
**Change:** chips only for facts that differ between cards on screen (goal and level, which are already the small-caps line above the title, so even those can go). Equipment becomes a sentence in the description ("Barbell and dumbbells"). The coach chip shows only when the list has more than one coach — conditional, not removed, since real content may have several.
**Blast radius:** one component. e2e: the only `Coach` matcher in `tests/e2e` is `day4-substitution.spec.ts:41` (`Coach pick` on the substitute sheet), not the program cards. Safe.

### D-13 · Program detail: twelve identical, truncated week rows

**Evidence:** `390x844/program-detail.png`, `extra/program-week1-390.png` (week 1 open via `?week=1`).
**What:** each closed week row repeats "Upper A — Bench · Lower A — Squat · Upper B — Press · Lowe…" and a row of four grey bars. The only varying facts are the phase word and done-ness, and those are the smallest text in the row. The open week is good — day cards with the exercise lines — apart from the D-3 meta strings under each exercise.
**Where:** `src/features/programs/week-structure.tsx:37` (each row is a link to `?week=N#week-N`) and `:94–107` (the day list). (`programs/[slug]/page.tsx:149–156` is the restart / training-days disclosure, not the week rows.)
**Change:** closed row = week number, phase word, and the four session blocks (done = chalk, this week = blue outline, future = line). The day names appear once as column heads above the list. The description paragraph above the list already explains the phases, so the phase word can be a plain word, not "BUILD — DONE".
**Blast radius:** two files. e2e (full grep): `day1-new-user.spec.ts:78–82` clicks a link named `/^Week 01/`, expects the URL to contain `week=1` and reads `#week-1` for `h3` day headings and exercise links; `day4-substitution.spec.ts:65` and `desktop.spec.ts:119` open `/programs/first-barbell?week=N` directly. Keep the link name, the `?week=N` URL and the `#week-N` ids.

### D-14 · Date headline runs its words together

**Evidence:** `390x844/home.top.png` ("DECEMBER1"). Already tracked as **V-18**; listed here because it is the first thing on the first screen. The date is `{weekday}<br>{monthDay}` (`page.tsx:46–52`), so the gap that collapses is the one between "DECEMBER" and the digit; other `text-display` strings ("WORKOUT IN PROGRESS", "UPPER A — BENCH") keep their word gaps, so the likely cause is that specific pair (a wide R followed by a narrow 1 at 62 % width) rather than the utility — a hypothesis from the screenshots, not measured. Fix locally and check in the browser: wrap the day number in a `<span className="ml-[0.12em]">`; only go to a global `word-spacing` if other pairs show the same collapse.

### D-15 · Small things seen on the way (already open in BUG_TRACKER)

V-12 (program hero half empty on desktop), V-13 (1024 px truncation), V-19 (offline page alignment), V-20 (notifications still say "Open STRNG"), V-22 (programs filter sidebar chips wrap ragged), V-26 (history detail tables stretched to 1070 px). D-5 covers V-21 directly and reshapes the program hero that V-12 is about, so V-12 should be re-checked after it rather than fixed separately.

## 4. What to apply, in what order

**Tier A — defects and template chrome, low risk (a few hours):** D-1 eyebrows, D-4 Progress numbering, D-7 arrows, D-11 onboarding dock, D-14 date spacing. One-line edits in about ten files plus the `(app)` layout. Re-run `smoke` + `day1` + `day3` afterwards.

**Opt-in — D-2 label tiers (about half a day):** this changes the approved label system, so it is a separate yes or no. CSS and primitives only; no accessible names change.

**Tier B — copy and structure, per screen (about a day):** D-3 meta strings, D-12 program chips, D-13 week rows, D-10 summary order and the Done button, D-8 login panel. Each needs a grep of `tests/e2e` for the strings it changes.

**Tier C — layout work (one to two days):** D-5 replace the photo panels with the session grid, D-6 hero stats on Home and Summary, D-9 workout-mode header collapse. These change what the page is, so each deserves a look in the browser before and after.

None of these touch the data layer or the services. All are reversible per finding.
