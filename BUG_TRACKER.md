# DATUM — Bug tracker

Generated from `tests/qa/findings-*.md` by `scripts/qa/bug-tracker.mjs` on 2026-12-01. Each entry's full record (steps, evidence, root cause, fix) is in its findings file; the ID prefix says which: S = services/engine, E = end-to-end journeys, X = security/API, V = visual/responsive.

**75 findings** — 46 fixed and retested, 1 partially fixed, 26 open, 0 blocked.

| By severity | Total | Fixed | Open |
|---|---:|---:|---:|
| High | 6 | 6 | 0 |
| Medium | 25 | 24 | 1 |
| Low | 32 | 14 | 18 |
| Cosmetic | 10 | 2 | 8 |
| Info | 2 | 0 | 2 |

| ID | Severity | Title | Location | Status |
|---|---|---|---|---|
| E-1 | High | Rest timer + dock cover the whole screen on short viewports (landscape, keyboard up) | src/features/workout/rest-timer.tsx, src/features/workout/workout-mode.tsx (bottom dock) | Fixed, retested |
| S-2 | High | Progression judged last session against today's rep range, so a lift that sits in two ranges ping-pongs | src/domain/progression.ts (recommend), src/server/services/exercise-history.ts | Fixed, retested |
| S-11 | High | Removing an exercise from a workout left its completed sets counting everywhere | src/server/services/workouts.ts (exercise.delete, set.upsert) | Fixed, retested |
| S-12 | High | A session where the lift was skipped outright reset progression to "start" and blanked "Previous" | src/domain/progression.ts (recommend), src/server/services/workouts.ts (previousFor), src/ | Fixed, retested |
| S-13 | High | Concurrent write transactions fail with SQLITE_BUSY | src/server/db/index.ts — **needs db layer** (not in this QA's scope to edit) | Fixed, retested |
| V-1 | High | Admin exercise editor overflows the viewport on laptop widths |  | Fixed, retested |
| E-2 | Medium | Unsynced set disappears from the screen after a reload when the server row looks newer | src/features/workout/store.ts (hydrate → mergeLocal) | Fixed, retested |
| E-3 | Medium | Warm-up (and drop / myo / rest-pause) rows share one accessible name | src/features/workout/set-row.tsx, src/features/workout/workout-mode.tsx | Fixed, retested |
| E-4 | Medium | Every effort picker is named "Reps in reserve"; duplicate id="effort-label" | src/features/workout/set-row.tsx (EffortPicker) | Fixed, retested |
| S-4 | Medium | Profile "PR count" counted every record row, including baselines and session-volume rows | src/server/services/profile.ts (trainingStats.prCount) | Fixed, retested |
| S-5 | Medium | "Same load" recommendations snapped the load to the plate grid | src/domain/progression.ts (hold, reps branches) | Fixed, retested |
| S-6 | Medium | Pound loads lost precision (0.01 kg rounding) so the next jump could land a step short | src/domain/progression.ts (workingLoad) | Fixed, retested |
| S-7 | Medium | Two simultaneous starts opened two live workouts | src/server/services/workouts.ts (startWorkout) | Fixed, retested |
| S-8 | Medium | A stale set.delete removed a set that a newer edit had already updated | src/server/services/workouts.ts (applyOps, set.delete) | Fixed, retested |
| S-10 | Medium | Deleting a parent set left its drop / myo / rest-pause children behind | src/server/services/workouts.ts (set.delete) | Fixed, retested |
| S-14 | Medium | A set id from one of the user's other workouts could be rewritten through an op naming a different workout | src/server/services/workouts.ts (applyOps set.upsert) | Fixed, retested |
| S-16 | Medium | Two simultaneous finishes could write records, activity and notifications twice | src/server/services/workouts.ts (finishWorkout) | Fixed, retested |
| S-17 | Medium | Deleting a workout that held a record left later sessions' better lifts unrecorded | src/server/services/workouts.ts (deleteWorkout) | Fixed, retested |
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
| X-2 | Medium | Rate limiting keyed on the client-controlled X-Forwarded-For; no per-account login throttle | src/app/(auth)/actions.ts → clientKey(), loginAction, signupAction, forgotPasswordAction | Partially fixed |
| X-3 | Medium | Changing the password did not sign out other devices | src/app/(app)/settings/actions.ts → changePasswordAction; src/server/auth/session.ts | Fixed, retested |
| X-4 | Medium | /api/sync returned 500 for out-of-range timestamps | src/app/api/sync/route.ts (zod schema), src/server/services/workouts.ts applyOps | Fixed, retested |
| E-5 | Low | Sync state has no accessible text on phones | src/features/workout/workout-mode.tsx (SyncIndicator) | Fixed, retested |
| E-6 | Low | Inline weight / rep stepper buttons are 32 px wide | src/features/workout/set-row.tsx (NumberField, the sm:flex −/+ buttons) | Fixed, retested |
| E-9 | Low | "PRs / 30 days", "Volume / 7 days" and "Last 90 days" use the wall clock, not the app clock | src/server/services/today.ts lines 195–196 (since30, since7 from Date.now()), src/server/s | Fixed, retested |
| E-10 | Low | Rest timer's "Next" names an untouched warm-up after a working set | src/features/workout/workout-mode.tsx (nextSetLabel) | Fixed, not retested |
| S-1 | Low | Home snapshot windows use the wall clock, not the server clock | src/server/services/today.ts (since7, since30), src/server/services/analytics.ts (recordsO | Fixed, retested |
| S-3 | Low | Session "reps" total counted warm-up reps while sets and volume excluded them | src/domain/summary.ts (sessionTotals) | Fixed, retested |
| S-9 | Low | exercise.update ignored last-write-wins; server-created exercise rows carried a server timestamp | src/server/services/workouts.ts (applyOps exercise.update; startWorkout, addExercise, subs | Fixed, retested |
| S-15 | Low | Decimal reps: volume and e1RM were computed from the unrounded value | src/server/services/workouts.ts (applyOps) | Fixed, retested |
| S-18 | Low | "Most reps" records were awarded to timed / distance / calorie sets | src/domain/records.ts | Fixed, retested |
| S-19 | Low | After the last session the home screen says "no program" instead of "program complete" | src/server/services/workouts.ts (afterCompletion flips the enrollment to completed), src/s | Fixed, retested |
| S-20 | Low | Edits to a finished workout recompute totals but never records | src/server/services/workouts.ts (applyOps → recomputeTotals) | Open |
| S-21 | Low | Out-of-range set values are clamped silently | src/server/services/workouts.ts (num()), src/app/api/sync/route.ts validation (other area) | Open |
| S-26 | Low | leaveProgram would flip a completed enrollment to "abandoned" | src/server/services/programs.ts (leaveProgram) | Fixed, retested |
| V-11 | Low | Monthly totals table is a hidden horizontal scroller on phones |  | Open |
| V-12 | Low | Program description column leaves half the hero card empty on desktop |  | Open |
| V-13 | Low | 1024 px (rail just appeared) truncates day names and program titles |  | Open |
| V-14 | Low | Admin controls below 44 px on phone widths |  | Open |
| V-15 | Low | Record date links are 12 px tall tap targets |  | Open |
| V-16 | Low | "Show data table" disclosures are 16 px tall |  | Open |
| V-17 | Low | 40 px segmented controls on athlete pages |  | Open |
| V-21 | Low | Placeholder photo panels read as broken images (and carry the only gradient) |  | Open |
| V-22 | Low | Programs filter sidebar wraps chips into ragged two-up rows |  | Open |
| V-23 | Low | The workout picker is unreachable while a workout is open |  | Open |
| V-24 | Low | Phone tab order visits the dock before the page content |  | Open |
| V-26 | Low | History detail set tables stretch to the full 1070 px column on desktop |  | Open |
| X-5 | Low | Password-reset token submission had no rate limit | src/app/(auth)/actions.ts → resetPasswordAction | Fixed, retested |
| X-6 | Low | startWorkout leaks whether a workout UUID exists (409 vs 404) | src/server/services/workouts.ts:118-124 (WorkoutError("conflict", "Workout ID already in u | Fixed, retested |
| X-7 | Low | Misleading "success" for no-op writes on foreign ids | src/server/services/programs.ts leaveProgram ({ok:true} for any enrollment id); | Fixed, retested |
| X-8 | Low | Signup reveals whether an email is registered | src/server/services/auth-service.ts registerUser → "An account with this email already exi | Open |
| X-9 | Low | Missing Content-Security-Policy / HSTS |  | Fixed, retested |
| X-10 | Low | Development mailbox /dev/mail is unauthenticated | src/app/dev/mail/page.tsx:11 (if (process.env.NODE_ENV === "production") notFound()), | Open |
| X-11 | Low | Email-verification token is consumed by a GET | src/app/(auth)/verify-email/page.tsx (verifyEmail(token) during render) | Open |
| E-7 | Cosmetic | Recommendations heading reads "Your bestmatch" | src/app/(app)/onboarding/recommendations/page.tsx | Fixed, retested |
| E-8 | Cosmetic | Dashboard says "Log a weigh-in" under the weigh-in logged today | src/app/(app)/page.tsx (Snapshot) | Fixed, retested |
| E-11 | Cosmetic | Previous e1RM and the gain are plate-rounded on the summary ("was 46.75 kg · +13.25") | src/app/(focus)/workout/[id]/summary/page.tsx (recordWas); the same formatter (formatWeigh | Open |
| S-22 | Cosmetic | Increase reason says "Add 5 lb" while the load moves 7.5 lb from an off-grid start | src/domain/progression.ts (roundToIncrement snaps to the 5 lb / 2.5 kg plate grid by desig | Open |
| S-23 | Cosmetic | Unreachable "discarded" branches | src/server/services/workouts.ts | Open |
| S-25 | Cosmetic | "Previous" shows the deload session while progression used the last heavy one | src/server/services/workouts.ts (previousFor returns the latest session done; recommend(). | Open |
| V-18 | Cosmetic | Display headline word space reads as missing ("DECEMBER1") |  | Open |
| V-19 | Cosmetic | Offline page: wordmark centred, everything else left-aligned |  | Open |
| V-20 | Cosmetic | Seeded notification copy uses the old product name |  | Open |
| V-25 | Cosmetic | Admin exercises table: USED IN and STATUS columns touch |  | Open |
| S-24 | Info | Notes on body tracking (no defect in the services) |  | Noted. |
| X-12 | Info | Informational code-read results (no action needed) |  | Open |
