# Security findings — authentication, authorisation, input handling

Scope: DATUM (Next.js 16) against the running dev server on http://localhost:3000, tested with Playwright API
requests and browser sessions. Specs: `tests/e2e/api-ownership.spec.ts`, `tests/e2e/api-input.spec.ts`,
`tests/e2e/security-auth.spec.ts`, `tests/e2e/security-admin.spec.ts` (shared helpers in
`tests/e2e/security-support.ts`). Run with
`npx playwright test tests/e2e/security-auth.spec.ts tests/e2e/security-admin.spec.ts tests/e2e/api-ownership.spec.ts tests/e2e/api-input.spec.ts --project=desktop`.

Method notes
- Two fresh accounts per scenario: USER A (victim, seeded through the app's own API/actions/forms with two
  completed workouts, a live workout, a body entry, a nutrition entry, a custom exercise, a private upload, a
  program enrollment and a PR notification) and USER B (empty). Every attack asserts the HTTP result **and** a
  before/after fingerprint of all of A's rows (`snapshot()` in security-support.ts).
- Server Actions are replayed raw (POST with `Next-Action` header, JSON argument array) exactly as an attacker
  would, with the action ID read from the dev server's `server-reference-manifest.json`. Each negative is
  paired with a positive control (the owner / the admin succeeds with the same request shape).
- Every browser context carries a unique `X-Forwarded-For`, which the app honours for rate-limit keys (X-2).
  That keeps the suite from colliding with other suites' auth buckets on the shared dev server.
- Database access is read-only, with one exception required by the brief: `security-auth.spec.ts` sets
  `expires_at` in the past on the test user's *own* session row to prove expiry handling.
- Seeded demo/admin data was never modified; the admin account was only used to compile the admin pages,
  for read-only positive controls and to create + soft-delete one draft program named `QA sec draft …`.

---

## X-1 Open redirect after login via `?next=` with a tab/newline character

- **Severity:** Medium (phishing: a login link on the real domain lands on an attacker site after a successful sign-in)
- **Location:** `src/app/(auth)/actions.ts` → `safeNext()`
- **Steps:** Open `/login?next=%2F%09%2Fevil.example` (i.e. `next="/\t/evil.example"`), sign in with valid credentials.
- **Expected:** Stay on the app origin (fall back to `/`).
- **Actual:** The browser navigated to `http://evil.example/` (Playwright: `page.waitForURL: net::ERR_NAME_NOT_RESOLVED` for `evil.example`).
- **Evidence:** `security-auth.spec.ts › csrf › login ?next= never redirects off-site` failed with
  `next="/\t/evil.example" left the origin: net::ERR_NAME_NOT_RESOLVED` before the fix; `//evil.example`,
  `/\evil.example`, `https://…`, `javascript:` were already blocked.
- **Root cause:** `safeNext` only checked `startsWith("/") && !startsWith("//") && !startsWith("/\\")`.
  Browsers strip ASCII tab/newline while parsing URLs, so `/\t/evil.example` becomes the protocol-relative
  `//evil.example`.
- **Fix:** Reject any control character (`\u0000-\u001f\u007f`) or backslash, re-parse the value against a dummy
  origin and only accept it when the origin is unchanged; return `pathname+search+hash`.
  Review of that fix found a second hole: dot-segment normalisation turns `/.//evil.example`,
  `/..//evil.example`, `/%2e//evil.example` and `/a/..//evil.example` into pathname `//evil.example` while the
  origin stays unchanged (`new URL(...)` verified), so the rebuilt value is additionally refused when it starts
  with `//` or `/\`.
- **Status:** Fixed + retested (13 vectors blocked, `/history` still works).

## X-2 Rate limiting keyed on the client-controlled `X-Forwarded-For`; no per-account login throttle

- **Severity:** Medium (login brute force and signup/reset abuse bypass by header rotation)
- **Location:** `src/app/(auth)/actions.ts` → `clientKey()`, `loginAction`, `signupAction`, `forgotPasswordAction`
- **Steps:** Send a failed login with header `X-Forwarded-For: 203.0.113.77`; then repeat failed logins for one
  account while rotating the header (`198.51.100.100…124`).
- **Expected:** The key comes from a trusted hop; an account is throttled no matter how many "clients" attack it.
- **Actual:** `rate_limits` contained `login:203.0.113.77:<email>` (the spoofed value became the key); 25 failed
  logins with rotating headers were never blocked (`security-auth.spec.ts › login is also throttled per account…`
  failed before the fix). `clientKey()` took the **leftmost** XFF entry, which is the one a client supplies even
  behind an appending reverse proxy.
- **Evidence:** DB rows `login:203.0.113.77:nobody-probe@datum.test count=2`, `signup:203.0.113.77 count=2`;
  before the fix 25 rotating attempts all answered "Email or password is incorrect.".
- **Root cause:** Trusting the first XFF hop; buckets only ever keyed by client address.
- **Fix:** `clientKey()` now uses the **rightmost** XFF hop (the one appended by our proxy; single-value headers
  such as Vercel's keep working). Login additionally has a per-account bucket (`login-account:<email>`, 20
  **failed** attempts / 15 min, checked with the new `rateLimitPeek()` so successful multi-device sign-ins never
  lock a user out). Password reset requests also get a silent per-email bucket (`reset-email:`, 3 / h) so a
  mailbox cannot be flooded from rotating clients; `resetPasswordAction` (token submission) got a bucket
  (`reset-token:<ip>`, 10 / 15 min). Trade-off: an attacker can lock a known account out of password login for
  15 min (20 wrong passwords); sessions already signed in are unaffected.
- **Status:** Fixed + retested for the live deployment (Fly appends the client address; see the deployment check below). Before that: login is closed by the per-account bucket (`login is also throttled per
  account…` blocks on the 21st failure regardless of header). The per-client buckets for signup and reset requests
  (`signup:`, `reset:`) are only as good as the address: behind an appending or overwriting reverse proxy the
  rightmost hop is now the real client (`rate-limit buckets follow the X-Forwarded-For header` proves it), but in a
  deployment with **no** proxy a client can still mint a fresh `signup:` bucket per request — this very suite does so.
  New assumption: exactly one trusted proxy appends to XFF; set `TRUSTED_PROXY_HOPS=2` behind CDN + load balancer,
  otherwise everyone would share the balancer's address and signup would throttle at 5/hour globally. Closing the
  no-proxy case needs the socket address, which Next does not expose to Server Actions; a global per-email cap on
  signups or a CAPTCHA would be the next step.
- **Round 2 (2026-12-02) re-triage:** unchanged in substance, still **Partially fixed**. Fresh evidence on the
  isolated :3002 server: `rate-limit buckets follow the X-Forwarded-For header` and `login is also throttled per
  account regardless of the client address` both pass (per-account wall after 20 failures with rotating headers);
  the per-client `signup:` bucket is still minted per header value when no proxy overwrites it (this suite does
  so by design). New per-address caps added this round close the mail-flooding angle of the no-proxy case for
  signup too (`signup-existing:<email>` 3/h, see X-8), and `verify-token:<client>` 20/15 min guards the new
  verification POST (X-11). `TRUSTED_PROXY_HOPS` is now documented in `README.md` (Environment variables and the
  new "Security notes for operators" under Deploy) together with the no-proxy caveat.
- **Deployment check (2026-12-03): Fixed for the live deployment.** The app runs on Fly.io (`datum-dev`), whose
  proxy appends the client's address to `X-Forwarded-For` on every request, so the default `TRUSTED_PROXY_HOPS=1`
  reads the real client and a header sent by the client cannot mint a new bucket there. The no-proxy caveat above
  only applies to a self-hosted deployment without a proxy (documented in `README.md`).

## X-3 Changing the password did not sign out other devices

- **Severity:** Medium (a stolen session survives the victim's password change)
- **Location:** `src/app/(app)/settings/actions.ts` → `changePasswordAction`; `src/server/auth/session.ts`
- **Steps:** Sign in on two contexts; change the password in one.
- **Expected:** Other sessions are revoked (the reset flow already does this).
- **Actual:** `select count(*) from sessions where user_id=?` stayed 2 and the second context still got
  `200` from `/api/export`.
- **Evidence:** `security-auth.spec.ts › tokens › changing the password…` failed with `sessions left after
  password change: expected 1, received 2`.
- **Root cause:** `changePassword()` only updates the hash.
- **Fix:** New `destroyOtherSessions(userId)` (keeps the current cookie's session, deletes the rest) called
  after a successful change; success message now says other devices were signed out.
- **Status:** Fixed + retested.

## X-4 `/api/sync` returned 500 for out-of-range timestamps

- **Severity:** Medium-Low (authenticated users only, but a crash path: noisy logs and the autosave client
  would retry the op forever)
- **Location:** `src/app/api/sync/route.ts` (zod schema), `src/server/services/workouts.ts` `applyOps`
- **Steps:** `POST /api/sync` with `ts: 1e300` (or `completedAt` / `clientUpdatedAt` = ±1e300).
- **Expected:** 422.
- **Actual:** 500 `{"error":"Something went wrong on our side. Try again.","code":"server_error"}`
  (an Invalid Date reached the insert).
- **Evidence:** `api-input.spec.ts › numeric extremes…` failed with `ts=1e+300 Expected: < 500 Received: 500`.
- **Root cause:** `ts`, `completedAt`, `clientUpdatedAt` were unbounded `z.number()`; `new Date(1e300)` is invalid.
- **Fix:** `epochMs = z.number().min(0).max(8.64e15)` for all three (the range a JS Date can represent).
- **Status:** Fixed + retested (ts 0 / 1e300 / -1e300 → 200-with-clamp or 422, stored values finite).

## X-5 Password-reset token submission had no rate limit

- **Severity:** Low (tokens are 256-bit random and single-use, so guessing is infeasible; defense in depth)
- **Location:** `src/app/(auth)/actions.ts` → `resetPasswordAction`
- **Steps:** POST the reset form repeatedly with random tokens.
- **Expected / Actual:** Each attempt costs a DB lookup, no throttle.
- **Fix:** `reset-token:<client>` bucket, 20 / 15 min (see X-2); `reset-email:<email>` bucket 3 / h for requests.
- **Status:** Fixed + retested (`security-auth.spec.ts › reset buckets`: the 21st bad token from one client gets
  "Too many attempts", `rate_limits.count = 20`; the 4th reset request for one address shows the identical
  message and `mail_outbox` stays at 3 mails).

## X-6 `startWorkout` leaks whether a workout UUID exists (409 vs 404)

- **Severity:** Low (UUID v4 oracle; no data access)
- **Location:** `src/server/services/workouts.ts:118-124` (`WorkoutError("conflict", "Workout ID already in use.")`)
- **Steps:** As USER B, `POST /api/workouts {kind:"empty", workoutId:<A's id>}`.
- **Expected:** 404 `not_found` like every other foreign id.
- **Actual:** 409 `{"error":"Workout ID already in use.","code":"conflict"}`; ownership is not changed.
- **Evidence:** `api-ownership.spec.ts › starting a workout with A's workout id…` (accepts 404 or 409 and asserts
  the owner is unchanged).
- **Fix (services, other owner):** throw `not_found` when `existing.userId !== userId`.
- **Status:** Fixed + retested — `startWorkout` now answers `not_found` (404) for another user\'s workout id; `api-ownership.spec.ts` asserts 404 and `qa-records.test.ts` the service code.

## X-7 Misleading "success" for no-op writes on foreign ids

- **Severity:** Low (no data change; response is inaccurate)
- **Location:** `src/server/services/programs.ts` `leaveProgram` (`{ok:true}` for any enrollment id);
  `src/server/services/workouts.ts` `applyOps` (`set.delete`, `exercise.update`, `exercise.delete` push the op into
  `applied` even when the scoped `UPDATE … WHERE user_id=?` matched 0 rows).
- **Steps:** USER B calls `leaveProgramAction(A.enrollmentId)`; USER B syncs `set.delete {setId: A's set}` inside
  B's own workout.
- **Expected:** error / `rejected`.
- **Actual:** `{ok:true}` and `applied: [opId]`; A's rows untouched (asserted).
- **Evidence:** `api-ownership.spec.ts › server actions: leaving A's program enrollment…` and
  `/api/sync: A's ids used inside B's own workout…`.
- **Fix (services):** check `rowsAffected` and report `not_found`.
- **Status:** Fixed + retested — `applyOps` rejects `set.delete` / `exercise.update` / `exercise.delete` that match no row of the caller\'s (`not_found` / `exercise_not_found`); `leaveProgram` returns whether it abandoned anything and the action reports "could not be found". Asserted in `api-ownership.spec.ts`.

## X-8 Signup reveals whether an email is registered

- **Severity:** Low (user enumeration; the reset flow is correctly silent and rate limited)
- **Location:** `src/server/services/auth-service.ts` `registerUser` → "An account with this email already exists."
- **Steps:** Sign up twice with the same address.
- **Evidence:** `security-auth.spec.ts › user enumeration…` (reset messages identical for known/unknown; signup differs).
- **Fix (round 2, `src/app/(auth)/actions.ts` `signupAction`):** the `email_taken` branch no longer returns a
  field error. It hashes the submitted password anyway (so both branches cost the same scrypt), sends the address
  a "You already have a DATUM account" mail with the sign-in and reset links (capped `signup-existing:<email>`
  3 / h, silent like `reset-email:`), and answers `{ ok: true, message: "Check your inbox: we sent <email> a
  message with your next step." }`; `SignupForm` renders that as the same status box the reset flow uses, with a
  "Go to sign in" button. The `auth-service.ts` message is untouched (file out of scope); the action owns the
  response.
- **Evidence (retest):** `security-auth.spec.ts › user enumeration: reset is silent and signup no longer says an
  account exists (X-8)`: the taken address (submitted in upper case) gets the status box, the page contains no
  "already exists", the URL stays on `/signup`, no `datum_session` cookie is set, `users` still has one row for
  the address, the mail arrives once with `/login` and `/forgot-password` and no `token=`, and the 2nd–4th
  attempts produce no further mail beyond the 3/h cap.
- **Fix (round 3, owner decision: privacy):** confirm-first sign-up. When mail is really delivered (`MAIL_TRANSPORT=resend` with `RESEND_API_KEY`, or `SIGNUP_VERIFY_FIRST=1` for testing), `signupAction` answers a new address exactly like a taken one ("Check your inbox…") and creates no session; `verifyEmailAction` signs the account in when the link is confirmed. Without real mail the old flow stays (sign-up signs in at once), because a confirmation mail could never arrive. The live app has no `RESEND_API_KEY` yet, so it still uses the old flow there.
- **Status:** Fixed in code (round 3); active once real email delivery is configured on the server. Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): new `tests/e2e/signup-verify-first.spec.ts` (skips unless `SIGNUP_VERIFY_FIRST=1`), run against the server restarted with `SIGNUP_VERIFY_FIRST=1`: passes on mobile and desktop. A new and the same (now taken) address both get exactly "Check your inbox: we sent <email> a message with your next step.", the URL stays on /signup, no `datum_session` cookie either time, one `users` row, unconfirmed; the outbox holds the confirmation mail then the "You already have a DATUM account" mail; the link from the first shows "Confirm email" without consuming anything or signing in; confirming says "Your email is confirmed.", sets `datum_session`, marks the email confirmed, and "Continue to DATUM" lands on /onboarding. Without the flag the spec skips and the journeys (sign-up signs in at once) pass. Note: with confirm-first on, `helpers.ts signUp()` (which waits to leave /signup) cannot be used, so the journey suite must run against a server without the flag.

## X-9 Missing Content-Security-Policy / HSTS

- **Severity:** Low (defense in depth; `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` are already set in `next.config.ts`)
- **Evidence:** `api-input.spec.ts › security headers…` records `content-security-policy: (absent)`,
  `strict-transport-security: (absent)` as test annotations.
- **Recommended change (`next.config.ts`, `securityHeaders`)** — conservative, no script/style restrictions so
  nothing in dev/HMR or inline styles breaks:
  ```ts
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  // production only, ideally on the TLS terminator:
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  ```
  A full `script-src` policy needs nonces (`next/headers` + `proxy.ts`) and is a separate change.
- **Status:** Fixed, retested — `next.config.ts` sends `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` everywhere and HSTS in production; `tests/e2e/sw.spec.ts` asserts both on a production build.
- **Round 2 (2026-12-02) re-triage:** verified on a real production build this time (`npm run build && next start
  -p 3012` in the worktree): `/login` answers `Strict-Transport-Security: max-age=63072000; includeSubDomains`,
  the CSP above, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `/sw.js` carries
  `Cache-Control: no-cache, no-store, must-revalidate` + `Service-Worker-Allowed: /`; the wasm under `/vendor/` is
  `application/wasm` + `nosniff`. Asserted by the new `tests/e2e/security-prod.spec.ts` (PROD_CHECK=1) and
  `sw.spec.ts`, both green. Still open by design: no `script-src` (needs nonces). Status stays **Fixed, retested**.

## X-10 Development mailbox `/dev/mail` is unauthenticated

- **Related:** the QA clock override (`datum_test_now` cookie, `src/server/clock.ts`) is likewise ignored only when `NODE_ENV=production`; any non-production deployment lets a signed-in user time-travel their own account. Same gate, same recommendation: make the switch explicit (an allow-list env var) rather than implicit.

- **Severity:** Low (dev only; 404 in production)
- **Location:** `src/app/dev/mail/page.tsx:11` (`if (process.env.NODE_ENV === "production") notFound()`),
  `src/proxy.ts` (`/dev/mail` is a public prefix)
- **Evidence:** anonymous `GET /dev/mail` → 200 in this environment, listing every verification and reset link.
- **Risk:** any staging/preview deployment that is not built with `NODE_ENV=production` exposes account takeover
  links; the gate is implicit.
- **Fix:** require `requireAdmin()` or an explicit `DEV_MAILBOX=1` flag in addition to `NODE_ENV`.
- **Fix applied (b57e4ea, other owner):** `src/proxy.ts` dropped `/dev/mail` from the public prefixes (anonymous →
  `/login`), `src/app/dev/mail/page.tsx` calls `requireAdmin()` before reading the outbox.
- **Round 2 retest (2026-12-02):** `security-round2.spec.ts › dev mailbox`: anonymous `GET /dev/mail` → **307**
  `Location: /login?next=%2Fdev%2Fmail`; a signed-in plain user gets the not-found UI with no `token=`, no mail
  subject and no `To <address>` in either the HTML or the `RSC: 1` fetch; the admin sees the mailbox with the
  verification mails. `api-input.spec.ts › security headers…` asserts the first two as well. The clock override
  (`datum_test_now`) is confirmed ignored on the production build (`security-prod.spec.ts`). The production status
  code was not the promised 404 — see **X-16**, fixed in `src/proxy.ts` this round.
- **Status:** Fixed, retested.

## X-11 Email-verification token is consumed by a GET

- **Severity:** Low
- **Location:** `src/app/(auth)/verify-email/page.tsx` (`verifyEmail(token)` during render)
- **Evidence:** `security-auth.spec.ts › email verification link is single-use` (first open confirms, second says
  invalid). Link scanners / mail-client prefetch can burn the single-use token before the user clicks.
- **Fix:** render a "Confirm" button that POSTs (server action) instead of consuming on render.
- **Fix applied (round 2, `src/app/(auth)/verify-email/page.tsx`, `forms.tsx`, `actions.ts`):** the page no
  longer calls any service while rendering; with a token it renders `VerifyEmailForm` (hidden token + "Confirm
  email"), without one it says the link is incomplete. New `verifyEmailAction(prev, FormData)` validates the
  token shape, rate-limits `verify-token:<client>` (20 / 15 min) and calls `verifyEmail()`; the result keeps the
  original `role="status"` texts ("Your email is confirmed." / "This link is invalid or has expired."). Works
  without JavaScript (progressive form post). `day1-new-user.spec.ts` presses the button and additionally
  asserts that opening the link alone leaves `email_verified_at` null.
- **Evidence (retest):** `security-auth.spec.ts › email verification link is single-use and only a POST consumes
  it (X-11)`: two GETs of the link (page + raw request from a second context, i.e. a link scanner) leave
  `users.email_verified_at` null and `auth_tokens.used_at` null; the POST confirms; a second POST with the same
  link and a garbage token both answer "invalid or has expired"; `/verify-email` without a token says
  "incomplete".
- **Status:** Fixed, retested.

## X-12 Informational code-read results (no action needed)

- Session cookie: `httpOnly`, `SameSite=Lax`, `path=/`, 30-day expiry, `secure` only when
  `NODE_ENV === "production"` (`src/server/auth/session.ts:38`); only the SHA-256 of the token is stored (verified
  in DB). Expired rows are rejected even with the cookie present; logout and "sign out everywhere" delete rows
  server-side (verified).
- CSRF: `assertSameOrigin()` runs before auth; `Origin` missing / foreign / `null` / wrong port / look-alike host
  → 403 `csrf`; GET exempt. It trusts `x-forwarded-host` over `host` like Next's own Server Action check — not
  exploitable from a browser (custom headers trigger CORS preflight). Server Actions from a foreign Origin are
  refused by Next (status ≥ 400) and change nothing (verified).
- Cron: `/api/cron/reminders` is 404 without `CRON_SECRET`, 401 on a wrong bearer, timing-safe compare
  (`src/app/api/cron/reminders/route.ts`).
- Test clock override `datum_test_now` is ignored in production (`src/server/clock.ts:20`).
- Admin role is read from `users.role` through the session join on every request (`src/server/auth/session.ts`,
  `requireAdmin()` → 404); client hints (`x-role` etc.) have no effect (verified). The only thing that survives
  a 404 on `/admin/programs/new` is the static `<title>` metadata — harmless.
- Uploads: type by magic bytes (SVG/HTML/text refused with 422), 8 MB image / 40 MB video limit (413), random
  storage key regardless of file name, served with `nosniff` + `CSP: default-src 'none'; sandbox`, private files
  404 for other users (verified). Admin-only purposes 404 for users.
- `/api/sync`: `parentSetId` is stored verbatim without an ownership check (only a dangling reference, nothing
  readable through it) — could validate it against the same workout (services).
- Dev-only observation: after a failed login the Next dev overlay sometimes shows
  `Invariant: Received an underlying cookies object that does not match either cookies or mutableCookies` from
  `RedirectIfSignedIn` → `cookies()`. The action itself still completes; framework/dev issue, not security.
- Unrelated to this task: `tests/integration/qa-nutrition-body.test.ts:194` currently fails `tsc --noEmit`, and
  `npx vitest run` shows flaky failures in `tests/integration/qa-sync.test.ts` (service-level tests on the shared
  DB; counts differ between runs; `tests/integration/auth.test.ts`, which imports the modules changed here, passes).
- **Round 2 (2026-12-02):** the production-only items above that were "code-read only" are now verified on a
  production build (`security-prod.spec.ts`): the session cookie is `Secure` + `HttpOnly` + `SameSite=Lax`;
  `datum_test_now` is ignored; `/dev/*` is 404; HSTS present; the login page's development hint (where the demo
  credentials live) is not rendered. `tsc --noEmit` and `npx vitest run` (28 files / 231 tests) were green
  before and after this round's changes. Further informational results of round 2 are in **X-17**.
- **Status:** Open (informational only, no action needed).

---

## Summary

- **Cases run:** 56 Playwright tests (api-ownership 19, api-input 10, security-admin 6, security-auth 21),
  roughly 200 individual requests/assertions; all pass after the fixes (two consecutive desktop runs plus one
  `--project=mobile` run).
- **Failed before fixes:** 5 tests (X-1, X-2 ×2, X-3, X-4) — all green now. 0 skipped (the notification case
  skips itself only if no PR notification exists; the seed guarantees one; the admin cases skip only without
  `ADMIN_EMAIL`/`ADMIN_PASSWORD`).
- **Issues by severity:** Medium 3 (X-1 open redirect — fixed; X-2 spoofable rate-limit key / no per-account
  throttle — login fixed, signup/reset per-client buckets partially; X-3 password change keeps sessions — fixed);
  Medium-Low 1 (X-4 sync 500) — fixed; Low 7 (X-5 fixed; X-6, X-7, X-8, X-9, X-10, X-11 open with recommended
  fixes, five of them (X-6, X-7, X-8, X-10, X-11) in files outside this task's scope).
- **No ownership (IDOR) hole found:** every API route, page and Server Action tested with another user's IDs
  returned 404/403/error and left the victim's rows byte-for-byte unchanged; `/api/export` contains only the
  caller's data; API responses carry no foreign user ids, emails or hashes; error bodies contain no stack traces.
- **Could not be tested:** reset-token expiry after 1 h and the 30-day session TTL (real clock; verified via
  stored `expires_at` deltas), the upload rate limit (30/h, would consume the quota), `Secure` cookie / `/dev/mail`
  / cron behaviour under `NODE_ENV=production` (code-read only, `next build` not allowed), CSP recommendation not
  applied (shared dev server).
- **Files changed:** `src/app/(auth)/actions.ts`, `src/app/(app)/settings/actions.ts`, `src/app/api/sync/route.ts`,
  `src/server/auth/session.ts`, `src/server/rate-limit.ts`; new `tests/e2e/security-support.ts`,
  `tests/e2e/security-auth.spec.ts`, `tests/e2e/security-admin.spec.ts`, `tests/e2e/api-ownership.spec.ts`,
  `tests/e2e/api-input.spec.ts`, this file.

---

## Round 2 (2026-12-02)

Method notes
- Own worktree on branch `qa/round-2` (base b57e4ea), own SQLite file, own dev server on **:3002**
  (`FOOD_LOOKUP_BASE_URL=http://127.0.0.1:3102` so barcode lookups hit a stub the spec runs itself, never Open
  Food Facts) and a production build on **:3012** for the `NODE_ENV=production` gates. The owner's :3000 server
  and `C:\dev\STRNG\data` were not touched.
- Same oracle as round 1: raw Server Action replay with the action id from
  `.next/dev/server/server-reference-manifest.json`, before/after `snapshot()` of the victim's rows, one
  `X-Forwarded-For` per context. New: a stub product database (`Stub` in `security-round2.spec.ts`) that records
  every upstream request path and user agent, so "never fetched" and "fetched once" are asserted, not assumed.
- New specs: `tests/e2e/security-round2.spec.ts` (13 cases, ~190 attack requests: barcode lookup / cache /
  entry, scan page, static-file exclusions, service worker, dev mailbox, onboarding + program + body actions,
  export isolation, lookup limits) and `tests/e2e/security-prod.spec.ts` (2 cases, `PROD_CHECK=1`). Modified:
  `security-auth.spec.ts` (X-8, X-11 cases), `day1-new-user.spec.ts` (verification step presses Confirm).
- Round-1 specs re-run first, unchanged, on the fresh server: 56 / 56 green (baseline), so everything below is
  new behaviour or new coverage.

### X-13 — Barcode lookup stored the upstream record's `code` verbatim as `external_ref`

- **Severity:** Low (third-party data written unclamped into a column of ours; no rendering of that column
  exists today, so no XSS; a 5 KB string per scanned product is the practical effect)
- **Location:** `src/server/services/food-sources.ts` `BarcodeSource.lookupBarcode` (`externalRef: product.code
  || key`), `src/domain/barcode.ts` `parseOffProduct` (`code` passed through untrimmed)
- **Steps:** Point `FOOD_LOOKUP_BASE_URL` at a server that answers a valid code with `product.code =
  "<script>alert(1)</script>" + 5000 × "Z"` (the stub's `HOSTILE` record); call `lookupBarcodeAction(code)`.
- **Expected:** `external_ref` is the GS1 code (digits), like every other column that comes from the record is
  clamped (name 120, brand 80, kcal ≤ 10 000, macros ≤ 1 000, serving ≤ 5 000 g).
- **Actual:** `select length(external_ref), substr(external_ref,1,40) from foods where barcode='3000000000021'` →
  `5025, "<script>alert(1)</script>ZZZZZZZZZZZZZZZ"`; name, brand and macros were clamped correctly.
- **Evidence:** `security-round2.spec.ts › lookup: a hostile upstream record is clamped…` failed before the fix
  with `Expected: "3000000000021" Received: "<script>alert(1)</script>ZZZ…"`; passes after.
- **Root cause:** only the nutrition values and names were treated as untrusted; the identifier was copied.
- **Fix:** `externalRef: /^\d{8,14}$/.test(product.code) ? product.code : key` — the upstream code is kept only
  when it looks like one, otherwise the normalised key we asked for.
- **Status:** Fixed, retested (the same case also proves the product name renders as text on
  `/nutrition/scan?code=…`: no `img[src=x]` element, no dialog).

### X-14 — One account can spend the shared barcode-lookup minute for everyone

- **Severity:** Low (availability of one feature for other signed-in users; by design to stay under Open Food
  Facts' ceiling)
- **Location:** `src/app/(app)/nutrition/actions.ts` `lookupBarcodeAction` (`barcode:${userId}` 30 / min, then
  `barcode:all` 12 / min, both only on cache misses)
- **Steps:** From one account fire 20 cache-miss lookups at once (distinct valid codes); then look up a new code
  from another account within the same minute.
- **Expected / Actual:** 12 served, 8 refused with `reason: "rate_limited"` and "Try again in N seconds"; the other
  account's miss is refused too for the rest of the minute; cache hits and invalid codes stay free (asserted).
  The 20-way burst from a fresh window produced **exactly 12** upstream fetches, so the read-then-write limiter
  did not overshoot on this single-process SQLite setup (`[security-round2] 20 concurrent misses: 12 served, 8
  rate-limited, 12 upstream fetches`).
- **Evidence:** `security-round2.spec.ts › lookup limits…`; `rate_limits` row `barcode:all count=12`.
- **Root cause:** a global bucket is the right tool against the upstream's limit, but there is no per-user share
  of it, so the per-user 30 / min is never the binding constraint.
- **Fix (recommendation, not applied):** give each user at most a share of the global bucket per window (e.g.
  per-user 6 / min while `barcode:all` is above half), or raise the global bucket when a product mirror is
  self-hosted. Documented in README "Security notes for operators". For multi-instance deployments,
  `rateLimit()` should become an atomic upsert (`src/server/rate-limit.ts`, other owner).
- **Fix (round 3):** each person gets at most half of the shared minute (`BARCODE_PER_PERSON = 6` of `BARCODE_SHARED = 12`), so the other half always stays free for everyone else; cache hits and invalid codes stay free. `security-round2.spec.ts` now asserts B is capped at 6 and A is still served.
- **Status:** Fixed (round 3). Browser retest 2026-12-03 (own dev server on :3100, own database, Playwright mobile = iPhone 13 Chromium, desktop = 1440 Chromium): `security-round2.spec.ts` 13/13 on mobile and desktop: 20 concurrent misses from B give exactly 6 served and 14 refused (6 upstream fetches), B's next miss is refused with "Try again in N seconds", A is still served, hits and invalid codes stay free, `barcode:all` = 7. The first run failed one case: with 6 a person, B's seventh miss of the minute (the "no serving" product in the add-entry case) was refused; the spec now waits out B's minute there and before the burst (`waitForLookupWindow`). The doc comment on `lookupBarcodeAction` still said "30 a minute per person"; corrected.

### X-15 — Program start date and body dates accepted impossible calendar days

- **Severity:** Medium-Low (own data only, but a business rule was bypassed and a schedule built from a rolled-over
  date; brief §13 "correct timestamps / correct program enrollment")
- **Location:** `src/app/(app)/programs/actions.ts` `startSchema.startDate` (regex only),
  `src/app/(app)/body/actions.ts` `isoDate` (regex only; used by `logBodyAction` and `addProgressPhotoAction`)
- **Steps:** `startProgramAction({ programId: <published>, trainingWeekdays: [1,3,5], startDate: "2026-13-45" })`;
  `addProgressPhotoAction({ uploadId, date: "2026-02-31", pose: "front" })`; retype the `/body` date input to text
  and save a weigh-in on `2026-02-31`.
- **Expected:** "Choose a start date." / "Enter a valid date."; nothing stored.
- **Actual (before):** the enrolment was created: `program_enrollments.start_date = "2026-13-45"`, status
  `active`, for the test account. `"2026-13-45"` passes `^\d{4}-\d{2}-\d{2}$`, sorts after today and before the
  60-day cap as a *string* (`"2026-13-45" < "2027-01-31"`), and `parseISODate` rolls it over to 2027-02-14 when
  the schedule is built — more than 60 days out, which the rule was meant to prevent. The body paths accepted
  `2026-02-31` the same way (stored as a day that does not exist).
- **Evidence:** `security-round2.spec.ts › programs: unpublished programs cannot be started…` failed with
  `Error: impossible date … Received: ["$","$L131",…]` (the action redirected = success) and the DB row above;
  green after the fix. Body cases in `› body: A's progress photo…`.
- **Root cause:** shape validation instead of calendar validation; the nutrition actions already use the strict
  `isISODate` from `src/domain/nutrition.ts`, the other two files did not.
- **Fix:** both schemas now `.refine(isISODate, …)`. (The stray enrolment lives only in this worktree's test DB.)
- **Status:** Fixed, retested.

### X-16 — `/dev/mail` in production answered 200 (page shell) and 307 (anonymous), not 404

- **Severity:** Low (no mail or token reached anyone; the route's existence was still visible and the "404" of
  X-10's promise was a not-found UI inside a 200)
- **Location:** `src/app/dev/mail/page.tsx` (`notFound()` inside `<Suspense>` of a partially prerendered page),
  `src/proxy.ts`
- **Steps:** `npm run build && next start -p 3012`; as the admin `GET /dev/mail`; anonymously `GET /dev/mail`.
- **Expected:** HTTP 404 for everyone.
- **Actual (before):** admin → **200**, body contains the static shell ("Dev mailbox" heading) with the not-found
  UI streamed in, no mail; anonymous → **307** to `/login?next=%2Fdev%2Fmail`. The build marks `/dev/mail` as
  "◐ Partial Prerender": the shell goes out with status 200 before `notFound()` runs.
- **Evidence:** probe script output `prod /dev/mail as admin: status 200 … has 'Dev mailbox': true has token=:
  false`; `security-prod.spec.ts` failed with `Expected: 404 Received: 200`; green after the fix for
  `/dev/mail`, `/dev`, `/dev/anything` (404, no "Dev mailbox", no `token=`).
- **Root cause:** the production gate ran inside the page render, after the status was committed.
- **Fix:** `src/proxy.ts` rewrites `/dev` and `/dev/*` to a non-existent route when `NODE_ENV === "production"`,
  before the session check, so the status is a real 404 for everyone and no login redirect hints at the route.
  The page keeps its own `notFound()` + `requireAdmin()` as defence in depth.
- **Status:** Fixed, retested.

### X-17 — Informational results of round 2 (no action needed)

- **Severity:** Info
- **Location:** see each line
- Barcode input: the action strips non-digits, requires 8 / 12–14 digits with a valid GS1 check digit and
  normalises UPC-A / GTIN-14 onto EAN-13, so ` 5000 1126 3792 2 `, `5000-1126-3792-2`, `0500…` and
  `5000112637922/../../admin#x` all resolve to the same cached product (no second fetch, no limit spent) and
  `'; drop table foods;--`, `../../../admin`, `%2e%2e/admin`, `<script>…`, a wrong check digit, 7 / 11 / 14-digit
  strings, `null`, numbers, objects and a 100 KB string are all `reason: "invalid"` with no upstream request and
  no `rate_limits` increment (`security-round2.spec.ts › lookup: codes that are not retail barcodes…`). The
  upstream URL is `/api/v2/product/<digits>.json?fields=…` with `User-Agent: DATUM/0.1` — no SSRF surface.
- Barcode cache: per owner (`foods.owner_user_id` + `barcode` + `source='barcode'`). Another user scanning the
  same code gets their own row from the database; a poisoned row planted in A's cache is never served to B, and
  A keeps seeing their own row (cache-first). `addBarcodeEntryAction` / `addFoodEntryAction` with A's `foodId`
  (both `sourceId`s), A's `mealId`, units outside `product | 100g`, `product` on a product without a maker's
  serving, servings outside 0.05–50 or non-numeric, dates outside 2000-01-01…tomorrow or impossible, meal names
  empty / > 40 chars: all `ok: false`, B's entries unchanged, A's snapshot byte-identical. Positive control: two
  pots of B's own yogurt → 201 kcal, `source: "barcode"`.
- Upstream failures: 404, `status: 0`, 500 and "no nutriments" map to `not_found` / `offline` / `no_data` with
  copy that names neither the host, the port, the status nor a stack; no `foods` row is written. The candidate
  returned to the client carries no `externalRef` / `ownerUserId`.
- Oversized Server Action body: a 1.1 MB argument is refused by Next before the action runs (`Body exceeded
  1 MB limit`); the dev flight payload carries that message (`stack: []`, no paths), production a digest only;
  the HTTP status is Next's (500 on the scan route, 200 flight error on `/nutrition`). Nothing fetched, nothing
  stored. Framework behaviour, recorded for completeness.
- Scan page `/nutrition/scan`: anonymous → 307 to `/login?next=…` (query preserved and encoded); `meal` is
  rendered as text and cut to 40 chars; `date` outside the range or impossible falls back to today; `mealId` must
  be a UUID; `code` is digits only (no lookup for `<img …>`); the back link is always `/nutrition?date=<today>`;
  no anchor on the page points off-origin or at `javascript:`.
- Static files / proxy exclusions (`licenses/`, `vendor/`): the three licence texts (`text/plain`, `nosniff`) and
  the wasm (`application/wasm`) are served; `/vendor/`, `/licenses/`, `/vendor/zxing/` 308 to the slash-less path
  which is a login redirect (anonymous) or the 404 page (user) naming no file; `..%2f`, `..%5c`, `..;/`,
  `%252e%252e`, `%00` variants are 400/404; `%2e%2e` is normalised by Next *before* the matcher, so
  `/vendor/%2e%2e/nutrition` is the real `/nutrition` with the real proxy guard (anonymous → 307 login) — the
  exclusion opened no dynamic route. `/_next/static/..%2f..%2f.env.local` → 404.
- Service worker v3: the cache-first bucket is limited to `/_next/static/`, `/icons/`, `/vendor/`; nothing under
  `/vendor/` can return `text/html` (asserted for traversal variants while signed in), so authenticated HTML
  cannot land in the asset cache; `/api/` is never cached; pages are network-first, only `res.ok && !redirected`
  copies are stored, and the user page cache is dropped on sign-in/sign-out. Observation for the SW owner
  (`public/sw.js`, not in this track's list): `isCacheablePage()` does not exclude `/verify-email?token=`,
  `/reset-password?token=` or `/forgot-password`, so after a navigation the page cache holds a copy of a page
  whose URL (and, for reset/verify, hidden input) contains a live token until the next sign-in clears it;
  same-device only and the URL is in history anyway — suggest adding those three prefixes to the exclusion list.
- Production build: `allowedDevOrigins` is dev-only by definition; the login page's development hint is gone;
  cookie `Secure`; `datum_test_now` ignored; HSTS + CSP present; `/dev/*` 404 (X-16).
- Onboarding / programs / body actions on the restyled pages: `startRecommendedAction` and `startProgramAction`
  refuse unpublished or unknown programs ("no longer available"), duplicate or out-of-range weekdays, start dates
  in the past, > 60 days ahead or impossible (X-15), and non-dates; `saveOnboardingAction` refuses `daysPerWeek: 7`,
  negative bodyweight and 999 cm without marking the profile onboarded; `deleteProgressPhotoAction` /
  `addProgressPhotoAction` / `deleteBodyEntryAction` with A's ids as B answer "not found" and change nothing;
  `/api/export` of A contains none of B's rows, id or email, and no hashes.
- Existing round-1 suites (56 cases) re-run green on the new server before and after this round's changes.
- **Status:** Open (informational only, no action needed).

### Round 2 summary

- **Cases:** 56 (round 1 suites, unchanged apart from the X-8 / X-11 cases) + 13 (`security-round2`) + 1 (`day1`,
  verification step) + 2 (`security-prod`) + 2 (`sw.spec` on the production build) = 74 executed; all pass after
  the fixes. Before the fixes 5 cases were red: X-13 (hostile upstream), X-15 (programs), X-16 (prod `/dev/mail`),
  and the rewritten X-8 / X-11 cases against the old behaviour.
- **Findings:** X-13 Low fixed; X-14 Low open (recommendation); X-15 Medium-Low fixed; X-16 Low fixed; X-17 info.
  Re-triage: X-2 partially fixed (documented); X-8 partially fixed (message oracle closed, flow oracle needs a
  product decision); X-9 fixed, verified on a production build; X-10 fixed, retested; X-11 fixed, retested;
  X-12 info, production items now verified.
- **No ownership hole found** in the new surface: every barcode, scan, program, onboarding, body and export probe
  with another user's ids answered an error and left the victim's rows byte-for-byte unchanged.
- **Not tested:** the real Open Food Facts endpoint (stubbed on purpose); the camera path of the scan page
  (Playwright has no camera; the typed-code path exercises the same action); the lookup limiter under several
  server processes (one process here); mail-client prefetch behaviour itself (simulated by a second context's
  GET); `Secure` cookie over real TLS (verified on `localhost`, which Chromium treats as secure).
- **Files changed:** `src/app/(auth)/actions.ts`, `src/app/(auth)/forms.tsx`, `src/app/(auth)/verify-email/page.tsx`,
  `src/app/(app)/programs/actions.ts`, `src/app/(app)/body/actions.ts`, `src/proxy.ts`,
  `src/server/services/food-sources.ts`, `README.md`; tests: `security-auth.spec.ts`, `day1-new-user.spec.ts`,
  new `security-round2.spec.ts`, new `security-prod.spec.ts`; this file.
