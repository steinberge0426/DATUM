# DATUM — Bug tracker

Generated from `tests/qa/findings-*.md` by `scripts/qa/bug-tracker.mjs` on 2026-12-03. Each entry's full record (steps, evidence, root cause, fix) is in its findings file; the ID prefix says which: S = services/engine, E = end-to-end journeys, X = security/API, V = visual/responsive.

**120 findings** — 113 fixed and retested, 0 partially fixed, 2 open, 0 blocked.

| By severity | Total | Fixed | Open |
|---|---:|---:|---:|
| High | 12 | 12 | 0 |
| Medium | 33 | 33 | 0 |
| Medium-Low | 2 | 2 | 0 |
| Low | 51 | 47 | 4 |
| Cosmetic | 19 | 19 | 0 |
| Info | 3 | 0 | 3 |

| ID | Severity | Title | Location | Status |
|---|---|---|---|---|
| E-1 | High | Rest timer + dock cover the whole screen on short viewports (landscape, keyboard up) | src/features/workout/rest-timer.tsx, src/features/workout/workout-mode.tsx (bottom dock) | Fixed, retested |
| E-16 | High | "Add exercise" from the Exercises list closes itself at once; an exercise cannot be added to a session | src/features/workout/workout-mode.tsx (the Exercises <Sheet open={sheet?.kind === "list"}> | Fixed, retested |
| E-17 | High | A set to failure does not count as a working set: from Blood and Guts week 5 the target ignores every "all out" week | src/domain/progression.ts — WORKING_TYPES = new Set(["working", "top", "backoff", "amrap", | Fixed, retested |
| S-2 | High | Progression judged last session against today's rep range, so a lift that sits in two ranges ping-pongs | src/domain/progression.ts (recommend), src/server/services/exercise-history.ts | Fixed, retested |
| S-11 | High | Removing an exercise from a workout left its completed sets counting everywhere | src/server/services/workouts.ts (exercise.delete, set.upsert) | Fixed, retested |
| S-12 | High | A session where the lift was skipped outright reset progression to "start" and blanked "Previous" | src/domain/progression.ts (recommend), src/server/services/workouts.ts (previousFor), src/ | Fixed, retested |
| S-13 | High | Concurrent write transactions fail with SQLITE_BUSY | src/server/db/index.ts — **needs db layer** (not in this QA's scope to edit) | Fixed, retested |
| S-28 | High | 5/3/1 never loaded heavier from one cycle to the next | scripts/seed-data/programs.ts (tm, waveSets, bbbSets) | Fixed, retested |
| S-29 | High | Blood and Guts progression froze from week 4: a set to failure was not a working set | src/domain/progression.ts (WORKING_TYPES) | Fixed, retested |
| S-31 | High | A new rep target read as a miss: fives → fours "decreased", 4 × 3 after 3 × 8 asked for 8 reps at the triple's load minus a step | src/domain/progression.ts (recommend, judgingRange), HISTORY_DEPTH used by workouts.ts / t | Fixed, retested |
| S-43 | High | A save request that never answered held the autosave queue for good ("Saving set…" forever) | src/features/workout/store.ts (flush) | Fixed, retested |
| V-1 | High | Admin exercise editor overflows the viewport on laptop widths |  | Fixed, retested |
| E-2 | Medium | Unsynced set disappears from the screen after a reload when the server row looks newer | src/features/workout/store.ts (hydrate → mergeLocal) | Fixed, retested |
| E-3 | Medium | Warm-up (and drop / myo / rest-pause) rows share one accessible name | src/features/workout/set-row.tsx, src/features/workout/workout-mode.tsx | Fixed, retested |
| E-4 | Medium | Every effort picker is named "Reps in reserve"; duplicate id="effort-label" | src/features/workout/set-row.tsx (EffortPicker) | Fixed, retested |
| E-12 | Medium | Carries are prescribed as "3 sets of 8 reps, leave 2 reps in the tank" and the home table says "3 sets —" | src/features/workout/exercise-card.tsx (prescription line), src/app/(app)/page.tsx (LiftsT | Fixed, retested |
| S-4 | Medium | Profile "PR count" counted every record row, including baselines and session-volume rows | src/server/services/profile.ts (trainingStats.prCount) | Fixed, retested |
| S-5 | Medium | "Same load" recommendations snapped the load to the plate grid | src/domain/progression.ts (hold, reps branches) | Fixed, retested |
| S-6 | Medium | Pound loads lost precision (0.01 kg rounding) so the next jump could land a step short | src/domain/progression.ts (workingLoad) | Fixed, retested |
| S-7 | Medium | Two simultaneous starts opened two live workouts | src/server/services/workouts.ts (startWorkout) | Fixed, retested |
| S-8 | Medium | A stale set.delete removed a set that a newer edit had already updated | src/server/services/workouts.ts (applyOps, set.delete) | Fixed, retested |
| S-10 | Medium | Deleting a parent set left its drop / myo / rest-pause children behind | src/server/services/workouts.ts (set.delete) | Fixed, retested |
| S-14 | Medium | A set id from one of the user's other workouts could be rewritten through an op naming a different workout | src/server/services/workouts.ts (applyOps set.upsert) | Fixed, retested |
| S-16 | Medium | Two simultaneous finishes could write records, activity and notifications twice | src/server/services/workouts.ts (finishWorkout) | Fixed, retested |
| S-17 | Medium | Deleting a workout that held a record left later sessions' better lifts unrecorded | src/server/services/workouts.ts (deleteWorkout) | Fixed, retested |
| S-20 | Medium | Edits to a finished workout recompute totals but never records | src/server/services/workouts.ts (applyOps → recomputeTotals) | Fixed, retested |
| S-27 | Medium | Home hero showed no "previous" on any percentage-based day | src/domain/progression.ts (percentRecommendation), src/server/services/today.ts (heroLift) | Fixed, retested |
| S-30 | Medium | "Previous" for timed holds, carries and intervals carried no seconds, metres or calories | src/server/services/exercise-history.ts (recentExposures), src/server/services/workouts.ts | Fixed, retested |
| S-36 | Medium | Texas Method's Friday five at 90 % of the estimated max was impossible by the app's own model and compounded 5 % a week | scripts/seed-data/programs.ts (heavyFive) | Fixed, retested |
| S-37 | Medium | Strongman carries cannot record their load: the set row shows metres only, and carries never produce volume or a record | src/features/workout/set-row.tsx (showWeight is weight / bodyweight tracking only) — other | Fixed, retested |
| S-38 | Medium | The client tells the lifter "the exercise no longer exists" for any refused op, including the new "invalid" value refusals | src/features/workout/store.ts (flush: hardRejects → one fixed lastError) — other track | Fixed, retested |
| S-41 | Medium | A substitute logged in a different measure kept the original's targets: a stone swapped for a sandbag carry asked for 8 reps | src/server/services/workouts.ts (substituteExercise, inferPrescription, getWorkoutState) | Fixed, retested |
| S-45 | Medium | With a load on a carry, the summary's top-set table read "100 kg × null" | src/server/services/workouts.ts (liftDeltas) | Fixed, retested |
| V-2 | Medium | Admin selects draw the chevron at the top-left corner |  | Fixed, retested |
| V-3 | Medium | Admin tables clip their last columns between 768 and ~1180 px |  | Fixed, retested |
| V-4 | Medium | Sheet close button shrinks under a long title and is under 44 px |  | Fixed, retested |
| V-5 | Medium | Landscape phone: header + dock leave ~170–250 px for content |  | Fixed, retested |
| V-6 | Medium | Progress exercise picker truncates the exercise name with no ellipsis |  | Fixed, retested |
| V-7 | Medium | Column-chart x-axis labels collide ("Nov 23Nov 30") |  | Fixed, retested |
| V-8 | Medium | Records stat tiles misalign on phones because labels wrap |  | Fixed, retested |
| V-9 | Medium | "WARM-UP" chip breaks into two lines in history set tables |  | Fixed, retested |
| V-10 | Medium | Set inputs write to the server on every blur, even with no edit; on phones Tab out of a field lands on nothing |  | Fixed, retested |
| X-1 | Medium | Open redirect after login via ?next= with a tab/newline character | src/app/(auth)/actions.ts → safeNext() | Fixed, retested |
| X-2 | Medium | Rate limiting keyed on the client-controlled X-Forwarded-For; no per-account login throttle | src/app/(auth)/actions.ts → clientKey(), loginAction, signupAction, forgotPasswordAction | Fixed, retested |
| X-3 | Medium | Changing the password did not sign out other devices | src/app/(app)/settings/actions.ts → changePasswordAction; src/server/auth/session.ts | Fixed, retested |
| X-4 | Medium-Low | /api/sync returned 500 for out-of-range timestamps | src/app/api/sync/route.ts (zod schema), src/server/services/workouts.ts applyOps | Fixed, retested |
| X-15 | Medium-Low | Program start date and body dates accepted impossible calendar days | src/app/(app)/programs/actions.ts startSchema.startDate (regex only), | Fixed, retested |
| E-5 | Low | Sync state has no accessible text on phones | src/features/workout/workout-mode.tsx (SyncIndicator) | Fixed, retested |
| E-6 | Low | Inline weight / rep stepper buttons are 32 px wide | src/features/workout/set-row.tsx (NumberField, the sm:flex −/+ buttons) | Fixed, retested |
| E-9 | Low | "PRs / 30 days", "Volume / 7 days" and "Last 90 days" use the wall clock, not the app clock | src/server/services/today.ts lines 195–196 (since30, since7 from Date.now()), src/server/s | Fixed, retested |
| E-10 | Low | Rest timer's "Next" names an untouched warm-up after a working set | src/features/workout/workout-mode.tsx (nextSetLabel) | Fixed, not retested |
| E-14 | Low | A huge load is accepted by the field but silently clamped by the server; after a reload the set reads 1,000 kg | src/features/workout/set-row.tsx (NumberField); server ceilings in src/server/services/wor | Fixed, retested |
| E-15 | Low | The history sheet of a carry shows "— · — · —" for last week's sets | src/server/services/exercise-history.ts (ExerciseSession.sets has weightKg, reps, duration | Fixed, retested |
| S-1 | Low | Home snapshot windows use the wall clock, not the server clock | src/server/services/today.ts (since7, since30), src/server/services/analytics.ts (recordsO | Fixed, retested |
| S-3 | Low | Session "reps" total counted warm-up reps while sets and volume excluded them | src/domain/summary.ts (sessionTotals) | Fixed, retested |
| S-9 | Low | exercise.update ignored last-write-wins; server-created exercise rows carried a server timestamp | src/server/services/workouts.ts (applyOps exercise.update; startWorkout, addExercise, subs | Fixed, retested |
| S-15 | Low | Decimal reps: volume and e1RM were computed from the unrounded value | src/server/services/workouts.ts (applyOps) | Fixed, retested |
| S-18 | Low | "Most reps" records were awarded to timed / distance / calorie sets | src/domain/records.ts | Fixed, retested |
| S-19 | Low | After the last session the home screen says "no program" instead of "program complete" | src/server/services/workouts.ts (afterCompletion flips the enrollment to completed), src/s | Fixed, retested |
| S-21 | Low | Out-of-range set values are clamped silently | src/server/services/workouts.ts (num()), src/app/api/sync/route.ts validation (other area) | Fixed, retested |
| S-26 | Low | leaveProgram would flip a completed enrollment to "abandoned" | src/server/services/programs.ts (leaveProgram) | Fixed, retested |
| S-32 | Low | A scanned product edited to 2 servings differed from 2 servings logged at once | src/server/services/nutrition.ts (updateEntryServings) | Fixed, retested |
| S-34 | Low | A session done ahead of schedule read "Done today" on its own day | src/server/services/today.ts (getToday, the done_today branch) | Fixed, retested |
| S-35 | Low | An ad-hoc carry, hold or interval added to a workout got an 8–12 rep target | src/server/services/workouts.ts (addExercise) | Fixed, retested |
| S-39 | Low | "This week" counts workouts, not program days, so a repeated day reads 6 of 5 | src/server/services/today.ts (snapshot.weeklyDone vs weeklyPlanned) | Fixed, retested |
| S-42 | Low | "Previous" interleaved two blocks of the same lift done in one session | src/server/services/exercise-history.ts (recentExposures, exerciseSessions) | Fixed, retested |
| S-44 | Low | Short carries in pounds mode read "0.01 mi" | src/features/history/set-format.ts (formatDistance) | Fixed, retested |
| V-11 | Low | Monthly totals table is a hidden horizontal scroller on phones |  | Obsolete |
| V-12 | Low | Program description column leaves half the hero card empty on desktop |  | Obsolete |
| V-13 | Low | 1024 px (rail just appeared) truncates day names and program titles |  | Fixed, retested |
| V-14 | Low | Admin controls below 44 px on phone widths |  | Fixed, retested |
| V-15 | Low | Record date links are 12 px tall tap targets |  | Fixed, retested |
| V-16 | Low | "Show data table" disclosures are 16 px tall |  | Fixed, retested |
| V-17 | Low | 40 px segmented controls on athlete pages |  | Fixed, retested |
| V-21 | Low | Placeholder photo panels read as broken images (and carry the only gradient) |  | Obsolete |
| V-22 | Low | Programs filter sidebar wraps chips into ragged two-up rows |  | Fixed, retested |
| V-23 | Low | The workout picker is unreachable while a workout is open |  | Fixed, retested |
| V-24 | Low | Phone tab order visits the dock before the page content |  | Fixed, retested |
| V-26 | Low | History detail set tables stretch to the full 1070 px column on desktop |  | Fixed, retested |
| V-39 | Low | The admin 44 px rule never applied (CSS layer order) |  | Fixed, retested |
| V-40 | Low | Small tap targets left on athlete pages |  | Fixed, retested |
| V-41 | Low | Program weekday picker 40 px wide at 375/390 |  | Fixed, retested |
| V-44 | Low | Record wording: "Est. 1RM" jargon and records run together |  | Fixed, retested |
| V-46 | Low | The dev compiler crashed when CSS rebuilt while the database was busy |  | Fixed, retested |
| V-47 | Low | Headlines repeated the lift: "SQUAT BACK SQUAT", "PRESS OVERHEAD PRESS" |  | Fixed, retested |
| V-48 | Low | Accounts: the role menu ran past the table at 1280 px |  | Fixed, retested |
| V-49 | Low | Recipes: the "Nutrition" back link was 14 px tall |  | Fixed, retested |
| V-51 | Low | The "Workout in progress" bar repeated the day name and cut off the time on phones |  | Fixed, retested |
| X-5 | Low | Password-reset token submission had no rate limit | src/app/(auth)/actions.ts → resetPasswordAction | Fixed, retested |
| X-6 | Low | startWorkout leaks whether a workout UUID exists (409 vs 404) | src/server/services/workouts.ts:118-124 (WorkoutError("conflict", "Workout ID already in u | Fixed, retested |
| X-7 | Low | Misleading "success" for no-op writes on foreign ids | src/server/services/programs.ts leaveProgram ({ok:true} for any enrollment id); | Fixed, retested |
| X-8 | Low | Signup reveals whether an email is registered | src/server/services/auth-service.ts registerUser → "An account with this email already exi | Fixed, retested |
| X-9 | Low | Missing Content-Security-Policy / HSTS |  | Fixed, retested |
| X-10 | Low | Development mailbox /dev/mail is unauthenticated | src/app/dev/mail/page.tsx:11 (if (process.env.NODE_ENV === "production") notFound()), | Fixed, retested |
| X-11 | Low | Email-verification token is consumed by a GET | src/app/(auth)/verify-email/page.tsx (verifyEmail(token) during render) | Fixed, retested |
| X-13 | Low | Barcode lookup stored the upstream record's code verbatim as external_ref | src/server/services/food-sources.ts BarcodeSource.lookupBarcode (externalRef: product.code | Fixed, retested |
| X-14 | Low | One account can spend the shared barcode-lookup minute for everyone | src/app/(app)/nutrition/actions.ts lookupBarcodeAction (barcode:${userId} 30 / min, then | Fixed, retested |
| X-16 | Low | /dev/mail in production answered 200 (page shell) and 307 (anonymous), not 404 | src/app/dev/mail/page.tsx (notFound() inside <Suspense> of a partially prerendered page), | Fixed, retested |
| E-7 | Cosmetic | Recommendations heading reads "Your bestmatch" | src/app/(app)/onboarding/recommendations/page.tsx | Fixed, retested |
| E-8 | Cosmetic | Dashboard says "Log a weigh-in" under the weigh-in logged today | src/app/(app)/page.tsx (Snapshot) | Fixed, retested |
| E-11 | Cosmetic | Previous e1RM and the gain are plate-rounded on the summary ("was 46.75 kg · +13.25") | src/app/(focus)/workout/[id]/summary/page.tsx (recordWas); the same formatter (formatWeigh | Fixed, retested |
| E-13 | Cosmetic | Superset markers glue to the lift name in the home table's accessible names ("A1Barbell Curl") | src/app/(app)/page.tsx (LiftsTable, the groupKey span) | Fixed, retested |
| E-18 | Cosmetic | Editing a scanned entry's servings previews 151 kcal, saves 150 | src/features/nutrition/edit-entry-sheet.tsx (preview), src/server/services/nutrition.ts (u | Fixed, retested |
| S-22 | Cosmetic | Increase reason says "Add 5 lb" while the load moves 7.5 lb from an off-grid start | src/domain/progression.ts (roundToIncrement snaps to the 5 lb / 2.5 kg plate grid by desig | Fixed, retested |
| S-23 | Cosmetic | Unreachable "discarded" branches | src/server/services/workouts.ts | Fixed, retested |
| S-25 | Cosmetic | "Previous" shows the deload session while progression used the last heavy one | src/server/services/workouts.ts (previousFor returns the latest session done; recommend(). | Fixed, retested |
| S-33 | Cosmetic | Push Pull Legs' week-5 note described week 3's change | scripts/seed-data/programs.ts (push-pull-legs weekName) | Fixed, retested |
| S-40 | Cosmetic | Summary lift deltas compare a speed-day top set with the heavy single of the same lift | src/server/services/workouts.ts (liftDeltas: previous = the latest earlier session of the  | Fixed, retested |
| V-18 | Cosmetic | Display headline word space reads as missing ("DECEMBER1") |  | Fixed, retested |
| V-19 | Cosmetic | Offline page: wordmark centred, everything else left-aligned |  | Fixed, retested |
| V-20 | Cosmetic | Seeded notification copy uses the old product name |  | Fixed, retested |
| V-25 | Cosmetic | Admin exercises table: USED IN and STATUS columns touch |  | Fixed, retested |
| V-42 | Cosmetic | AMRAP hint repeated under the program note |  | Fixed, retested |
| V-43 | Cosmetic | Exercises: count line floated far below the search box |  | Fixed, retested |
| V-45 | Cosmetic | "9 other programs" sat flush under the current program card |  | Fixed, retested |
| V-50 | Cosmetic | Recipe editor rows sat on the 44 px limit |  | Fixed, retested |
| V-52 | Cosmetic | Accounts table: email addresses broke mid-word at 1440 px |  | Fixed, retested |
| S-24 | Info | Notes on body tracking (no defect in the services) |  | Noted. |
| X-12 | Info | Informational code-read results (no action needed) |  | Open |
| X-17 | Info | Informational results of round 2 (no action needed) | see each line | Open |
