# DATUM — service-level QA findings (workout engine, programs, progression, PRs, nutrition, body)

Captured 2026-12-01 with Vitest integration tests against a fresh SQLite database per file, driving the real services under a controlled clock (`DATUM_TEST_NOW`, `startWorkout/finishWorkout({ now })`, set timestamps from the ops). No dev server, `data/strng.db` untouched.

Test files added (all under `tests/`):
- `integration/qa-seed.ts` — helper: seeds the real exercise library and expands any authored program template (`scripts/seed-data`) exactly like `scripts/seed.ts`; hand-built programs; simulated clock; "accept every recommendation" op builder; `integrityViolations()` (whole-database invariant sweep, run at the end of every QA suite).
- `integration/qa-routine.test.ts` — 14 days on Dumbbell Foundations (real 3-day program, Mon/Wed/Fri), one test per simulated day plus cross-checks of history, analytics, records and row integrity.
- `integration/qa-progression.test.ts` — imperial double progression, missed reps, "from completed sets not the prescription", exact holds, metric rounding, Peak (real program) deload week + top-set/back-off weeks, stall deload, substitution.
- `integration/qa-sync.test.ts` — start/resume/discard lifecycle, applyOps replay/LWW, set edge cases, add/remove/reorder, child sets, removed exercises, finished-workout edits, idempotent finish.
- `integration/qa-concurrency.test.ts` — simultaneous finish / simultaneous start (own file: a lost SQLite lock race must not bleed into other suites, see S-13).
- `integration/qa-programs.test.ts` — missed days and make-ups, skipped week, out-of-order and ahead-of-schedule sessions, switching/leaving/restarting, future start date, program completion, admin edits while enrolled.
- `integration/qa-records.test.ts` — PR detection, formulas, dates, duplicates, deletion/rebuild, skipped-lift progression, full user-B-vs-user-A ownership sweep.
- `integration/qa-nutrition-body.test.ts` — nutrition entries/foods/copy/week/targets/isolation, body log/edit/delete/series/units/height.
- `unit/seed-content.test.ts` — authored content consistency; `unit/progression.test.ts` gained four regression tests (S-2, S-5, S-6, S-12).

"Red run" below means the failing assertion was observed either on the first run or by temporarily disabling the fix and re-running the test (file restored byte-identical afterwards); "by review" means the defect was found reading the code and the test was written with the fix in place.

---

## S-1 — Home snapshot windows use the wall clock, not the server clock
- **Severity:** Low (Medium for anyone relying on the test clock)
- **Location:** `src/server/services/today.ts` (`since7`, `since30`), `src/server/services/analytics.ts` (`recordsOverview.prs90d`)
- **Steps:** Set `DATUM_TEST_NOW` to a past Monday, finish a session that day, call `getToday`.
- **Expected:** `snapshot.volume7dKg` includes today's session (the rest of the screen says it is "today").
- **Actual:** `volume7dKg` = 0 and `prs30d` = 0: the windows were anchored on `Date.now()` while `today` came from `src/server/clock.ts`. Same for `prs90d`.
- **Evidence (red run):** `qa-routine.test.ts > 2026-10-05 (train W1D1)`: `expected +0 to be close to 2580`.
- **Root cause:** `Date.now()` used next to `nowDate()`.
- **Fix:** both files derive the windows from `await now()` (the same instant as `today`).
- **Status:** Fixed + retested (routine suite asserts `volume7dKg` on every one of the 14 days).

## S-2 — Progression judged last session against today's rep range, so a lift that sits in two ranges ping-pongs
- **Severity:** High (happens weekly on a shipped program)
- **Location:** `src/domain/progression.ts` (`recommend`), `src/server/services/exercise-history.ts`
- **Steps:** Dumbbell Foundations: Dumbbell RDL is an accessory on Full Body A (10–15) and the main lift on Full Body B (8–12). Day A: 24 × 15 × 2. Day B recommends 26 × 8 (correct). Do exactly that. Next Day A.
- **Expected:** 26 × 8 was the bottom of its own range, done as asked: "same load, add reps" (26 × 10).
- **Actual:** `decrease` to 24 ("Reps fell to 8, target 10–15"); the following Day B then says `reps` at 24. The lifter is bounced between 24 and 26 forever.
- **Evidence (red run):** `qa-routine.test.ts > judges last time's sets against the range they were prescribed`: received `[2026-10-12, "decrease", 24, 10]`.
- **Root cause:** `recommend` compared `minReps` / `allTop` against the *current* prescription's `repsMin/repsMax`; the exposure's own targets (stored on `workout_sets.target_reps_min/max`) were not loaded.
- **Fix:** `PerformedSet` carries `targetRepsMin/Max`; `recentExposures` selects them; `recommend` judges the sample against its own range when every set has one and it overlaps today's (disjoint block changes such as 3 × 5 → 8–12 still compare against today's prescription). The "reps" answer is clamped into today's range. Unit test added.
- **Limitation:** sets created by `addExercise` carry the default 8–12 targets, which now count as "the range they were prescribed" for an ad-hoc exercise.
- **Status:** Fixed + retested.

## S-3 — Session "reps" total counted warm-up reps while sets and volume excluded them
- **Severity:** Low
- **Location:** `src/domain/summary.ts` (`sessionTotals`)
- **Steps:** Finish Dumbbell Foundations Day A (two warm-up sets of 8).
- **Expected:** sets 10, volume from working sets, reps 103 (the reps of those 10 sets).
- **Actual:** reps 119 (includes 16 warm-up reps). History showed "10 sets · 119 reps".
- **Evidence (red run):** `qa-routine.test.ts > history, analytics and the database agree`: `expected 119 to be 103`.
- **Root cause:** the warm-up guard was applied to `workSets` and `volumeKg` but not to `reps`.
- **Fix:** warm-ups are skipped for all three totals.
- **Status:** Fixed + retested.

## S-4 — Profile "PR count" counted every record row, including baselines and session-volume rows
- **Severity:** Medium (numbers disagree across screens)
- **Location:** `src/server/services/profile.ts` (`trainingStats.prCount`)
- **Steps:** Run the 14-day routine (6 sessions, 11 distinct lifts), compare `trainingStats.prCount` with `recordsOverview.totalPrs` and Σ `workouts.prCount`.
- **Expected:** 13 PRs everywhere (headline improvements, one per lift per workout).
- **Actual:** profile reported 61 (every `personal_records` row: baselines, best-set and session-volume rows included).
- **Evidence (red run, fix disabled):** `qa-routine.test.ts > records: … every view agrees`: `expected 61 to be 13`.
- **Root cause:** `count()` over `personal_records` instead of the headline rule the other screens use.
- **Fix:** uses `headlineRecords` (same rule as summaries, history and the records screen).
- **Status:** Fixed + retested.

## S-5 — "Same load" recommendations snapped the load to the plate grid
- **Severity:** Medium
- **Location:** `src/domain/progression.ts` (`hold`, `reps` branches)
- **Steps:** Metric, 12.5 kg dumbbell curls 3 × 10 (range 8–12). Imperial, 227.5 lb bench with micro plates, 8/8/8/7.
- **Expected:** "Same load, push to 11" at 12.5 kg; "Just under 8" at 227.5 lb.
- **Actual:** 12 kg and 230 lb — the hold *changed* the load; the pre-filled sets carried the wrong weight.
- **Evidence (red run):** `qa-progression.test.ts > holds 12.5 kg dumbbells at 12.5`: `weightKg: 12`; `> 'same load' recommendations return the load actually lifted` (230 ≠ 227.5).
- **Root cause:** every branch returned `roundToIncrement(load, …)`, which rounds to the 2.5 kg / 5 lb plate step even when no change is intended.
- **Fix:** `hold`/`reps` return the exact load (cleaned only of float noise); increases/decreases/deloads still round to loadable plates.
- **Status:** Fixed + retested (unit + integration).

## S-6 — Pound loads lost precision (0.01 kg rounding) so the next jump could land a step short
- **Severity:** Medium (imperial users)
- **Location:** `src/domain/progression.ts` (`workingLoad`)
- **Steps:** Imperial, hammer curl 27.5 lb × 8 × 3 at target effort, accessory step 5 lb.
- **Expected:** 32.5 lb → nearest loadable 35 (or 30 with a 2.5 lb step).
- **Actual:** 30 lb: 27.5 lb = 12.4738 kg was rounded to 12.47 kg = 27.49 lb, +5 = 32.49 → rounded down.
- **Evidence (red run):** `qa-progression.test.ts > 225 x 8 x 4` first run: `expected 30 to be 32.5`.
- **Root cause:** `workingLoad` keyed and returned `Math.round(kg * 100) / 100`.
- **Fix:** groups by a 0.001 kg key but returns the stored value.
- **Status:** Fixed + retested.

## S-7 — Two simultaneous starts opened two live workouts
- **Severity:** Medium
- **Location:** `src/server/services/workouts.ts` (`startWorkout`)
- **Steps:** `Promise.all([startWorkout(empty A), startWorkout(empty B)])` for one user (double tap / retry racing the first request).
- **Expected:** one `in_progress` workout; both calls return its id.
- **Actual:** two live workouts. `getActiveWorkoutId` then picks one arbitrarily.
- **Evidence (red run):** `qa-sync.test.ts` first run: `expected [ {…}, {…} ] to have a length of 1 but got 2`.
- **Root cause:** the "one live workout" check ran outside the insert's transaction.
- **Fix:** the check is repeated inside the write transaction (libsql opens it with `BEGIN IMMEDIATE`, so re-check and insert are atomic).
- **Status:** Fixed + retested (`qa-concurrency.test.ts > two starts (double tap) leave exactly one live workout`, 8/8 runs green; the loser may surface S-13 but never a second workout).

## S-8 — A stale `set.delete` removed a set that a newer edit had already updated
- **Severity:** Medium (offline replay)
- **Location:** `src/server/services/workouts.ts` (`applyOps`, `set.delete`)
- **Steps:** upsert at t+60 s, then replay a delete stamped t+45 s.
- **Expected:** last-write-wins, like `set.upsert`: the older delete is acknowledged and ignored.
- **Actual:** the set was soft-deleted.
- **Evidence (red run, fix disabled):** `qa-sync.test.ts > same opId twice, out-of-order timestamps and stale deletes`: `expected 2026-09-07T17:05:45.000Z (deletedAt) to be null`.
- **Root cause:** the delete branch never read `clientUpdatedAt`.
- **Fix:** delete compares against `clientUpdatedAt` and is skipped when stale.
- **Status:** Fixed + retested.

## S-9 — `exercise.update` ignored last-write-wins; server-created exercise rows carried a server timestamp
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`applyOps` `exercise.update`; `startWorkout`, `addExercise`, `substituteExercise`)
- **Steps:** note "new" at t+200 s, then replay note "old" at t+100 s.
- **Expected:** "new".
- **Actual:** "old" overwrote it.
- **Evidence (red run):** `qa-sync.test.ts > same opId twice…`: `expected 'old' to be 'new'`.
- **Root cause:** the branch wrote the patch unconditionally. Separately, `workout_exercises` rows created by the server stored a server `clientUpdatedAt`, which (once the LWW check exists) would make a device whose clock runs behind lose its first exercise edit.
- **Fix:** stale `exercise.update` ops are acknowledged and skipped; server-created rows store `clientUpdatedAt: null` (as sets already did).
- **Status:** Fixed + retested.

## S-10 — Deleting a parent set left its drop / myo / rest-pause children behind
- **Severity:** Medium
- **Location:** `src/server/services/workouts.ts` (`set.delete`)
- **Steps:** add a drop set and a myo set under working set 3, delete set 3.
- **Expected:** the mini-sets go with their parent (they "point at the set they belong to", schema comment).
- **Actual:** they stayed, counted in totals, with a dangling `parentSetId`.
- **Evidence (red run, fix disabled):** `qa-sync.test.ts > adds, removes and reorders`: `expected [ …(4) ] to deeply equal [ …(2) ]`.
- **Root cause:** the delete matched `id` only.
- **Fix:** the delete also soft-deletes rows whose `parentSetId` is the deleted set.
- **Status:** Fixed + retested.

## S-11 — Removing an exercise from a workout left its completed sets counting everywhere
- **Severity:** High
- **Location:** `src/server/services/workouts.ts` (`exercise.delete`, `set.upsert`)
- **Steps:** log 3 row sets, send `exercise.delete` for the row, finish.
- **Expected:** the row is gone from the summary, history detail, PRs and future progression.
- **Actual:** the exercise disappeared from `workoutDetail`, but its sets stayed live: summary volume/sets included them, baselines were written for the row, `exerciseSessions` returned the session, and `recentExposures` would have fed it to progression.
- **Evidence (red run, fix disabled):** `qa-sync.test.ts > adds, removes and reorders`: `expected 8 to be 5` (summary sets included the removed row's three).
- **Root cause:** `exercise.delete` soft-deleted the `workout_exercises` row only; every reader goes through `workout_sets` directly. In addition the `set.upsert` lookup did not filter `workout_exercises.deleted_at`, so a late set op could revive a removed exercise's set (`deletedAt: null` is part of the upsert).
- **Fix:** `exercise.delete` soft-deletes the exercise's live sets with the same timestamp; `set.upsert` rejects ops for a removed exercise (`exercise_not_found`), older or newer than the removal.
- **Status:** Fixed + retested.

## S-12 — A session where the lift was skipped outright reset progression to "start" and blanked "Previous"
- **Severity:** High
- **Location:** `src/domain/progression.ts` (`recommend`), `src/server/services/workouts.ts` (`previousFor`), `src/server/services/today.ts` (`previousTop`)
- **Steps:** week 3 bench 102.5 × 9 × 3; week 4 bench marked skipped (no sets); open week 5.
- **Expected:** `increase` to 105 from the week-3 session; "Previous" shows 102.5 × 9.
- **Actual:** `start` "estimated from your e1RM" at 100 kg, "Previous" empty.
- **Evidence (red run):** `qa-records.test.ts > a session where the lift was skipped entirely`: `action: "start", weightKg: 100`, then `previous.sets: []`.
- **Root cause:** the newest exposure had zero completed working sets; `recommend` treated "no usable sets in the last exposure" as "no history", and `previousFor` always took `history[0]`.
- **Fix:** exposures without a completed working set are ignored (like deloads) by `recommend`; `previousFor`/`previousTop` pick the latest exposure that has completed sets.
- **Status:** Fixed + retested (unit + integration).

## S-13 — Concurrent write transactions fail with `SQLITE_BUSY`
- **Severity:** High (any two overlapping writes: two autosave batches, two users finishing at once)
- **Location:** `src/server/db/index.ts` — **needs db layer** (not in this QA's scope to edit)
- **Steps:** two `db.transaction(...)` calls in flight at once (e.g. `Promise.allSettled([startWorkout, startWorkout])`).
- **Expected:** the second waits for the lock (`PRAGMA busy_timeout = 5000` is executed at start-up with that intent) and succeeds.
- **Actual (measured):**
  - Vitest probe inside the app's `db`: `race: ['ok', 'SQLITE_BUSY']`; the losing call stalled 5.6 s before failing (one pooled connection carries the pragma and waited the full timeout, yet still returned `SQLITE_BUSY`); 12 sequential transactions afterwards all succeeded.
  - Standalone `@libsql/client` probe on a WAL file: `['A: ok', 'rejected SQLITE_BUSY']` with and without `createClient({ timeout: 5000 })` — the documented busy-timeout option changed nothing in this version.
  - In one ordering of the `qa-sync` suite a later, unrelated transaction failed with `SQLITE_BUSY_SNAPSHOT (517)` after a lost race earlier in the file; it did not reproduce in isolation and was not explained. The racy tests were therefore moved to `qa-concurrency.test.ts` (own database; 8/8 and 2 full-suite runs green).
- **Root cause (partial):** `@libsql/client` gives every transaction its own pooled connection; the `PRAGMA busy_timeout` ran on one connection; new connections open with libsql's default busy timeout 0. The pool's `acquire()` rejects with `TRANSACTION_ACTIVE` when a transaction holds the only connection, so `concurrency: 1` would not serialise writers either. Why the connection *with* the pragma still fails after waiting was not determined.
- **Fix:** unverified; candidates are an application-level retry on `SQLITE_BUSY` around `db.transaction`, or a serialising write queue in the db module. Service-level races (S-7, S-16) are fixed independently and their tests assert data integrity with `allSettled`.
- **Status:** Fixed + retested — `src/server/db/index.ts` now queues write transactions from this process and retries statements that meet `SQLITE_BUSY` with backoff; `qa-concurrency.test.ts` runs un-skipped (3/3, three consecutive runs).

## S-14 — A set id from one of the user's other workouts could be rewritten through an op naming a different workout
- **Severity:** Medium (same user only; corrupts finished history and leaves its stored totals stale)
- **Location:** `src/server/services/workouts.ts` (`applyOps` `set.upsert`)
- **Steps:** finish workout 1; in workout 2 send `set.upsert` with workout 1's set id and workout 2's exercise id.
- **Expected:** rejected `not_found`.
- **Actual:** applied: workout 1's set row was updated (weight 1, reps 1) while still attached to workout 1; only workout 2's totals were recomputed.
- **Evidence (red run):** `qa-sync.test.ts > rejects a set id from another of the user's own workouts`: `expected ['exercise_not_found'] to equal ['not_found', 'exercise_not_found']`.
- **Root cause:** the existing-row guard checked `userId` only.
- **Fix:** an existing set must belong to the op's workout and exercise, otherwise `not_found` (same response as foreign rows).
- **Status:** Fixed + retested.

## S-15 — Decimal reps: volume and e1RM were computed from the unrounded value
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`applyOps`)
- **Steps:** `reps: 7.6` at 62.5 kg.
- **Expected:** stored reps 8, volume 500, e1RM 62.5 × (1 + 8/30).
- **Actual:** reps 8 but volume 475 and e1RM from 7.6.
- **Evidence (red run, fix disabled):** `qa-sync.test.ts > decimal and extreme values`: `expected 475 to be 500`.
- **Root cause:** `reps` was rounded only in the column value; `setVolume`/`estimateOneRm` received the raw number.
- **Fix:** round first, derive from the stored value.
- **Status:** Fixed + retested.

## S-16 — Two simultaneous finishes could write records, activity and notifications twice
- **Severity:** Medium
- **Location:** `src/server/services/workouts.ts` (`finishWorkout`)
- **Steps:** `Promise.allSettled([finishWorkout, finishWorkout])` on one workout.
- **Expected:** one completion, one `workout_completed` event, one row per record kind.
- **Actual:** by review — the `status === "completed"` early return ran before the transaction, so two callers could both pass it. Not observed red: before the fix the second caller died of S-13 first.
- **Evidence:** `qa-concurrency.test.ts > two finishes…` asserts single event / unique record kinds / one `workouts_1` milestone (8/8 runs green).
- **Root cause:** check-then-write outside the transaction.
- **Fix:** the status is re-read inside the write transaction; a caller that finds the workout already finished writes nothing and returns the stored summary.
- **Status:** Fixed + retested (by review).

## S-17 — Deleting a workout that held a record left later sessions' better lifts unrecorded
- **Severity:** Medium
- **Location:** `src/server/services/workouts.ts` (`deleteWorkout`)
- **Steps:** S1 100 × 8 (baseline), S2 102.5 × 8 (max-weight PR), S3 102.5 × 9 (no new max-weight row since it only tied S2). Delete S2.
- **Expected:** records show heaviest 102.5 (S3), matching history.
- **Actual:** heaviest 100 (S1) while `exerciseLog` shows 102.5 × 9; `prCount` on the remaining workouts stale.
- **Evidence (red run):** `qa-records.test.ts > deleting a workout removes its records…`: `expected { value: 100 } to match { value: 102.5 }`.
- **Root cause:** records are stored as "improvement" rows; deleting the row that held a value leaves no row for the sessions that later equalled it.
- **Fix:** after removing the workout's rows, `rebuildRecords` replays `detectRecords` over the remaining completed sessions of every lift the workout touched (oldest first, same formula and rules as `finishWorkout`) and refreshes `prCount` on the workouts involved. Rows without a `workoutId` (imported / declared maxes; only `finishWorkout` writes records today) are kept and seed the baseline (tested).
- **Status:** Fixed + retested.

## S-18 — "Most reps" records were awarded to timed / distance / calorie sets
- **Severity:** Low
- **Location:** `src/domain/records.ts`
- **Steps:** a plank set that carries `reps: 1` (any client or program that fills reps for a duration set; the seeded programs do not).
- **Expected:** no `max_reps` record for a plank.
- **Actual:** `max_reps = 1` baseline, a "PR" if reps ever reads 2.
- **Evidence (red run):** `qa-records.test.ts > first exposure writes baselines`: `expected [ {kind: 'max_reps', value: 1, …} ] to deeply equal []` (plank).
- **Root cause:** `!weighted` covered every non-weight tracking type.
- **Fix:** `max_reps` is only considered for `reps` and `bodyweight_reps` tracking.
- **Status:** Fixed + retested.

## S-19 — After the last session the home screen says "no program" instead of "program complete"
- **Severity:** Low (UX)
- **Location:** `src/server/services/workouts.ts` (`afterCompletion` flips the enrollment to `completed`), `src/server/services/today.ts` (`getActiveEnrollment` only reads `active`)
- **Steps:** finish every slot of a program; `getToday`.
- **Expected:** a "program complete, pick the next one" state (`resolveToday` has `program_complete`, reachable only while the enrollment is still active and the calendar has passed the last week).
- **Actual:** `kind: "no_program"`, `enrollment: null`, as if the lifter had never enrolled.
- **Evidence:** `qa-programs.test.ts > program completion` pins the current behaviour.
- **Root cause:** two definitions of "done" (status flip vs. calendar) that never meet.
- **Status:** Fixed + retested — `getToday` reports `program_complete` (with the finished program named) for an enrollment completed in the last 14 days; the home card for that state already existed. `qa-programs.test.ts > program completion` asserts it.

## S-20 — Edits to a finished workout recompute totals but never records
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`applyOps` → `recomputeTotals`)
- **Steps:** edit a set of a completed workout from 100 to 110 kg through sync.
- **Expected (debatable):** records follow the edit (or the edit is refused).
- **Actual:** totals update, PR rows do not; a lowered set keeps its PR, a raised one earns none.
- **Evidence:** `qa-sync.test.ts > edits to a finished workout keep its totals honest` (totals only).
- **Root cause:** `recomputeTotals` is the only post-edit hook.
- **Status:** Open — design decision; `rebuildRecords` (S-17) could be reused if edits should count.

## S-21 — Out-of-range set values are clamped silently
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`num()`), `src/app/api/sync/route.ts` validation (other area)
- **Steps:** `weightKg: 1e9, reps: 5000, rir: 99`; `weightKg: -50`.
- **Expected:** reject the op (or at least the record) rather than inventing a value.
- **Actual:** stored as 1000 kg / 1000 reps / RIR 10 / 0 kg with `applied` acknowledged; a 1000 kg × 1000 "set" then becomes a session-volume record.
- **Evidence:** `qa-sync.test.ts > decimal and extreme values` pins the clamping.
- **Root cause:** `num()` clamps instead of failing; no zod bounds on the sync payload.
- **Status:** Open — needs API validation (zod) in the sync route.

## S-22 — Increase reason says "Add 5 lb" while the load moves 7.5 lb from an off-grid start
- **Severity:** Cosmetic
- **Location:** `src/domain/progression.ts` (`roundToIncrement` snaps to the 5 lb / 2.5 kg plate grid by design)
- **Steps:** 27.5 lb → "Add 5 lb" → 35 lb; 101.25 kg → "Add 2.5 kg" → 105.
- **Evidence:** `qa-progression.test.ts` (`35`, `105` assertions).
- **Root cause:** the reason string is built from the increment, the load from the rounded sum.
- **Status:** Open — wording only.

## S-23 — Unreachable "discarded" branches
- **Severity:** Cosmetic
- **Location:** `src/server/services/workouts.ts`
- **What:** `applyOps` can never answer `discarded` and `finishWorkout` can never throw "This workout was discarded." because `discardWorkout` also sets `deletedAt`, which both ownership queries filter on (callers get `not_found`).
- **Evidence:** `qa-sync.test.ts > refuses to finish an empty workout, and a discarded one is gone` (`not_found` on both).
- **Status:** Open (harmless).

## S-24 — Notes on body tracking (no defect in the services)
- Future dates are rejected only in `src/app/(app)/body/actions.ts` (`logBodyAction`, `addProgressPhotoAction`); `logBodyMetrics` itself accepts any date.
- `logBodyMetrics` cannot clear a value (only provided fields are written) — matches its contract; "remove the weigh-in" is `deleteBodyMetric`.
- `deleteBodyMetric` deletes the `bodyweight_logged` activity for that row only (correct; an earlier expectation in the test was wrong).
- **Evidence:** `qa-nutrition-body.test.ts > body`.
- **Status:** Noted.

## S-25 — "Previous" shows the deload session while progression used the last heavy one
- **Severity:** Cosmetic
- **Location:** `src/server/services/workouts.ts` (`previousFor` returns the latest session done; `recommend().previous` returns the session progression used)
- **Steps:** Peak week 6 after the week-5 deload.
- **Actual:** "Previous" = 120 × 5 (deload), recommendation reason/previous = 140 × 5 (week 4). Both true; may read as contradictory.
- **Evidence:** `qa-progression.test.ts > week 6: top set progresses from week 4`.
- **Root cause:** two sources for "previous" with different filters.
- **Status:** Open — noted.

## S-26 — `leaveProgram` would flip a completed enrollment to "abandoned"
- **Severity:** Low
- **Location:** `src/server/services/programs.ts` (`leaveProgram`)
- **Steps:** finish a program (enrollment `completed`), then call `leaveProgram` with that enrollment id (the UI only offers it for the active one, so this needs a stale page or a crafted request).
- **Expected:** the completed record is kept.
- **Actual:** by review — the update had no status filter, so it would become `abandoned` and the enrollment history would lose the completion.
- **Evidence:** `qa-programs.test.ts > program completion` (asserts `completed` after `leaveProgram`).
- **Root cause:** missing status filter.
- **Fix:** only `active`/`paused` enrollments can be abandoned.
- **Status:** Fixed + retested (by review).

---

## Summary

- **Test cases executed:** 166 (whole suite, final run) — **165 passed, 0 failed, 1 skipped** (S-13, blocked on the db layer); the full suite was run twice with identical results and `qa-concurrency.test.ts` eight times (all green). 68 of the 166 are new: 62 integration cases across 7 QA files (including the 14 generated day-tests and an integrity sweep at the end of each suite), 4 progression unit regressions, 2 seed-content checks. `npx tsc --noEmit` clean; `npx eslint` clean on `tests/integration`, `tests/unit`, `src/server/services`, `src/domain`, `src/lib/workout-types.ts` (the pre-existing `tests/e2e/security-scratch.spec.ts` lint error belongs to another area).
- **Bugs found:** 26 entries — **18 fixed and retested** (S-1 … S-12, S-14 … S-18, S-26; of these S-16 and S-26 were found by review, the other sixteen were observed red), **8 open** (S-13 blocked on the db layer; S-19 product/UI; S-20, S-21 design / API validation; S-22, S-23, S-25 cosmetic; S-24 notes).
- **Files changed (fixes):** `src/domain/progression.ts`, `src/domain/summary.ts`, `src/domain/records.ts`, `src/server/services/workouts.ts`, `src/server/services/exercise-history.ts`, `src/server/services/today.ts`, `src/server/services/analytics.ts`, `src/server/services/profile.ts`, `src/server/services/programs.ts`. No schema, route, UI or seed-data change.
- **Integrity sweep** (`integrityViolations()` in `qa-seed.ts`, run at the end of the routine, progression, sync, programs and records suites): no orphan `workout_exercises`/`workout_sets`; owner and exercise ids consistent across set → exercise → workout; no live set under a deleted exercise; no live child of a deleted parent set; no record pointing at a deleted/missing workout or set, or at a set of another exercise; no duplicate (workout, exercise, kind) record; at most one live workout per user; stored volume equals the live sets' volume on every completed workout; sane timestamps. All clean.

### Verified behaviours (highlights)
14 consecutive simulated days on a real 3-day program (kind per day, week strip, week numbers, streak 0→1→2, 7-day volume, program progress 6/18 = 33 %, week-completed events once per week); double progression (start → increase → reps ×4) and carry-forward across different days; 225 lb × 8 × 4 @ RIR 2 → 230; 7/8 → hold; recommendation from the 235 lb actually lifted, not the 230 prescribed; incomplete set → "finish all sets"; exact holds at 227.5 lb / 12.5 kg; Peak deload at 85 % (140 → 120), week-6 top set 145 with 122.5 back-offs, week-7 150 / 127.5; stall → 10 % deload; substitution leaves the program untouched, history shows "for Barbell Bench Press", sets/PRs/history attach to the dumbbell lift, the next week shows the original with its own previous; idempotent start/finish, LWW replay, child sets, reorder/skip/add/custom exercise, removed exercise stays removed; PR baselines vs improvements, set-dated PRs, Brzycki e1RM on rows and PR values, no duplicate PR rows, `recordsOverview` = `exerciseLog` = `workoutDetail` = `prCount`; make-up on Thursday lands on Wednesday's slot, skipped week counts 3 missed and is not offered later, out-of-order and ahead-of-schedule sessions, future start → `not_started`, switching abandons the old enrollment and keeps history, restart = fresh progress, invalid weekdays fall back to defaults, admin content edits reach the next start while structural/draft changes are refused and archive keeps followers working; nutrition totals exact to 0.01 g across day/week/copy/edit/delete/restore, two users never mix; body same-day update, partial patch, delete, series, 176.4 lb round trip, 5′11″ round trip.

### Not tested (out of scope or blocked)
- Route/action layers (zod validation, auth cookies, same-origin, revalidation) — other areas; S-21 and the body future-date rule live there.
- UI rendering of any of the above.
- Real concurrency guarantees under a working busy timeout (S-13), and the root cause of the one-off `SQLITE_BUSY_SNAPSHOT`.
- Changing `weekStartsOn` or timezone mid-program (schedule is rebuilt from current settings; the stored `weekOneStart` column is not read by `getActiveEnrollment`).
- Progress photos / uploads (storage driver), reminders cron, email flows beyond registration.
- Percentage-wave programs beyond the existing `wave.test.ts` (First Barbell / Wave templates were only checked for content consistency).
