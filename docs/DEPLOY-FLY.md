# Deploying DATUM to Fly.io

One small always-on machine with a 1 GB volume runs the whole app: Next.js server, the
SQLite database (WAL mode) and uploaded photos on the volume, reminders from an in-process
ticker. Expected cost in 2026: about **$6–8 a month** (shared-cpu-1x with 1 GB RAM ≈ $5.70,
volume $0.15/GB, a little bandwidth). No Docker on your machine is needed — Fly builds the
image remotely.

What the repo already contains:

| File | Purpose |
|---|---|
| `Dockerfile` | Node 22 image: installs, builds, keeps `tsx` so one-off admin commands work over SSH |
| `fly.toml` | App config: `/data` volume, HTTPS, health check on `/login`, 1 GB RAM, always on |
| `scripts/fly/start.mjs` | Boot: run migrations → start Next → call `/api/cron/reminders` every 15 min |
| `npm run db:seed:content` | Loads the exercise library and the ten programs into an empty database (no demo accounts) |

## 1. One-time setup

```powershell
# Install the CLI (Windows); macOS: brew install flyctl
pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"
fly auth signup      # or: fly auth login
```

From the repo root:

```powershell
fly launch --no-deploy --copy-config --name <your-app-name> --region <region>
```

- `--copy-config` keeps the checked-in `fly.toml`; pick a unique app name (it becomes
  `https://<your-app-name>.fly.dev`) and the region nearest you (`fly platform regions`).
- Answer **No** to Postgres, Redis/Upstash and Tigris — the app needs none of them.
- If `fly launch` rewrites `fly.toml`, check `git diff fly.toml` and keep the `[mounts]`,
  `[http_service]` and `[[vm]]` blocks as committed.

Create the volume in the same region (this is where the database and photos live):

```powershell
fly volumes create datum_data --region <region> --size 1 --yes
```

Set the secrets. `APP_URL` goes into email links; `CRON_SECRET` arms the reminder ticker;
Resend sends sign-up verification and password-reset mail (free tier: 3,000 mails/month —
sign up at resend.com, verify a sending domain or use `onboarding@resend.dev` while testing
to your own address):

```powershell
fly secrets set APP_URL=https://<your-app-name>.fly.dev CRON_SECRET=<long random string> RESEND_API_KEY=re_xxx "MAIL_FROM=DATUM <hello@yourdomain.com>"
```

Generate the cron secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Optional: `APP_CONTACT_EMAIL=<you@example.com>` is sent in the User-Agent to Open Food Facts
(barcode lookups), which their API asks for; `FOOD_LOOKUP_BASE_URL` can stay unset.

## 2. Deploy

```powershell
fly deploy
```

The first boot applies the migrations and starts the server; the health check on `/login`
turns green after ~30 s. Then load the content once (library + programs; it refuses to run
on a database that already has exercises):

```powershell
fly ssh console -C "npm run db:seed:content"
```

Create your admin account (the admin area lives under `/admin`; the same account is a normal
athlete too):

```powershell
fly ssh console -C "npx tsx --conditions=react-server scripts/make-admin.ts you@example.com 'a long password' 'Your Name'"
```

Open `https://<your-app-name>.fly.dev`, sign in, and you are on the real thing. Friends sign
up through `/signup`; they get a verification mail from Resend.

## 3. Your own domain (optional)

```powershell
fly certs add datum.yourdomain.com
```

Add the CNAME/A records the command prints at your DNS host, wait for the certificate, then
`fly secrets set APP_URL=https://datum.yourdomain.com` (the secret change restarts the app).

## 4. Day to day

- **Ship an update:** `git pull` then `fly deploy`. Migrations run on boot; a deploy restarts
  the single machine, so expect ~20 s of downtime.
- **Logs:** `fly logs` (the ticker logs `cron reminders -> 200 …` every 15 minutes).
- **Backups:** Fly snapshots the volume daily (kept 5 days by default; raise it with
  `fly volumes update <vol-id> --snapshot-retention 14`). For an off-site copy:
  `fly ssh sftp get /data/strng.db ./backup-strng.db` — WAL mode means a file copy taken while
  the app is running is consistent as of the last checkpoint; stop the app first for a
  byte-exact copy (`fly scale count 0`, copy, `fly scale count 1`).
- **Disk:** `fly volumes extend <vol-id> --size 3` when photos add up (volumes only grow).
- **Scaling:** keep `fly scale count 1`. SQLite on a volume means one machine; if the app
  ever needs more, move the database to Turso (`DATABASE_URL=libsql://…` +
  `DATABASE_AUTH_TOKEN` are already supported) and uploads to object storage (`StorageDriver`
  in `src/server/storage.ts`).
- **Secrets / env:** `fly secrets list`; `fly ssh console` for a shell on the machine.

## 5. Running the same image elsewhere

The `Dockerfile` is host-agnostic. On Railway/Render/a VPS: mount a persistent disk at
`/data`, set the same environment (`DATABASE_URL=file:/data/strng.db`,
`UPLOAD_DIR=/data/uploads`, `APP_URL`, `CRON_SECRET`, `MAIL_TRANSPORT=resend`,
`RESEND_API_KEY`, `MAIL_FROM`), expose port 3000 behind HTTPS, and run the container; the
start script does the rest.
