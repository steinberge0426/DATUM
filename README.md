# DATUM

A mobile-first web app for structured strength training. You open it and it tells you what to lift today. Programs run week by week, loads are recommended from your last session, every set autosaves (offline too), and progress shows up as records, e1RM trends and volume.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and code conventions, and [docs/EVIDENCE.md](docs/EVIDENCE.md) for the research behind the programs, progression defaults and nutrition suggestions.

## Brand and visual design

- **Name**: DATUM. The mark is a heavy bar with an equilateral notch cut from its top edge (the line everything is measured from); the wordmark is a stencil-split DATUM with the notch in the A. Masters live in `public/brand/*.svg` (hand-drawn paths, one colour via `currentColor`; see `public/brand/README.md`). PWA icons in `public/icons/` and `src/app/apple-icon.png` are rasterised from them.
- **Look**: dark only, flat, industrial. Tokens are in `src/app/globals.css`: ground `#0A0A0A`, surfaces `#111 / #151515 / #1B1B1B`, hairlines `#292929`, type `#F2F2F2 / #9A9A9A / #7E7E7E`, one accent `#3D7EFF`, Archivo with the width axis (62–75% for headlines and figures), 0–6 px radii, soft shadows, a 4.5% film grain overlay. Utilities: `text-display`, `text-label`, `bar-left`, `shadow-cta`, `shadow-dock`.
- **Design source**: the Design artifact on claude.ai (artboards for every screen, the three workout-mode directions, admin, tablet, desktop, auth, empty states, and the name/mark exploration). The app follows the "Workout mode" board on the Training flow page.
- **Tempo**: programs may prescribe a rep tempo (`3/1/1/0` = lower 3 s, hold 1, lift 1, no top pause; dashes and `X` for explosive are accepted; see `src/domain/tempo.ts`). Training mode shows it as a chip with a PACE button that lights each phase in turn.

## Run locally

Requirements: Node 22+ (developed on Node 26) and npm.

```bash
npm install
cp .env.example .env.local      # defaults work for local development
npm run db:seed                 # creates ./data/strng.db with the library, programs and a demo athlete
npm run dev                     # http://localhost:3000
```

`db:seed` is destructive. It drops every table and rebuilds the demo, and it works while the dev server is running. The demo athlete and admin credentials are `DEMO_EMAIL`/`DEMO_PASSWORD` and `ADMIN_EMAIL`/`ADMIN_PASSWORD` in `.env.local`.

In development, emails (verification, password reset) go to a database outbox. Read them at <http://localhost:3000/dev/mail>.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Vitest: domain unit tests plus integration tests against a temporary SQLite DB |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run db:generate` | Generate a migration after editing `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run db:seed` | Reset and seed the local database |

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | `file:./data/strng.db` locally; `libsql://<db>.turso.io` in production |
| `DATABASE_AUTH_TOKEN` | remote DB | libSQL/Turso auth token |
| `APP_URL` | yes | Public base URL used in email links |
| `MAIL_TRANSPORT` | no | `outbox` (default, stores mail in the DB) or `resend` |
| `MAIL_FROM`, `RESEND_API_KEY` | with `resend` | Sender and API key |
| `UPLOAD_DIR` | no | Local upload directory (default `./data/uploads`) |
| `DEMO_EMAIL`, `DEMO_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed only | Demo accounts created by `db:seed` |
| `CRON_SECRET` | for reminders | Bearer secret for `GET /api/cron/reminders` (schedule every 15 min). Unset disables it |
| `NEXT_PUBLIC_SW_DEV` | no | `1` registers the service worker in development |
| `TRUSTED_PROXY_HOPS` | behind a proxy | How many trailing `X-Forwarded-For` entries your own infrastructure appends (default `1`; CDN + load balancer = `2`). Decides which address the per-client rate limits key on; see Security |
| `FOOD_LOOKUP_BASE_URL` | no | Product database for barcode lookups (default `https://world.openfoodfacts.org`); point it at a stub in tests |
| `APP_CONTACT_EMAIL` | no | Contact sent in the `User-Agent` of barcode lookups, as Open Food Facts asks |

## Deploy

**Fly.io (recommended, ~$6–8/month).** `Dockerfile`, `fly.toml` and `scripts/fly/start.mjs` are checked in; the walkthrough is in [docs/DEPLOY-FLY.md](docs/DEPLOY-FLY.md): `fly launch --no-deploy --copy-config`, create the `datum_data` volume, set the secrets, `fly deploy`, then `npm run db:seed:content` and `scripts/make-admin.ts` over `fly ssh console`.

**Any single server (keeps local uploads).** On any Node host with a persistent disk, mount it at `./data` (or set `DATABASE_URL=file:/data/strng.db` and `UPLOAD_DIR=/data/uploads`), then run:

```bash
npm ci && npm run build && npm run start:server   # migrates, starts Next, runs the reminder ticker
```

Load the content once with `npm run db:seed:content` (library + programs, no demo accounts) and create your admin with `npx tsx --conditions=react-server scripts/make-admin.ts <email> <password> [name]`.

**Serverless (Vercel and similar).** A SQLite file does not persist on serverless hosts.
1. Create a Turso database. Set `DATABASE_URL=libsql://…` and `DATABASE_AUTH_TOKEN`.
2. Run `npm run db:migrate` against it from CI or locally.
3. Uploads need object storage. Implement `StorageDriver` in `src/server/storage.ts` (S3/R2); the local-disk driver only suits single servers.
4. Set `MAIL_TRANSPORT=resend` with `RESEND_API_KEY`, and set `APP_URL`.

Sessions are httpOnly, SameSite=Lax cookies, marked Secure in production. Serve over HTTPS.

### Security notes for operators

- **Client address and rate limits.** Login, signup, password-reset and email-verification attempts are throttled per client address. The address is read from `X-Forwarded-For`, trusting only the entries appended by your own proxies: the **rightmost** one by default, or the entry `TRUSTED_PROXY_HOPS` from the right (set `2` behind a CDN plus a load balancer, otherwise every visitor shares the balancer's address and signup throttles at 5/hour globally). With **no** reverse proxy the header is client-supplied and a client can mint a fresh bucket per request; the per-account login throttle (20 failed attempts / 15 min) and the per-address caps on reset and "you already have an account" mails hold regardless. Put the app behind a proxy that overwrites or appends to the header.
- **Login brute force.** 8 attempts per client+email and 20 failures per account in 15 minutes. An attacker who knows an email can lock password login for that account for 15 minutes; existing sessions are unaffected.
- **Email links.** Verification and reset links are 256-bit single-use tokens stored hashed; the verification link only renders a Confirm button and the token is consumed by the POST, so mail scanners cannot use it up. Reset expires after 1 hour and signs out every device; changing the password signs out every other device.
- **Signup does not reveal accounts.** Signing up with a taken address answers "check your inbox" and mails that address a note with sign-in and reset links instead of an error. A brand-new address still signs in straight away, so the two outcomes differ by the redirect; make signup verify-first if that distinction matters for your deployment.
- **Production only.** `/dev/mail` (the outbox viewer) is admins-only outside production and 404 in production; the `datum_test_now` clock override is ignored in production; HSTS is sent only in production, so terminate TLS in front of the app.
- **Barcode lookups** call `FOOD_LOOKUP_BASE_URL` with the normalised digits of a valid GS1 code only (never raw input), 30 cache misses a minute per person and 12 a minute in total. One person can exhaust the shared minute for everyone; raise the global bucket in `src/app/(app)/nutrition/actions.ts` if you run your own product mirror.

## Product tour (demo account)

1. **Home**: today's session (Foundation Strength, week 6), with previous and recommended loads, the week strip, progress snapshot, program progress and recent activity.
2. **Start workout**: focus mode. Each set is pre-filled; tick it and it chalks in and the rest timer starts. Supersets run A1 → A2 → rest. Drop sets and myo-reps add child sets. There are also substitutions, exercise info and history, and notes.
3. **Finish**: summary with duration, sets, volume, records, program progress, the next session and a share card.
