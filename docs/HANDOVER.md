# DATUM — handover (paused 2026-12-02, evening)

Paste the prompt at the bottom into a fresh Claude Code session on the new machine. This file is the
long form it points at.

## Where things are

Repo: `https://github.com/steinberge0426/DATUMN` (SSH alias on the old machine was `github-datumn`;
on a new machine use HTTPS or your own key). Branches, newest first:

| Branch | Head | State |
|---|---|---|
| `main` | `b23232e` | The approved plasma design built into the app (PR 0–G) + the ten-program pro catalogue. Gate green: typecheck, lint, 231 vitest, Playwright mobile 69/13 skipped, desktop 78/4 skipped, build, service worker. |
| `qa/round-2` | `0229c13` | QA round 2 base. `b57e4ea` closes X-10 (`/dev/mail` admins-only, proxy no longer public). `d43a9ac` tracker generator fix. Services track commits `f2937cc`, `892ac43`, `113cf83` (green) then **`0229c13` is a WIP commit of its unfinished substitution work — not run green; review before building on it**. |
| `qa/r2-security` | `2cfb4da` | Security track, **complete** (70/70 green on its own server; see its report in `tests/qa/findings-security.md` Round 2). X-13/X-15/X-16 fixed, X-8 partially, X-11 fixed. |
| `qa/r2-journeys` | `95c76d5` | Journeys track, **in progress**: `aa6c811`…`dcfdd90` green journeys (acceptance + interruption on Push Pull Legs, PPL week + switch to 5/3/1, Strongman events day, day 7 with typed barcode, engine checklist, E-16 fix) then **`95c76d5` WIP** (Blood and Guts journey + a mobile-ux tweak, not run). |
| `qa/r2-visual` | `4b4d6b2` | Visual track, **in progress**: `fe17f72` green (44 px targets, plain-word tables, 404 page, landscape chrome) then **`4b4d6b2` WIP** (history, notifications, enroll panel, filters — mid-edit, unverified). |
| `deploy/fly` | `af2d017` | **Complete and verified locally**: Dockerfile, fly.toml, `scripts/fly/start.mjs`, `npm run db:seed:content`, `docs/DEPLOY-FLY.md`. Off `main`. |

The QA instruction the owner gave is `docs/QA-BRIEF.md` (verbatim). Round-1 artefacts: `QA_TEST_REPORT.md`,
`BUG_TRACKER.md` (regenerate with `node scripts/qa/bug-tracker.mjs`), `tests/qa/findings-{services,e2e,security,visual}.md`.
ID ranges in use this round: S-27…S-40+, E-12…E-16+, X-13…X-17, V-27+.

Not in the repo (gitignored on the old machine): `.design-plasma/` — the design boards and renders. The
same boards live on the canvas artifact https://claude.ai/artifact/JwkPKYS7rJhGWz9vdQtCqe; the written
spec precedence is in that folder's BRIEF.md (Round 3 addendum: one radius, 14 px), QA-ROUND3.md and
the repo's `DESIGN_REVIEW.md`. Probe scripts under `.design-plasma/tools/` were conveniences only.

## Owner decisions and standing rules

- Plain words; 14 px soft rectangles (2 px only on bars ≤ 8 px); one blue accent, glow 0.3; tables with
  column heads; nothing repeated on a screen; how-to collapsed by default; explicit CONTINUE in
  onboarding; Progress data tables collapsed; barcode is lookup-only ("Search by name" = saved foods).
  Accepted departures: Home "Lifted, 7 days"; "—" for timed holds in the Summary top-set table.
- "Any bug you run into, fix it" — fix root causes, retest, document; only product decisions come back
  as questions.
- Commits: `AN="$(git log -1 --format='%an')"; AE="$(git log -1 --format='%ae')"; git -c user.name="$AN" -c user.email="$AE" commit -F <msg>`; every message ends with a blank line then
  `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Never force-push.
- Hosting: the owner chose **Fly.io**. The Fly CLI was installed on the old machine; the account/login
  was not completed. Nothing has been deployed.

## Open hand-offs (fix after the merge)

From security: (1) `public/sw.js isCacheablePage()` should exclude `/verify-email`, `/reset-password`,
`/forgot-password` (token pages were cached); (2) `src/server/rate-limit.ts` select-then-update → atomic
upsert for multi-process safety; (3) X-8 full closure needs verify-before-sign-in for all signups — an
owner decision (changes `helpers.ts signUp()` and every journey spec). From round 1 still open:
X-2 (rate limits assume a reverse proxy; `TRUSTED_PROXY_HOPS` documented), X-14 (one account can spend
the shared barcode bucket). The journeys and visual tracks had not yet filed their hand-offs.

## Remaining steps, in order

1. New machine: clone, `npm ci`, `npx playwright install chromium webkit`, create `.env.local` from
   `.env.example` (DATABASE_URL `file:./data/strng.db`, APP_URL, DEMO_/ADMIN_ credentials of your choice,
   `MAIL_TRANSPORT=outbox`), `npm run db:migrate && npm run db:seed`, `npm run dev`.
2. Finish the three paused tracks (same briefs as before — services: every program simulated,
   barcode maths, S-20/S-21; journeys: new programs through the new UI, interruption, scan, WebKit
   pass, the section-18 acceptance spec; visual: every page × 375/390/430/landscape/768/1024/1280/1440/1920,
   states, production-build performance, re-triage V-11…V-26). Start by reading each WIP commit and
   either finishing it or reverting it.
3. Merge `qa/r2-security`, `qa/r2-journeys`, `qa/r2-visual` into `qa/round-2`; resolve conflicts
   (README and `tests/e2e/day1-new-user.spec.ts` were touched by more than one track); apply the
   hand-offs above; run the whole gate (typecheck, lint, vitest, Playwright both projects, visual capture,
   `npm run build` + `PROD_CHECK=1` sw/security-prod specs).
4. Run the acceptance spec end to end on one fresh account; regenerate `BUG_TRACKER.md`; add a
   "Round 2" section and a new readiness assessment to `QA_TEST_REPORT.md`; commit; merge `qa/round-2`
   and `deploy/fly` into `main`; push.
5. Deploy per `docs/DEPLOY-FLY.md`: `fly auth login`, `fly launch --no-deploy --copy-config --name <app>
   --region <region>`, `fly volumes create datum_data …`, `fly secrets set APP_URL CRON_SECRET
   RESEND_API_KEY MAIL_FROM`, `fly deploy`, `fly ssh console -C "npm run db:seed:content"`, make the
   owner's admin with `scripts/make-admin.ts`.

## The prompt

```
You are continuing work on DATUM, a Next 16 / React 19 / Tailwind 4 / Drizzle-on-SQLite strength-training
app in the repo https://github.com/steinberge0426/DATUMN. Read docs/HANDOVER.md first — it lists every
branch and what state it is in, the owner's standing rules, the open hand-offs and the remaining steps —
then docs/QA-BRIEF.md (the owner's QA instruction, which you are executing as "round 2"), QA_TEST_REPORT.md,
BUG_TRACKER.md and the Round 2 sections of tests/qa/findings-*.md.

Context in one paragraph: the owner and I designed every screen on a "plasma glow" canvas, built it into
the app (main @ b23232e, fully gated), replaced the program catalogue with ten programs modelled on what
pros run, and started a second full QA round from the owner's brief with four parallel tracks (services,
journeys, security, visual) on branches off qa/round-2. Security is finished; the other three were paused
mid-work and their unfinished edits sit in clearly labelled WIP commits at the tip of qa/round-2,
qa/r2-journeys and qa/r2-visual. The Fly.io deploy config on deploy/fly is complete and verified locally;
the owner has chosen Fly.io and nothing is deployed yet.

The owner's rule for this round: "any bug you run into, fix it" — reproduce, root-cause, fix, retest,
document in the findings file with the next free ID; only product decisions come back as questions. Keep
the design rules (plain words, 14 px soft rectangles, glow 0.3, tables with heads, nothing repeated).
Commit with the author workaround in HANDOVER.md and the Co-Authored-By trailer; never force-push.

Do the remaining steps in HANDOVER.md in order: set the machine up, finish the three paused tracks
(decide per WIP commit: finish or revert), merge the track branches into qa/round-2, apply the hand-offs,
run the whole gate, run the acceptance walk-through on a fresh account, regenerate BUG_TRACKER.md,
write the Round 2 section and readiness assessment in QA_TEST_REPORT.md, merge qa/round-2 and deploy/fly
into main and push, then walk me through the Fly.io deploy from docs/DEPLOY-FLY.md (I will do fly auth
login myself when you ask). Report progress in plain words as each step lands.
```
