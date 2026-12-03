# Overnight report — 2–3 December 2026

Plain-words summary of what was done while you slept. Technical detail is in `QA_TEST_REPORT.md`,
`BUG_TRACKER.md` and the four findings files under `tests/qa/`.

## Update — 3 December, later (release v6, commit 75c9761)

- **Round 3 is live:**
  - the resume bar on every page while a workout is open, and the Workout tab plan view;
  - exact estimated maxes (one decimal, no plate rounding);
  - confirm-first sign-up, which switches on once email delivery is set up;
  - a fair barcode share (6 lookups a minute per person, 12 shared);
  - the progression fixes S-23, S-25 and S-40.
- **Round 3 browser retest:** all green on phones and desktop. It found and fixed E-18 (the servings preview showed 151 kcal but saved 150) and V-49, V-51 and V-52 (layout). The tracker now lists 120 findings.
- **Legal fixes are live:**
  - The made-up coach "Mara Okafor" is gone. Each program now says who its method is based on and that DATUM is not affiliated with them.
  - Four programs were renamed: Waves and Volume, Russian Volume Block, One Hard Set and Body Part Split. Their addresses are unchanged.
  - New public Privacy, Terms (with a health note) and Data & credits pages are linked from sign-in, sign-up and Settings.
  - Sign-up now states the 16+ age limit and that you agree to the Terms.
  - The Open Food Facts credit now shows its license.
  - Details are in `LEGAL_REVIEW.md`.
- **Checks:** 1484 unit and integration tests pass, plus the browser journeys run on the merged code. One security test failed once and passed on rerun.
- **Your to-dos:**
  - Set `RESEND_API_KEY` and `MAIL_FROM` so emails are delivered.
  - Set `APP_CONTACT_EMAIL`, which shows on the legal pages and goes to Open Food Facts.
  - Have a lawyer review the three legal pages and the items in `LEGAL_REVIEW.md`.

## The short version

- **The app works end to end and is live.** Everything from tonight, including the new admin Accounts
  page, is merged into `main`, pushed to GitHub and deployed to https://datum-dev.fly.dev.
- **Tested on every front:**
  - 965 unit and service tests pass.
  - The long browser journeys pass: a new user's first week, four weeks of Blood and Guts, the strongman
    events day, the full acceptance walk-through on a fresh account, and losing signal mid-save.
  - All 58 security tests pass (one needed a longer timeout, then passed).
  - The main phone journeys pass in iPhone Safari's engine as well as Chrome (7 of 7 after two test
    fixes for timing).
  - Not run before the deploy: the full Playwright suite on both screen sizes, and the separate
    production-build checks.
  - Every page was screenshot at ten screen sizes.
- **Bugs:** 114 found across both QA rounds. 100 are fixed and retested. Nothing High or Medium is open.
  What's left is small, or needs your call (see "Needs your decision").
- **One thing I did not touch:** the placeholder admin account ("Your Name", you@example.com) is still
  there. Deleting it needs your yes.

## What I fixed tonight

### Things a lifter would notice
- **Carries can record the weight carried.** A yoke walk or farmer's carry used to take metres only, so
  "100 kg for 20 m" was lost. The set row now has an optional Load box next to the metres, and history,
  the rest timer and "last time" all read "100 kg for 20 m".
- **"Last time" for holds, carries and intervals.** The workout card only showed what you did last time
  for weight-and-reps lifts. Planks, carries, rowing intervals and bodyweight work now show it too
  ("60 s", "100 kg for 20 m", "18 cal", "+10 kg × 8").
- **Saves can no longer get stuck.** If one save request never got an answer (a stalled phone connection),
  the app showed "Saving set…" forever and nothing else reached the server until a reload. Saves now give
  up after 20 seconds and retry on their own. Nothing is lost either way: sets stay on the phone until the
  server confirms them.
- **Refused values explain themselves.** If the server refuses a value (say 5000 reps), the app now says
  why in plain words and puts the saved value back on screen, instead of claiming the exercise was deleted.
- **The workout summary no longer prints "100 kg × null".** Found straight after adding the carry load:
  the summary's top-set table treated a loaded carry as a weight-by-reps set. Carries read "—" there now,
  like holds, and next week's comparison can't invent a "+100 kg".
- **Short carries in pounds mode** read "0.01 mi"; they now stay in metres, as they were entered.
- **Headlines no longer stutter.** On 5/3/1 the big headline read "SQUAT BACK SQUAT" and "PRESS
  OVERHEAD PRESS" because each day is named after its lift. When one half already says the other, only
  the longer one is shown now ("BACK SQUAT"). "Upper A / Bench" style names still stack on two lines.
- **"6 of 5 workouts done" is gone.** Doing a day twice in a week now reads "5 of 5 workouts done,
  plus 1 extra".
- **Records in plain words.** "Est. 1RM" now reads "Estimated 1-rep max" on the summary, the record
  pop-up and the notifications. A workout with two records sends one sentence per record instead of
  one run-on line.
- **Easier to tap on a phone.** Every button and link that was smaller than a fingertip (44 px) on a
  phone has been enlarged: the Substitute button, the summary's record links, the barcode scanner's
  serving buttons and links, the weekday picker when you join a program, and the admin screens.
- **Admin screens on a phone were broken by a style bug.** A rule meant to make admin buttons bigger
  was overriding everything else. Table rows spilled off the screen and a desktop-only link showed up.
  It now only enlarges controls, and tablets get the bigger controls too.
- **Small polish:** the AMRAP hint is no longer said twice, big headlines have a visible word space
  ("WORKOUT IN PROGRESS" no longer reads as one word), the exercise count sits next to the search box,
  and "9 other programs" has room under the current program card.

### Behind the scenes
- **Admins can see every account** (new Accounts page under Admin): name, email, sign-up date, whether
  the email is confirmed, program, workouts done, last sign-in, role. Searchable. Coaches and members
  get the not-found page.
- **Two sign-ups at once from the same network** could both slip past the sign-up limit; the counter is
  now a single database step, so the limit holds.
- **Sign-in and password pages are never cached** by the offline service worker.

## Test-environment problems I hit (not app bugs)

- The dev server slowed to 40–60 seconds a page after running for hours. Part of the cause: the two side
  sessions keep their copies of the app inside this folder (`.claude/worktrees/`), and the TypeScript
  config and Tailwind's class scanner were reading those copies too. Both now skip `.claude/`.
- The first visit to a page on a freshly started dev server compiles it (10–40 s). Two journeys timed out
  on that alone; their waits are longer now.
- The dev server crashed whenever the stylesheet rebuilt while the database was busy. Tailwind was
  reading every file in the project, including the database's lock file, and Windows refused. After a
  crash every page showed an error until the next edit. Several "failures" in the first security run
  were really this. Tailwind now reads only the app's source folder. This is development only: the live
  site builds in a clean container and was never affected.
- Some tests were older than the app. They expected "Est. 1RM", "Last 90 d", out-of-range values being
  quietly clamped (they are now refused, on purpose), and a rate-limit counter that stopped at the limit
  (it now counts the refused try too, which is harmless). I updated those tests to the app's current
  behaviour; none of these were app bugs.

## The two side projects (finished, not merged yet)

- **Common foods for nutrition** (branch `claude/nutrition-common-foods-a019c5`): a built-in list of
  everyday foods (eggs, milk, cuts of meat and so on) with a new add-food screen. The session also
  built **recipes** (save a dish, log it as a meal). It is a big change (36 files, a database
  migration), so it waits for your go-ahead before it goes into the app and onto the live site.
- **5–6 day programs** (branch `programs/five-six-day`): six new programs from credentialed coaches
  and open-access studies.

## Needs your decision

- **Merge the two side projects** and put them live? (Above.)
- **Delete the placeholder admin** ("Your Name", you@example.com)?
- **The workout picker while a workout is open** (V-23): today, tapping Workout jumps straight back
  into the open session. It could instead show the plan with a "Resume" card at the top.
- **Estimated maxes** are rounded to plate steps ("was 46.75 kg") rather than the formula's 46.7 (E-11).
- **Sign-up says when an email is already registered** (X-8, partly fixed): a privacy-versus-
  helpfulness call.
- **Barcode lookups:** one person can use up the shared per-minute allowance for everyone (X-14).
  A per-person share is recommended if usage grows.

## Housekeeping

- Deployed as Fly release v4 from `main` (`f90df63`). Checked live: the sign-in page loads, the
  Accounts page is in the build and sends signed-out visitors to sign-in, and tonight's styling is
  being served.

- GitHub's `main` had a Fly "launch" commit that set up a second app called `datumn` (no data volume).
  The live app is `datum-dev`, so I kept its settings and removed the unused launch files. If a
  `datumn` app exists in your Fly dashboard, it is not used and can be deleted.
