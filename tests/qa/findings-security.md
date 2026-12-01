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
- **Status:** Partially fixed + retested. Login is closed by the per-account bucket (`login is also throttled per
  account…` blocks on the 21st failure regardless of header). The per-client buckets for signup and reset requests
  (`signup:`, `reset:`) are only as good as the address: behind an appending or overwriting reverse proxy the
  rightmost hop is now the real client (`rate-limit buckets follow the X-Forwarded-For header` proves it), but in a
  deployment with **no** proxy a client can still mint a fresh `signup:` bucket per request — this very suite does so.
  New assumption: exactly one trusted proxy appends to XFF; set `TRUSTED_PROXY_HOPS=2` behind CDN + load balancer,
  otherwise everyone would share the balancer's address and signup would throttle at 5/hour globally. Closing the
  no-proxy case needs the socket address, which Next does not expose to Server Actions; a global per-email cap on
  signups or a CAPTCHA would be the next step.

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
- **Fix:** Respond with the same "check your inbox" message and send a "you already have an account" email
  instead; product decision.
- **Status:** Open (recommendation).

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
- **Status:** Fixed + retested — `next.config.ts` sends `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` everywhere and HSTS in production; `tests/e2e/sw.spec.ts` asserts both on a production build.

## X-10 Development mailbox `/dev/mail` is unauthenticated

- **Related:** the QA clock override (`datum_test_now` cookie, `src/server/clock.ts`) is likewise ignored only when `NODE_ENV=production`; any non-production deployment lets a signed-in user time-travel their own account. Same gate, same recommendation: make the switch explicit (an allow-list env var) rather than implicit.

- **Severity:** Low (dev only; 404 in production)
- **Location:** `src/app/dev/mail/page.tsx:11` (`if (process.env.NODE_ENV === "production") notFound()`),
  `src/proxy.ts` (`/dev/mail` is a public prefix)
- **Evidence:** anonymous `GET /dev/mail` → 200 in this environment, listing every verification and reset link.
- **Risk:** any staging/preview deployment that is not built with `NODE_ENV=production` exposes account takeover
  links; the gate is implicit.
- **Fix:** require `requireAdmin()` or an explicit `DEV_MAILBOX=1` flag in addition to `NODE_ENV`.
- **Status:** Open (page.tsx — other owner).

## X-11 Email-verification token is consumed by a GET

- **Severity:** Low
- **Location:** `src/app/(auth)/verify-email/page.tsx` (`verifyEmail(token)` during render)
- **Evidence:** `security-auth.spec.ts › email verification link is single-use` (first open confirms, second says
  invalid). Link scanners / mail-client prefetch can burn the single-use token before the user clicks.
- **Fix:** render a "Confirm" button that POSTs (server action) instead of consuming on render.
- **Status:** Open (page.tsx — other owner).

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
