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
- **Severity:** Medium (raised from Low in round 2: four shipped programs load every set from the e1RM, so a mistyped set inflated every later load and correcting it changed nothing)
- **Location:** `src/server/services/workouts.ts` (`applyOps` → `recomputeTotals`)
- **Steps:** edit a set of a completed workout from 100 to 110 kg through sync.
- **Expected (debatable):** records follow the edit (or the edit is refused).
- **Actual:** totals update, PR rows do not; a lowered set keeps its PR, a raised one earns none.
- **Evidence:** `qa-sync.test.ts > edits to a finished workout keep its totals honest` (totals only). Round 2 (red run on the unfixed build): `qa-engine-edges.test.ts > S-20 … lowering the PR set`: after editing 105 × 8 down to 95 the heaviest-weight record still pointed at the edited workout with `prCount` 1; deleting the record-holding set left a record pointing at a deleted set (`integrityViolations()`).
- **Root cause:** `recomputeTotals` is the only post-edit hook.
- **Fix (round 2):** `applyOps` collects the lifts touched by `set.upsert`, `set.delete` and `exercise.delete` on a completed workout and, after recomputing totals, replays `rebuildRecords` (S-17) for them, refreshing `prCount` on every workout involved including the edited one; no new activity or notification rows.
- **Status:** Fixed, retested (2026-12-02; `qa-engine-edges.test.ts > S-20`, two cases, integrity sweep clean).

## S-21 — Out-of-range set values are clamped silently
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`num()`), `src/app/api/sync/route.ts` validation (other area)
- **Steps:** `weightKg: 1e9, reps: 5000, rir: 99`; `weightKg: -50`.
- **Expected:** reject the op (or at least the record) rather than inventing a value.
- **Actual:** stored as 1000 kg / 1000 reps / RIR 10 / 0 kg with `applied` acknowledged; a 1000 kg × 1000 "set" then becomes a session-volume record.
- **Evidence:** `qa-sync.test.ts > decimal and extreme values` pinned the clamping (round 1). Round 2 (red run): `qa-engine-edges.test.ts > S-21`: 17 out-of-range or non-numeric ops (1e9 kg, −50 kg, NaN, Infinity, 5000 reps, RIR 99, RPE 0 / 11, −5 s, 2-day holds, 1e6 cal, position 9999, bad targets) were all applied.
- **Root cause:** `num()` clamps instead of failing; no zod bounds on the sync payload.
- **Fix (round 2):** `applyOps` validates every numeric field of a `set.upsert` (and `restSec` / `position` of an `exercise.update`) before writing and refuses the op with `reason: "invalid"` and a message ("Reps must be a number between 0 and 1000."); the other ops in the batch still apply; 0 kg, 0 reps, 1000 kg, 1000 reps and RIR 10 remain valid. The route's zod bounds and the client's message are hand-offs (S-38).
- **Status:** Fixed, retested (2026-12-02; services. `src/app/api/sync/route.ts` unchanged — other area).

## S-22 — Increase reason says "Add 5 lb" while the load moves 7.5 lb from an off-grid start
- **Severity:** Cosmetic
- **Location:** `src/domain/progression.ts` (`roundToIncrement` snaps to the 5 lb / 2.5 kg plate grid by design)
- **Steps:** 27.5 lb → "Add 5 lb" → 35 lb; 101.25 kg → "Add 2.5 kg" → 105.
- **Evidence:** `qa-progression.test.ts` (`35`, `105` assertions).
- **Root cause:** the reason string is built from the increment, the load from the rounded sum.
- **Fix (round 2):** the reason states the step the load actually takes (pec-deck 55 → 58 on a 2 kg grid: "Add 3 kg"; 225 lb → 230: still "Add 5 lb").
- **Status:** Fixed, retested (2026-12-02; `qa-cat-olympia-split.test.ts`, `qa-progression.test.ts`).

## S-23 — Unreachable "discarded" branches
- **Severity:** Cosmetic
- **Location:** `src/server/services/workouts.ts`
- **What:** `applyOps` can never answer `discarded` and `finishWorkout` can never throw "This workout was discarded." because `discardWorkout` also sets `deletedAt`, which both ownership queries filter on (callers get `not_found`).
- **Evidence:** `qa-sync.test.ts > refuses to finish an empty workout, and a discarded one is gone` (`not_found` on both). Re-checked 2026-12-02: unchanged (`qa-engine-edges.test.ts > workout lifecycle edges`).
- **Status:** Fixed (round 3): both branches removed, with a comment where the soft-deleted workout is answered "not found".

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
- **Round 2 (2026-12-02):** still two rules. On Texas Method Friday the workout's "Previous" is Wednesday's light squats (the latest session) while the hero and the engine's `previous` show the last heavy session (`qa-cat-texas-method.test.ts > Wednesday's light squats …`); with S-31 the engine's "previous" can also be the last session at today's rep target. The catalogue runner accepts any of the three. Which one "previous" means everywhere is a product decision.
- **Fix (round 3):** `previousFor()` shows the session the recommendation built on (`recommendation.previous.date`), falling back to the latest session done when there is no recommendation. After a deload or a light day, "Previous" and the suggestion now agree. Catalogue runner and `qa-progression` / Texas Method tests updated.
- **Status:** Fixed (round 3, owner decision: one meaning). Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): `day3-progression.spec.ts` passes on mobile and desktop ("Previous" 60 × 5 → 65 × 5 → 70 × 5 next to each target, the row's missed-reps case reads 42.5 × 5); the deload/light-day case itself is covered by the integration tests only, no journey reaches it.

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

---

## Round 2 (2026-12-02)

Second pass on the new catalogue (ten programs modelled on what pros run, 79 exercises, strongman equipment, `fixed.distanceM`), the barcode foods and the open round-1 items. Same method: Vitest integration tests against a fresh SQLite file per test file, the real services under the simulated clock (`DATUM_TEST_NOW`, `startWorkout/finishWorkout({ now })`), no dev server, `data/strng.db` untouched. Baseline before any change: `npm run typecheck && npm run lint && npx vitest run` green at 231 tests.

Files added (all under `tests/`):
- `integration/qa-catalogue.ts` — the catalogue runner: enrols on a Monday, walks N consecutive days with one `it` per day, accepts every recommendation, and checks every screen against an oracle built from the authored templates (`daysForWeek`, `custom` / `fixed` / `scheme` set shapes, enrollment weekdays) and from the sets it sent (volume, reps, bests, "previous", lift deltas, streaks); then history, analytics, records and `integrityViolations()`. `CATALOGUE_START_KG` gives first-exposure loads for every loaded lift.
- `integration/qa-cat-<slug>.test.ts` × 10 — one file per program with program-specific checks after the run: First Barbell 28 days (A/B alternation, +1 increment per session, the plank), Texas Method 49 (bench/press swap, Friday 88 %, Easy week 6, fixed power cleans), 5/3/1 84 (percentages, AMRAP, Easy weeks 4 and 8, Test week 12, BBB), Sheiko 84 (ramps incl. percentage warm-ups, three-a-week dumbbell bench, Intensify, Test top single), Conjugate 84 in pounds (top-lift rotation, 12/10/8 speed waves, 5 lb grid), Push Pull Legs 56 (six days, Easy week 8 "light"), Olympia Split 56 (five days, FST-7), Blood and Guts 56 (failure sets, rep-range edges on one set), Strongman Base 84 (blocks, top sets + back-offs, Test week, distance sets, timed plank, rotating stones, strongman equipment), Contest Cut 35 (calorie intervals).
- `integration/qa-engine-edges.test.ts` — S-21 rejection matrix, S-20 record rebuilds on edits, resume / finish with incomplete sets / empty / twice / discard, ad-hoc carry, substitution.
- `integration/qa-barcode-services.test.ts` — `BarcodeSource` and the nutrition service with a stubbed product database: code shapes, kJ-only and incomplete records, per-100 g storage, maker's serving vs 100 g, n servings, rescale, copy, day and week totals, cache reuse, `beforeFetch` on misses only, ownership.
- `integration/qa-scheduling.test.ts` — Olympia (5-day) and PPL (6-day) make-ups, a double day, a day done twice, out of order, ahead of schedule, week rollover; switching 5/3/1 → Strongman → leave → restart; an admin edit of a shipped program while followed.
- `unit/seed-content.test.ts` gained a percentage-feasibility check over the whole catalogue and a 5/3/1 cycle check; `unit/progression.test.ts` gained block-change and rotation cases.
- `integration/qa-seed.ts`: `acceptAll` now sends measured work the way the workout screen does (seconds / metres / calories only, no invented reps or load).

Run: `npx vitest run tests/integration/qa-cat-*.test.ts tests/integration/qa-engine-edges.test.ts tests/integration/qa-barcode-services.test.ts tests/integration/qa-scheduling.test.ts` (about 30 s), or the whole suite.

"Red run" means the assertion was observed failing on the unfixed build (the first run of the new suite, or the fix toggled off); "by review" means found reading the code.

## S-27 — Home hero showed no "previous" on any percentage-based day
- **Severity:** Medium (the hero's "last time" is blank on 5/3/1, Sheiko, Texas Method and Conjugate main lifts: four of ten programs)
- **Location:** `src/domain/progression.ts` (`percentRecommendation`), `src/server/services/today.ts` (`heroLift`)
- **Steps:** 5/3/1, train the press day (bench BBB sets logged), open home on the bench day.
- **Expected:** hero "previous" = the last bench session's top set with its date.
- **Actual:** `heroLift.previousTop` null for every lift whose day carries percentages: `percentRecommendation` returned `previous: null` and the hero reads `rec.previous` only.
- **Evidence (red run):** `qa-cat-five-three-one.test.ts`, 46 of 84 days: `2026-01-08 hero previous top (barbell-bench-press): expected null not to be null` (same for squat, press, deadlift).
- **Root cause:** the percentage path never looked at history.
- **Fix:** `percentRecommendation(sets, e1rm, config, history)` fills `previous` from the latest judged exposure (heaviest set, ties → more reps: the exercise log's rule, since on a ramp 47.5 × 5 / 55 × 3 / 60 × 1 the lifter remembers the 60); `Recommendation.previous` carries the session's `date`, and the hero uses it instead of re-deriving the exposure.
- **Status:** Fixed, retested (every catalogue day asserts the hero's previous top and date against the oracle).

## S-28 — 5/3/1 never loaded heavier from one cycle to the next
- **Severity:** High (a shipped 12-week program with no progression for a lifter who hits the book's targets)
- **Location:** `scripts/seed-data/programs.ts` (`tm`, `waveSets`, `bbbSets`)
- **Steps:** 5/3/1 by the book: 5–8 reps on every AMRAP set for three cycles.
- **Expected:** cycle 2 and 3 load heavier than cycle 1 (Wendler adds 5 / 10 lb to the training max every cycle regardless of the AMRAP).
- **Actual:** the training max was a fixed 90 % of the estimated max and the e1RM only moves when a set beats it; under Epley the 5+ set at 85 % TM (76.5 %) needs 10 reps, the 3+ set 7, the 1+ set 5 to move it at all, so all three cycles prescribed the same weights.
- **Evidence (red run):** `qa-cat-five-three-one.test.ts > the Easy week … next cycle starts heavier`: week-5 deadlift top set equal to week 1's with 8-rep AMRAPs; `unit/seed-content.test.ts > 5/3/1's training weight steps up every cycle`.
- **Root cause:** the template modelled the TM as a constant percentage of a max that itself rarely moves.
- **Fix:** the training weight is 90 % in cycle 1, 92.25 % in cycle 2 and 94.5 % in cycle 3 (about 2.5 % a cycle, the same step for the BBB and Test-week sets); a strong AMRAP still adds on top.
- **Status:** Fixed, retested (deadlift top set week 2 < 6 < 10, week 3 < 7; Test week ramps 66.2 / 75.6 / 85.1 / 94.5 %).

## S-29 — Blood and Guts progression froze from week 4: a set to failure was not a working set
- **Severity:** High (the program's whole point is the one all-out set; from week 4 every recommendation repeated week 3's)
- **Location:** `src/domain/progression.ts` (`WORKING_TYPES`)
- **Steps:** Blood and Guts weeks 1–5 (the working set is type `failure` from week 4).
- **Expected:** week 5 judged on week 4's failure set (77.5 × 8 → add load).
- **Actual:** `workingSets()` dropped `failure` sets, so a week-4 exposure had "no working set", was skipped like a skipped lift (S-12), and weeks 5–8 all recommended week 3's answer ("reps", 77.5). The home hero's "previous" showed the pre-failure session.
- **Evidence (red run):** `qa-cat-blood-and-guts.test.ts > progresses from the failure set`: weeks 5–8 received `["reps", 77.5]`; `2026-02-02 machine-chest-press home previous top 82: expected [74, 74] to include 82`.
- **Root cause:** `WORKING_TYPES` listed working / top / backoff / amrap only.
- **Fix:** `failure` is a working set to the engine (records, totals and the log already counted it).
- **Status:** Fixed, retested (increase → reps → reps → increase through weeks 4–8; hold in week 8 when the all-out set was harder than the RIR-3 target).

## S-30 — "Previous" for timed holds, carries and intervals carried no seconds, metres or calories
- **Severity:** Medium (every plank, yoke walk, farmer's carry, sandbag, rower and bike shows "—" for last time)
- **Location:** `src/server/services/exercise-history.ts` (`recentExposures`), `src/server/services/workouts.ts` (`previousFor`), `src/lib/workout-types.ts` (`PreviousExposure`); rendering in `src/features/workout/exercise-card.tsx` (other track, see S-37)
- **Steps:** First Barbell Day A twice; open the plank on the second.
- **Expected:** previous shows 40 s × 2.
- **Actual:** `previous.sets` had `weightKg: null, reps: null` only.
- **Evidence (red run):** `qa-cat-first-barbell.test.ts > the plank is a timed hold`: `expected [[undefined, null, null], …] to equal [[40, null, null], …]`; same for yoke metres (`qa-cat-strongman`) and rower calories (`qa-cat-contest-cut`).
- **Root cause:** the exposure rows selected weight / reps / effort only.
- **Fix:** `PerformedSet` and `PreviousExposure.sets` carry optional `durationSec`, `distanceM`, `calories`; `recentExposures` selects them; `previousFor` passes them through.
- **Status:** Fixed, retested (services; UI after the merge: the workout card shows LAST TIME for holds, carries, intervals and bodyweight work in its own measure — "60 s", "100 kg for 20 m", "18 cal", "+10 kg × 8" — picked by `bestSet`; `strongman-events.spec.ts` week 2 and `tests/unit/set-format.test.ts`).

## S-31 — A new rep target read as a miss: fives → fours "decreased", 4 × 3 after 3 × 8 asked for 8 reps at the triple's load minus a step
- **Severity:** High (Strongman Base's three blocks and its rotating stones, Peak's volume → intensity change, any program that changes rep targets)
- **Location:** `src/domain/progression.ts` (`recommend`, `judgingRange`), `HISTORY_DEPTH` used by `workouts.ts` / `today.ts`
- **Steps:** Strongman stones: 3 × 8 at 100 (week 1), 3 × 6 (week 2), 4 × 3 at 116 (week 3), Easy week, 3 × 6 again (week 5).
- **Expected:** a load that fits the new rep target, and progress from the last session at that target once there is one.
- **Actual:** week 5 compared week 3's triples with today's sixes: "Reps fell to 3 (target 6–6)" → decrease to 114 × 6 (two kilos under a triple's load, for sixes). The front squat's 5s → 4s block change answered the same way. Round 1 had pinned this behaviour (`unit/progression.test.ts`: 3 × 5 → 8–12 gives "decrease").
- **Evidence (red run):** `qa-cat-strongman.test.ts > the stones rotate …` and `> the front squat climbs through the blocks` on the unfixed build.
- **Root cause:** `judgingRange` fell back to today's range for disjoint targets, so last time's reps were judged as a miss of a target they were never given; history was four exposures deep, too shallow for an 8s / 6s / 3s / easy rotation.
- **Fix:** when last time's target shares no rep count with today's, the engine looks for the latest exposure at today's target and progresses from it (stones: 100 × 8 made → 102 × 8 three weeks later); when there is none, it estimates from the capacity those sets showed (reps plus reps in reserve, `weightForReps` for today's reps plus target RIR) with the reason "New rep target: 6 instead of 8. About 106 kg from last time's sets, leaving 2 in reserve."; `HISTORY_DEPTH` is 6. Light sessions keep backing off from the latest heavy load whatever its target. Peak week 6 now opens at 147.5 × 3 after 140 × 5 × 5 (was 145, round-1 expectation updated).
- **Status:** Fixed, retested (strongman front squat and stones across 12 weeks, Peak, switching 5/3/1 → Strongman, unit cases).

## S-32 — A scanned product edited to 2 servings differed from 2 servings logged at once
- **Severity:** Low (1 kcal per edit, but the day's total depends on how it was entered)
- **Location:** `src/server/services/nutrition.ts` (`updateEntryServings`)
- **Steps:** log 1 pot (170 g) of a 59 kcal/100 g yogurt, edit it to 2 pots; log 2 pots directly.
- **Expected:** both 201 kcal.
- **Actual:** 200 vs 201: the edit rescaled the rounded 100 kcal snapshot; the direct log computed 59 × 3.4 = 200.6.
- **Evidence (red run):** `qa-barcode-services.test.ts > recomputes a product entry …`: `expected {…} to match { servings: 2, calories: 201 }`; the round-1 `barcode-actions.test.ts` pinned the 200.
- **Root cause:** entries with a serving label were excluded from the "recompute from the food" path.
- **Fix:** an entry whose label is the product's serving or "100 g" is recomputed from the per-100 g row and the grams that serving stands for; other labels and deleted products still rescale the snapshot.
- **Status:** Fixed, retested.

## S-33 — Push Pull Legs' week-5 note described week 3's change
- **Severity:** Cosmetic (content)
- **Location:** `scripts/seed-data/programs.ts` (`push-pull-legs` `weekName`)
- **Steps:** compare the note "One more set on the big lifts, one rep closer to failure on the small ones" (week 5) with `pplScheme`: the fourth set and the RIR drop arrive in week 3, the second RIR drop in week 6.
- **Expected:** notes on the weeks the sets change.
- **Actual:** the note sat on week 5, where nothing changes.
- **Evidence:** `qa-cat-push-pull-legs.test.ts > week 3 adds a set …` (by review of the materialised sets: 3 sets in week 2, 4 in week 3, RIR 3 / 2 / 1 in weeks 2 / 3 / 6).
- **Fix:** week 3 and week 6 notes.
- **Status:** Fixed, retested.

## S-34 — A session done ahead of schedule read "Done today" on its own day
- **Severity:** Low (UX; home said "done today" with nothing done that day)
- **Location:** `src/server/services/today.ts` (`getToday`, the `done_today` branch)
- **Steps:** Olympia Split: on Saturday of week 1 also do Monday's session of week 2; open home on that Monday.
- **Expected:** a rest day with Tuesday previewed (the Monday slot shows completed in the week strip).
- **Actual:** `kind: "done_today"`, `doneToday` = Saturday's workout. Round 1 had pinned the same on Peak's Friday (`qa-programs.test.ts`).
- **Evidence (red run):** `qa-scheduling.test.ts > a session done ahead of schedule …`: `expected 'done_today' to be 'rest'`.
- **Root cause:** `resolveToday` answers "done today" for a completed slot regardless of when it was completed.
- **Fix:** "done today" now means a session of the program was finished today (the latest one is shown, so a make-up plus today's own session still reads done); otherwise the day is a rest day with the next session previewed. Round-1 expectation updated.
- **Status:** Fixed, retested.

## S-35 — An ad-hoc carry, hold or interval added to a workout got an 8–12 rep target
- **Severity:** Low
- **Location:** `src/server/services/workouts.ts` (`addExercise`)
- **Steps:** add Yoke Walk to a live workout.
- **Expected:** sets with a metres target and no reps, like the seeded events day.
- **Actual:** `targetRepsMin/Max` 8–12, `distanceM` null (only `duration` tracking was special-cased).
- **Evidence (red run):** `qa-engine-edges.test.ts > an ad-hoc carry …`: `expected [[8, 12, null], …] to equal [[null, null, 20], …]`.
- **Fix:** distance → 20 m, calories → 30 s interval, duration → 45 s; none of them carries a rep target.
- **Status:** Fixed, retested.

## S-36 — Texas Method's Friday five at 90 % of the estimated max was impossible by the app's own model and compounded 5 % a week
- **Severity:** Medium (content; the program's signature set)
- **Location:** `scripts/seed-data/programs.ts` (`heavyFive`)
- **Steps:** Friday 100 × 5 → e1RM 116.7 → next Friday 90 % = 105 × 5 → e1RM 122.5 → 110 × 5 …
- **Expected:** one plate step a week (the Texas Method's 5 lb), and a hold when Friday is missed.
- **Actual:** 90 % of a five's e1RM is 105 % of that five's load: +5 % every week forever (and Epley says 90 % is a triple, not a five).
- **Evidence (red run):** `unit/seed-content.test.ts > no working set asks for more reps at a percentage than Epley allows`: `texas-method back-squat week 1: 90% for 5 reps (model ceiling 88.2%)` with the fix toggled off; `qa-cat-texas-method.test.ts` pins Friday squats 122.5, 125, 127.5, 130, 132.5 then the Easy week.
- **Fix:** 88 % (2.7 % above last Friday's five: one 2.5 kg / 5 lb step in the usual squat and press range, the same weight again after a missed Friday). The catalogue-wide feasibility check (reps-only Epley ceiling, +2.5 % for plate rounding, +5 % for AMRAP sets) now guards every percentage set.
- **Status:** Fixed, retested.

## S-37 — Strongman carries cannot record their load: the set row shows metres only, and carries never produce volume or a record
- **Severity:** Medium (the events day's yoke, farmer's and sandbag loads are lost; strongman is one of the ten programs)
- **Location:** `src/features/workout/set-row.tsx` (`showWeight` is weight / bodyweight tracking only) — other track; record kinds in `src/domain/records.ts` (no distance kind) — design
- **Steps:** Strongman events day, yoke walk 3 × 15 m with 200 kg.
- **Expected:** a load field beside the metres; a heaviest-carry record, or at least the load in history.
- **Actual:** the client can only send `distanceM`; the services store what they get (`weightKg: null`), so history shows 15 m, no volume, no record; "previous" (after S-30) shows the metres only.
- **Evidence:** `qa-cat-strongman.test.ts > carries are logged in metres only` pins the service behaviour; `set-row.tsx:170` by review.
- **Root cause:** distance tracking has one input; `detectRecords` has no distance / duration kind.
- **Status:** Partly fixed, retested. A carry's set row has an optional LOAD field in the third column; the load is stored on the set and reads "100 kg for 20 m" in history, the history sheet, the rest band and LAST TIME (`strongman-events.spec.ts`). Still open (design): carries add no volume and set no record; a "heaviest carry" / "longest hold" record kind is a product decision.

## S-38 — The client tells the lifter "the exercise no longer exists" for any refused op, including the new "invalid" value refusals
- **Severity:** Medium (with S-21 a refused set is dropped from the outbox under a wrong message; the lifter's screen keeps the value the server never saved)
- **Location:** `src/features/workout/store.ts` (`flush`: `hardRejects` → one fixed `lastError`) — other track
- **Steps:** type 5000 reps (or any value the server refuses), save.
- **Expected:** the row shows the server's message ("Reps must be a number between 0 and 1000.") and keeps the previous saved value, or the input is bounded before it is sent.
- **Actual:** the op leaves the outbox, the status says error with the exercise-missing text, the local set keeps 5000.
- **Evidence:** `store.ts:319-325` by review; the server now returns `rejected: [{ opId, reason: "invalid", message }]` (`qa-engine-edges.test.ts`).
- **Fix (after the merge):** `store.flush` words the error by reason: an `invalid` refusal shows the server's message plus "The saved value is back on screen." and `revertSets` reloads the workout and puts each refused set back to the server's copy (or drops it if the server never stored it; a newer queued edit to the same set still wins); only `not_found` / `exercise_not_found` get "…the exercise or set no longer exists." The header chip, whose reason lived only in a hover `title`, now reads "Not saved" when nothing is queued (there is nothing to retry) and carries the reason as screen-reader text. With E-14 the field already caps at the server's limits, so this is the backstop for any other refusal.
- **Evidence:** `tests/e2e/sync-refusal.spec.ts` rewrites one sync batch in flight to 5,000 reps: on the unfixed client `getByRole('button', { name: /Not saved/ })` was never found (red run); fixed, the chip names "Reps must be a number between 0 and 1000. The saved value is back on screen.", the field returns to 8, the database keeps 8, and the next edit saves.
- **Status:** Fixed, retested (mobile). The route's zod bounds were left as they are: the service refuses per op, which is what lets the rest of a batch land.

## S-39 — "This week" counts workouts, not program days, so a repeated day reads 6 of 5
- **Severity:** Low
- **Location:** `src/server/services/today.ts` (`snapshot.weeklyDone` vs `weeklyPlanned`)
- **Steps:** Olympia week 1: do Friday's session twice.
- **Expected:** 5 of 5 (or 6 sessions, 5 of 5 days).
- **Actual:** `weeklyDone` 6 against `weeklyPlanned` 5 (`qa-scheduling.test.ts > a day done twice …` pins it). The program progress, the cells, `enrollmentHistory` and the week-completed event all count the slot once.
- **Fix (round 2, after the merge):** the snapshot keeps counting sessions (the pinned service test is unchanged); the home line that reads it against the plan now says "5 of 5 workouts done, plus 1 extra" instead of "6 of 5" (`weekWorkoutsDone` in `src/lib/format.ts`, used by `src/app/(app)/page.tsx`).
- **Status:** Fixed, retested (unit: `tests/unit/set-format.test.ts > weekWorkoutsDone`).

## S-40 — Summary lift deltas compare a speed-day top set with the heavy single of the same lift
- **Severity:** Cosmetic
- **Location:** `src/server/services/workouts.ts` (`liftDeltas`: previous = the latest earlier session of the lift, whatever its role)
- **Steps:** Conjugate: heavy box squat single on Monday, 12 × 2 speed box squats at 50 % on Friday.
- **Actual:** Friday's summary says "Box Squat −70 kg", Monday's the opposite. True, but it reads as a loss.
- **Evidence:** `qa-cat-conjugate.test.ts > works up to a top single …` (delta kind "weight", value > 0 on the heavy day).
- **Fix (round 3):** `liftDeltas()` compares with the latest earlier session whose rep target overlaps today's (the S-31 rule); when the lift was trained but never at this target, the CHANGE column reads "New target". Conjugate's Friday speed squats are compared with the last speed day, the heavy single with the last single. Catalogue runner models the rule.
- **Status:** Fixed (round 3). Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): the journeys that end on a summary (`day2-first-workout`, `day3-progression`, `day5-interruption`, `day6-pr`, `ppl-to-531`, `strongman-events`, `interruption-ppl`) pass on mobile and desktop, so the summary renders with the new rule; no journey trains a lift at two rep targets, so the "New target" text itself was not seen in a browser (integration tests only).

## S-41 — A substitute logged in a different measure kept the original's targets: a stone swapped for a sandbag carry asked for 8 reps
- **Severity:** Medium (the events day's curated swaps — stone → sandbag carry, sled → bike, yoke → farmer's handles — are the ones a strongman lifter without the implement reaches for; the swapped sets could not be logged as prescribed)
- **Location:** `src/server/services/workouts.ts` (`substituteExercise`, `inferPrescription`, `getWorkoutState`)
- **Steps:** Strongman Base, Saturday events day: swap Atlas Stone for Sandbag Carry before logging a set.
- **Expected:** the pending sets carry a metres target (20 m, the same default as a carry added by hand) and no reps or load; the program row still names the stone.
- **Actual:** every set kept `targetRepsMin/Max` 8 and no `distanceM`; the card's prescription came from the stone's program rows (the substituted row still read the program's prescription), and the recommendation was the stone's.
- **Evidence (red run):** `qa-substitutions.test.ts > swaps within and across tracking types …` against the pre-fix `workouts.ts` (113cf83): `expected [ [ null, 8, 8, 8, null ], …(2) ] to deeply equal [ Array(3) ]`.
- **Root cause:** substitution rewrote the exercise and load only; the targets were assumed to fit any substitute.
- **Fix:** when the substitute's tracking type differs, the pending sets are re-targeted with the defaults an added exercise gets (distance → 20 m, duration → 45 s, calories → 30 s interval, reps → 8–12) and load cleared; same-tracking swaps keep the prescribed sets (yoke 15 m → farmer's 15 m, log triples → press triples). A substituted row reads its prescription from its own sets (`inferPrescription` now also reports `durationSec` / `distanceM`) and gets no program-based recommendation. The "done today" rule was moved into `sessionDoneToday` / `todayKindFor` so the Programs page agrees with home (S-34).
- **Status:** Fixed, retested (program rows untouched; history, exercise log and records attach to the lift done; next week shows the originals with the right "previous").

## S-42 — "Previous" interleaved two blocks of the same lift done in one session
- **Severity:** Low (only when one exercise appears twice in a session — a substitute plus the day's own block of it, or a lift added twice — but then "previous" and the history sheet read 15, 20, 15, 20, 15, 20 instead of 15, 15, 15, 20, 20, 20)
- **Location:** `src/server/services/exercise-history.ts` (`recentExposures`, `exerciseSessions`)
- **Steps:** Strongman events day: swap Yoke Walk for Farmer's Carry (3 × 15 m) and log the day's own Farmer's Carry (3 × 20 m); next week open Farmer's Carry.
- **Expected:** previous sets in the order they were done: 15, 15, 15, 20, 20, 20.
- **Actual:** `[15, 20, 15, 20, 15, 20]`.
- **Evidence (red run):** `qa-substitutions.test.ts`: `expected [ 15, 20, 15, 20, 15, 20 ] to deeply equal [ 15, 15, 15, 20, 20, 20 ]`.
- **Root cause:** both queries ordered by the workout's start, then by the set's position *within its block*, so two blocks' set 1s came first.
- **Fix:** join the workout exercise and order by block position before set position.
- **Status:** Fixed, retested. The same change carries `distanceM` and `calories` on `exerciseSessions` sets, the service half of E-15 (the history sheet now prints "15 m" / "30 cal").

## S-43 — A save request that never answered held the autosave queue for good ("Saving set…" forever)
- **Severity:** High (every later edit in the session waits behind it; the lifter sees "Saving set…" and nothing reaches the server until the page is reloaded)
- **Location:** `src/features/workout/store.ts` (`flush`)
- **Steps:** Start a workout, log a set while the server is slow to answer one `/api/sync` request (seen on the overnight run: the dev server stalled one request until the browser closed; on a phone, a stalled mobile connection does the same).
- **Expected:** the request gives up after a while and the outbox retries with the usual backoff (ops are idempotent).
- **Actual:** `fetch` had no time limit, `inFlight` stayed true, and every later flush only rescheduled itself 300 ms on; the acceptance journey's database poll saw no write for 15 s with "Saving set…" on screen (trace: one `POST /api/sync` with no response).
- **Root cause:** no timeout on the sync request; the in-flight guard has no way out.
- **Fix:** the request carries `AbortSignal.timeout(20 s)` (not on the keepalive flush at page hide); a timeout lands in the existing offline/backoff path and the outbox is replayed.
- **Status:** Fixed, retested (acceptance and engine-checklist journeys green on a fresh server; sync-refusal still green).

## S-44 — Short carries in pounds mode read "0.01 mi"
- **Severity:** Low (imperial users only, but a 15 m yoke walk read "0.01 mi" in history and on the exercise page)
- **Location:** `src/features/history/set-format.ts` (`formatDistance`)
- **Expected:** the distance as logged: carries are entered in metres in both unit systems.
- **Fix:** miles only from 400 m; shorter distances stay in metres.
- **Status:** Fixed, retested (`tests/unit/set-format.test.ts`: 15 m stays "15 m", a mile reads "1 mi").

## S-45 — With a load on a carry, the summary's top-set table read "100 kg × null"
- **Severity:** Medium (found the moment carries could take a load: the summary's TOP SET PER LIFT row for the carry printed "null", and next week's delta would have read "+100 kg" against an unloaded carry)
- **Location:** `src/server/services/workouts.ts` (`liftDeltas`)
- **Steps:** Strongman events day: log Yoke Walk set 3 as 100 kg for 20 m; finish.
- **Expected:** the carry reads "—" in the weight × reps table, like a hold.
- **Actual (red run):** `strongman-events.spec.ts`: `Received string: "Yoke Walk100 kg × nullFirst"`.
- **Root cause:** a top set was picked by weight alone; a carry's load with no reps qualified.
- **Fix:** a set with no reps carries no weight into the top-set comparison (`asTopSet`).
- **Status:** Fixed, retested (`qa-engine-edges.test.ts` "a loaded carry keeps its load…"; `strongman-events.spec.ts`).

### Re-triage of the open round-1 items
- S-20: **Fixed, retested** in round 2 (severity raised to Medium: four programs load every set from the e1RM, so a mistyped set inflated every future load and the edit did not correct it). `applyOps` rebuilds the touched lifts' records after `set.upsert`, `set.delete` and `exercise.delete` on a completed workout and refreshes the PR counts, with no new activity or notification; `qa-engine-edges.test.ts > S-20`.
- S-21: **Fixed, retested** at the service boundary (`applyOps` refuses the op with `reason: "invalid"` and a message; valid edges 0 / 1000 kg / 1000 reps / RIR 10 still land); the route's zod bounds and the client message are hand-offs (S-38).
- S-22: **Fixed, retested**: the increase reason states the step the load actually takes (pec-deck 55 → 58 says "Add 3 kg"; 225 lb → 230 still "Add 5 lb").
- S-23: Open (harmless), unchanged: `discardWorkout` still sets `deletedAt`, so the `discarded` answers stay unreachable (`qa-engine-edges` finishes/discards through `not_found`).
- S-24: Noted, unchanged.
- S-25: Open, fresh evidence: on Texas Method Friday the workout's "Previous" is Wednesday's light squats while the hero and the engine show the last heavy session (`qa-cat-texas-method.test.ts > Wednesday's light squats …`); the catalogue runner accepts either. One rule for "previous" (latest session, or the one the engine judged) is a product decision.

### Summary
- **Test cases executed:** 952 (whole suite, final run after the substitution work: `qa-substitutions.test.ts`, 4 cases) — **952 passed, 0 failed**; `npm run typecheck` and `npm run lint` clean. 717 are new: 693 across the ten catalogue files (14–84 generated day tests per program plus 3–5 program checks each), 6 engine-edge, 9 barcode-service, 7 scheduling, 2 seed-content cases; six round-1 expectations in five tests were updated to the fixed behaviour (S-21 clamping, S-31 block change ×3, S-32 rescale, S-34 done-today).
- **Programs simulated:** First Barbell 28 days, Texas Method 49, 5/3/1 84, Sheiko Block 84, Conjugate 84 (imperial), Push Pull Legs 56, Olympia Split 56, Blood and Guts 56, Strongman Base 84, Contest Cut 35 — 616 simulated days, 353 sessions, every day asserting home (kind, day, exercises, set count, cells, week strip, next up, hero, streak, 7-day volume, workouts done), the engine (set shapes and targets per exercise, percentage loads against the oracle's e1RM, "previous"), the summary (sets, reps, volume, program flags, `restTomorrow`, `next` and its headline, lift deltas) and, at the end, history, analytics, records and the integrity sweep.
- **Bugs found:** 16 entries S-27 … S-42 — **13 fixed and retested** (S-27 … S-36, S-38, S-41, S-42), **3 open** (S-37 other track; S-39, S-40 design; S-38 fixed after the merge); of the round-1 open items S-20, S-21 and S-22 are fixed and retested, S-23 / S-25 stay open, S-24 noted.
- **Files changed (fixes):** `src/domain/progression.ts`, `src/server/services/workouts.ts`, `src/server/services/today.ts`, `src/server/services/exercise-history.ts`, `src/server/services/nutrition.ts`, `src/lib/workout-types.ts` (additive fields), `scripts/seed-data/programs.ts` (5/3/1 training weight, Texas Friday, PPL notes); after the pause, `src/server/services/program-library.ts` and one formatter in `src/features/workout/sheets/history-sheet.tsx` (S-41, S-42, E-15). No schema or route change.

### Not tested (out of scope or blocked)
- The route and action layers for sync (zod bounds), the rate limiter's buckets (process-global, in `src/app/(app)/nutrition/actions.ts`) beyond the service's miss-only `beforeFetch`, and any rendering (S-30 / S-37 / S-38 are hand-offs).
- A client whose clock disagrees with the server by days (the schedule is judged on the server clock).
- Changing `weekStartsOn` or the timezone mid-program; programs enrolled on a non-Monday beyond the one Thursday case.
- Concurrency beyond round 1's `qa-concurrency.test.ts`.
