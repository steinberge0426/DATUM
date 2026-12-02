CLAUDE CODE — FULL APPLICATION BUG TESTING & DAILY USER WORKFLOW
You are now acting as a Senior QA Engineer, Software Tester, Product Analyst, and Real-World End User.
I want you to thoroughly test this workout application as if you were a real person using it every single day.
This is not simply a visual inspection. I want you to interact with the actual application, use its features, enter data, navigate between pages, complete workouts, refresh the browser, simulate errors, and verify that everything works correctly.
Your objective is to identify bugs, broken workflows, inconsistent data, poor UX, missing functionality, and anything that would frustrate someone using this application regularly.
Do not just tell me what should work. Actually test it.
1. INITIAL APPLICATION AUDIT
Before testing:

1. Inspect the entire codebase.
2. Identify all available pages and routes.
3. Identify all application features.
4. Understand the database structure.
5. Understand authentication and user permissions.
6. Identify all API endpoints.
7. Identify existing automated tests.
8. Identify any unfinished or placeholder features.

Create a complete list of application functionality.
Determine which features are:

* Fully implemented
* Partially implemented
* Not implemented
* Broken
* Not connected to persistent data

Do not assume a button works simply because it exists.
2. TESTING ENVIRONMENT
Run the application locally or in a designated staging environment.
Do not perform destructive testing on production data.
Create dedicated test accounts and test data.
Use browser automation tools such as Playwright if available. Also use direct API/database inspection where appropriate to verify that actions actually persist.
Test the application at:

* Desktop
* Tablet
* Mobile

Use realistic test data.
Create at least two accounts:
USER A — Normal User

* Has an active workout program
* Has workout history
* Has exercise records
* Has bodyweight history
* Has nutrition entries

USER B — New User

* Has just registered
* Has no workout history
* Has not selected a program
* Has not completed onboarding

If an administrator account exists, test that separately.
3. SIMULATE A REAL USER'S DAILY ROUTINE
This is the most important part.
Simulate a user who trains consistently and uses the application every day.
Do not complete everything in one session. Simulate multiple days of usage and verify that information carries forward correctly.
DAY 1 — ACCOUNT SETUP
Act as a brand-new user.

1. Open the application.
2. Register an account.
3. Verify email if supported.
4. Log out.
5. Log back in.
6. Complete onboarding.
7. Select a fitness goal.
8. Select experience level.
9. Select available equipment.
10. Select training frequency.
11. Enter bodyweight and height.
12. Select preferred units.
13. Browse available programs.
14. Open a program.
15. Review its description and training schedule.
16. Enroll in the program.

Verify:

* Account is created correctly.
* Authentication works.
* Onboarding information saves.
* User preferences persist.
* Program enrollment works.
* Dashboard updates.
* The correct workout appears.
* Refreshing the page does not lose information.

DAY 2 — FIRST WORKOUT
Log in as User A.
Open the dashboard.
Verify that today's workout is correct.
Start the workout.
Test the following:

1. Open the first exercise.
2. View exercise instructions.
3. View exercise media if available.
4. Review previous performance if available.
5. Change the recommended weight.
6. Change the target reps.
7. Complete the first set.
8. Start the rest timer.
9. Pause the rest timer.
10. Add 30 seconds.
11. Skip the timer.
12. Complete another set.
13. Add an additional set.
14. Remove an unnecessary set.
15. Add exercise notes.
16. Navigate to another exercise.
17. Return to the previous exercise.
18. Verify the logged information remains intact.
19. Complete all exercises.
20. Finish the workout.

Verify:

* Every set saves.
* Weight and reps are correct.
* Set completion is accurate.
* Rest timer works.
* Workout duration is calculated correctly.
* Total volume is calculated correctly.
* Exercise history updates.
* Workout history updates.
* Dashboard statistics update.
* Program progression updates.
* Personal records are detected correctly.

DAY 3 — PROGRESSIVE OVERLOAD
Return to the application for the next scheduled workout.
Open an exercise performed previously.
Verify that previous performance is displayed.
Example:
Previous workout:

* 225 × 8
* 225 × 8
* 225 × 8
* 225 × 8

Current workout recommendation:

* 230 × 8

Test:

1. Accept the recommendation.
2. Change the recommended weight.
3. Complete fewer reps than prescribed.
4. Complete the remaining sets.
5. Finish the workout.
6. Reopen exercise history.

Verify that the system correctly stores the new performance.
Check that progression recommendations are based on actual completed sets and not simply the originally prescribed workout.
Do not automatically recommend increased weight when performance indicates that the user has not met the progression criteria.
DAY 4 — EXERCISE SUBSTITUTIONS
Start a workout.
Replace an exercise.
Example:
Barbell Bench Press → Dumbbell Bench Press.
Test:

* Exercise substitution.
* Set configuration.
* Weight entry.
* Rep entry.
* Exercise history.
* Workout completion.

Verify that:

* The original program is not permanently modified.
* The replacement is recorded in the workout.
* The correct exercise appears in workout history.
* The replacement does not corrupt the original program.
* Previous performance is associated with the correct exercise.

DAY 5 — WORKOUT INTERRUPTION
Start a workout.
Complete several sets.
Then simulate:

1. Browser refresh.
2. Closing the browser.
3. Reopening the application.
4. Logging out and back in, if appropriate.
5. Temporary network interruption.
6. Returning to the active workout.

Verify that:

* The active workout can be recovered.
* Completed sets remain completed.
* Weight and reps remain correct.
* Rest timer behavior is consistent.
* No duplicate sets are created.
* No completed data disappears.
* Unsynced changes are clearly identified.

This is a critical test.
A user should never lose an entire workout because they accidentally refresh their browser.
DAY 6 — PERSONAL RECORDS AND ANALYTICS
Complete a workout that produces a new personal record.
Verify:

* New PR detection.
* Heaviest weight.
* Highest reps.
* Estimated 1RM.
* Total volume.
* PR date.
* Exercise history.
* Progress charts.

Check estimated 1RM calculations against the configured formula.
For example:
Epley formula:
1RM = Weight × (1 + Reps / 30)
Verify that units are handled correctly.
Check that duplicate PR notifications are not generated when the same workout is processed more than once.
DAY 7 — REST DAY / GENERAL APP USAGE
Open the application on a scheduled rest day.
Verify:

* Rest day is displayed correctly.
* No incorrect workout is assigned.
* Weekly progress is accurate.
* Previous workouts remain accessible.
* Program progression is correct.
* Dashboard statistics are accurate.

Update bodyweight.
Open nutrition.
Log a meal.
Verify calories and macros.
Check that information remains saved after navigating away.
4. REPEAT THE WEEK
Simulate another week.
The purpose is to test whether the application continues to function after repeated use.
Look for:

* Incorrect workout scheduling.
* Program progression errors.
* Duplicate workout records.
* Incorrect weekly statistics.
* Incorrect workout streaks.
* Incorrect personal records.
* Data disappearing.
* Previous performance not carrying forward.
* Exercises appearing on the wrong days.
* Completed workouts being counted twice.

Test at least 14 days of simulated usage where possible.
Use controlled test dates rather than relying on the real system clock.
5. WORKOUT ENGINE TESTING
Thoroughly test the workout engine independently.
Set Logging

* Add a set.
* Remove a set.
* Edit weight.
* Edit reps.
* Edit RIR.
* Complete a set.
* Uncomplete a set if supported.
* Add notes.
* Enter decimal weights.
* Enter zero values where allowed.
* Test empty fields.
* Test unusually large values.
* Test invalid input.

Exercise Management

* Add exercise.
* Remove exercise.
* Replace exercise.
* Reorder exercises.
* Skip exercise.
* Add custom exercise.
* Open exercise details.
* View exercise history.

Rest Timer

* Start.
* Pause.
* Resume.
* Skip.
* Add time.
* Remove time.
* Navigate between exercises.
* Refresh browser.
* Background the browser.
* Return to the application.

Verify timer accuracy and behavior.
Workout Completion

* Complete all exercises.
* Finish with incomplete sets.
* Attempt to finish an empty workout.
* Cancel workout if supported.
* Resume an unfinished workout.
* Complete the same workout twice.

Verify that duplicate records cannot be accidentally created.
6. PROGRAM SYSTEM TESTING
Test the entire program structure.
Program → Weeks → Training Days → Exercises.
Verify:

* Program enrollment.
* Program switching.
* Program cancellation.
* Week progression.
* Day progression.
* Rest days.
* Missed workouts.
* Rescheduling.
* Repeating a workout.
* Completing a workout ahead of schedule.

Test what happens when:

* A user misses several days.
* A user completes workouts out of order.
* A user switches programs.
* A program is updated by an administrator.
* A user restarts a program.

Make sure the application handles these situations logically.
Do not silently delete user workout history when a program changes.
7. NUTRITION TESTING
Test:

* Adding meals.
* Editing meals.
* Deleting meals.
* Calories.
* Protein.
* Carbohydrates.
* Fat.
* Daily totals.
* Weekly totals.
* Nutrition goals.

Verify that totals are mathematically correct.
Check that nutrition data remains associated with the correct user and date.
8. BODYWEIGHT AND PROGRESS TESTING
Test:

* Adding bodyweight.
* Editing an entry.
* Removing an entry.
* Viewing historical measurements.
* Switching between time ranges.
* Viewing progress charts.
* Adding progress photos if supported.

Verify:

* Correct date handling.
* Correct unit conversions.
* Correct graph values.
* No duplicate entries.
* No missing historical data.

9. AUTHENTICATION AND SECURITY TESTING
Test:

* Registration.
* Login.
* Logout.
* Password reset.
* Invalid passwords.
* Expired sessions.
* Unauthorized routes.
* Admin routes.
* User permissions.

IMPORTANT:
Log in as User A.
Attempt to access User B's workout records by changing IDs in URLs or API requests.
Verify that access is denied.
Test whether users can:

* Read another user's workout history.
* Modify another user's bodyweight.
* Delete another user's records.
* Access administrative functions.
* Modify program content without permission.

All access restrictions must be enforced server-side.
Do not expose sensitive user information.
10. MOBILE TESTING
Test the application at:

* 375px
* 390px
* 430px

Specifically test the workout experience.
Verify:

* Buttons are easy to tap.
* Weight entry works.
* Rep entry works.
* Keyboard does not hide important controls.
* Bottom navigation works.
* Modals fit the screen.
* Exercise cards do not overflow.
* Tables remain usable.
* Rest timer remains visible.
* Workout controls are accessible with one hand.

Also test landscape orientation.
11. DESKTOP TESTING
Test at:

* 1024px
* 1280px
* 1440px
* 1920px

Verify:

* Sidebar navigation.
* Dashboard layout.
* Charts.
* Program pages.
* Workout interface.
* Exercise library.
* Modals.
* Forms.
* Responsive behavior.

Make sure desktop does not simply stretch the mobile interface.
12. VISUAL / UI BUG TESTING
Inspect every page.
Look for:

* Misaligned elements.
* Inconsistent spacing.
* Incorrect typography.
* Overflowing text.
* Broken images.
* Missing icons.
* Inconsistent colors.
* Incorrect borders.
* Inconsistent card styles.
* Broken hover states.
* Missing focus states.
* Poor loading states.
* Blank pages.
* Inconsistent mobile layouts.

Maintain the established gritty, dark, industrial visual identity.
Do not redesign the application during QA unless a specific usability issue requires a correction.
13. DATABASE AND DATA INTEGRITY
Verify that the database accurately reflects user actions.
Check:

* No duplicate workout records.
* No orphaned exercise records.
* No duplicate sets.
* Correct user ownership.
* Correct timestamps.
* Correct relationships.
* Correct workout totals.
* Correct program enrollment.
* Correct historical data.

Verify that editing or deleting one record does not accidentally affect unrelated records.
Check database behavior during interrupted requests.
14. PERFORMANCE TESTING
Test:

* Initial page load.
* Dashboard load.
* Workout startup.
* Exercise navigation.
* Set completion.
* Rest timer.
* Workout completion.
* History loading.
* Analytics loading.

Look for:

* Slow API requests.
* Excessive database queries.
* Unnecessary re-renders.
* Memory leaks.
* Repeated requests.
* Large media files.
* Browser console errors.

The workout experience should feel immediate.
15. AUTOMATED REGRESSION TESTING
Where possible, turn the workflows above into reusable automated tests.
Use the existing testing framework if one exists.
Prioritize tests for:

1. Account creation.
2. Authentication.
3. Program enrollment.
4. Workout startup.
5. Set logging.
6. Autosave.
7. Workout recovery.
8. Workout completion.
9. PR detection.
10. Progressive overload.
11. Workout history.
12. Data ownership.
13. Nutrition calculations.
14. Bodyweight tracking.

Tests must use isolated test accounts and repeatable test data.
Do not rely exclusively on screenshots or visual assertions.
Verify actual database and API results.
16. BUG REPORTING
Every discovered issue must be documented.
Use this format:
BUG #[NUMBER]
Title: Short description.
Severity:

* Critical
* High
* Medium
* Low
* Cosmetic

Location: Page / Feature.
Steps to Reproduce:
1.
2.
3.
Expected Result:
What should happen?
Actual Result:
What actually happened?
Evidence:

* Screenshot
* Console error
* API response
* Database record
* Relevant logs

Root Cause:
Identify the underlying issue where possible.
Recommended Fix:
Explain the correction.
Status:

* Open
* In Progress
* Fixed
* Retested
* Closed

Maintain a central QA report in the repository.
Suggested filename:
`QA_TEST_REPORT.md`
Also create:
`BUG_TRACKER.md`
17. FIXING BUGS
Do not simply report issues and stop.
For each issue:

1. Reproduce it.
2. Identify the root cause.
3. Determine whether it is frontend, backend, database, or integration-related.
4. Fix the underlying issue.
5. Run the affected test again.
6. Run related regression tests.
7. Document the result.

Do not make temporary UI workarounds that hide underlying backend problems.
Do not claim an issue is fixed until it has been retested successfully.
Do not modify unrelated functionality unnecessarily.
18. FINAL ACCEPTANCE TEST
Before declaring the application ready, successfully complete this entire workflow:

```
REGISTER ACCOUNT
       ↓
COMPLETE ONBOARDING
       ↓
SELECT PROGRAM
       ↓
VIEW TODAY'S WORKOUT
       ↓
START WORKOUT
       ↓
LOG WEIGHT AND REPS
       ↓
COMPLETE SETS
       ↓
USE REST TIMER
       ↓
NAVIGATE BETWEEN EXERCISES
       ↓
INTERRUPT AND RECOVER WORKOUT
       ↓
FINISH WORKOUT
       ↓
VIEW WORKOUT SUMMARY
       ↓
CHECK PERSONAL RECORDS
       ↓
VIEW EXERCISE HISTORY
       ↓
CHECK PROGRESS CHARTS
       ↓
UPDATE BODYWEIGHT
       ↓
LOG NUTRITION
       ↓
RETURN THE FOLLOWING DAY
       ↓
VERIFY NEXT WORKOUT
```

Every step must work with actual persistent data.
19. FINAL QA REPORT
When testing is complete, provide:

1. Total features tested.
2. Total test cases executed.
3. Tests passed.
4. Tests failed.
5. Bugs discovered.
6. Bugs fixed.
7. Bugs remaining.
8. Security issues.
9. Mobile issues.
10. Desktop issues.
11. Performance issues.
12. Database issues.
13. Features that could not be tested.
14. Overall application readiness.

Give the application a readiness assessment:

* Not Ready
* Major Issues Remaining
* Functional but Needs Polish
* Ready for Beta Testing
* Production Candidate

Do not mark the application production-ready just because the main workflow works.
FINAL INSTRUCTION
I want you to approach this as someone who is going to use this application every single day for months.
Think about the small frustrations that would eventually make someone stop using it.
Examples:

* Having to re-enter weights every workout.
* Losing a workout after refreshing.
* Incorrectly displaying previous performance.
* A rest timer that stops working.
* Incorrect program scheduling.
* Progress charts that don't match actual workouts.
* Having to navigate through too many screens to log a set.
* Information that saves on one page but disappears on another.

Find these problems.
Fix them.
Retest them.
The goal is not just to make an application that works once. The goal is to build an application that works reliably every day.
