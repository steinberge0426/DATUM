# DATUM — architecture & conventions

DATUM is a mobile-first web app for structured strength training. This file covers how it is built and the rules every change follows.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router, Turbopack, **Cache Components on**) | Server Components for data, Server Actions for forms, route handlers for the offline sync API |
| UI | React 19, Tailwind CSS v4, lucide-react icons | Token-driven design system in `src/app/globals.css` |
| DB | SQLite via libSQL (`@libsql/client`) + Drizzle ORM | Zero-service local dev. Production can point `DATABASE_URL` at Turso/libSQL with no code change |
| Auth | Own implementation: scrypt hashes, DB sessions (hashed tokens), email verification, password reset | No native addons (Node 26). `auth_accounts` table is ready for OAuth providers |
| Tests | Vitest (unit + integration against a temp SQLite DB) | |

## Layout

```
src/
  domain/          Pure, framework-free logic (unit tested)
    progression.ts   effort-aware double progression engine (configurable)
    one-rm.ts        e1RM formulas (Epley, Brzycki, Lombardi, O'Conner)
    records.ts       PR detection
    schedule.ts      program -> calendar mapping, week overview, streaks
    summary.ts       volume/sets totals, muscle families
    units.ts dates.ts
  server/
    db/schema.ts     Drizzle schema (single source of truth). Migrations in /drizzle
    db/index.ts      app DB singleton (server-only)
    auth/            password hashing, sessions, tokens, DAL (requireUser/requireAdmin)
    services/        business logic + DB access, ALWAYS scoped by userId
    http.ts          route() wrapper: auth + same-origin check + JSON validation + error mapping
    mail.ts rate-limit.ts
  lib/             client-safe helpers (format, api-client, shared types)
  components/ui/   design-system primitives (Button, Card, Field, Sheet, Toast, Tabs...)
  components/charts/ SVG charts (LineChart, ColumnChart, BarList)
  features/<area>/ feature UI (client + server components)
  app/
    (auth)/        login, signup, forgot/reset password, verify email
    (app)/         everything with app navigation (sidebar desktop / bottom nav mobile)
    (focus)/       workout mode and summary — no navigation
    api/           JSON endpoints (sync, workouts, exercises, ...)
```

## Rules

1. **Ownership.** Every query for user data filters by `userId` from `requireUser()` / `route()`. Never trust an ID from the client on its own. Another user's ID returns 404, the same response as a missing row.
2. **Admin** checks happen on the server (`requireAdmin()` in pages, `route(..., { admin: true })` in APIs). Non-admins get 404.
3. **Cache Components.** Anything that reads the session, `params` or `searchParams` must sit inside `<Suspense>`. Pages follow this pattern:
   ```tsx
   export default function Page(props: PageProps<"/x">) {
     return <Suspense fallback={<Skeleton/>}><Content {...props} /></Suspense>;
   }
   async function Content() { const user = await requireUser(); ... }
   ```
4. **Units.** Storage is kg / cm / m. Convert only at display (`src/domain/units.ts`). Users choose metric or imperial.
5. **No business logic in components.** Calculations live in `src/domain`, data access in `src/server/services`.
6. **Mutations.** Use Server Actions (forms) or `route()` handlers (JSON). Validate with zod. Call `revalidatePath` / `router.refresh()` after a mutation where needed.
7. **Design system.** Dark only, flat, industrial. Use the tokens and components; do not scatter hex values. Surfaces: `bg-app`, `bg-surface`, `bg-surface-2`, `bg-surface-3`. Text: `text-ink`, `text-ink-2`, `text-ink-3` (never darker for text). Lines: `border-line`, `border-line-strong`. One accent: `signal` (the primary action, today, active, logged; `text-signal-soft` for blue text on dark). Headlines use `text-display` (Archivo 900 at 62% width, uppercase); captions use `text-label`; big figures use `font-condensed` + `font-black` + `tnum`. Radii are `rounded-xs` (2 px) or `rounded-lg` (6 px), never pills. The logged / active mark is `bar-left` (a 3 px blue inset bar). Brand masters: `public/brand/`.
8. **Status is never colour-only.** Pair it with text or an icon.
9. **No `console.log`**, no placeholder or fake data in UI. Empty states explain what to do next.

## Workout autosave & offline

- Workout, workout-exercise and set IDs are client-generated UUIDs.
- `features/workout/store.ts` applies edits optimistically, persists to `localStorage`, and queues ops in an outbox.
- `/api/sync` replays ops idempotently: upsert by ID, last-write-wins on `clientUpdatedAt`, ownership checked per op.
- The outbox flushes on edit (debounced), immediately on set completion, and on `online`, `visibilitychange` and `pagehide` (with `keepalive`), with backoff on failure. The header shows Saved, Saving, Offline or Unable to save (Retry).
- The rest timer stores an absolute `endsAt`, so it survives reloads and navigation.
- The service worker (`public/sw.js`) caches the app shell and visited pages for poor-signal gyms.

## Progression engine

`recommend(prescription, history, config)` returns an action and a load:
- `start`: no history. Estimated from the e1RM if one is known.
- `increase`: every working set hit the top of the range at or under the target effort. Two jumps if it was very easy.
- `reps`: inside the range. Same load, one more rep.
- `hold` / `decrease`: missed the range, or skipped sets.
- `deload`: stalled for N exposures.
- `light`: the program prescribes a deload day. Deload sessions never drive progression.

Increments, style (conservative, standard or aggressive) and the e1RM formula are user settings.
