/*
 * Container entry point (Dockerfile CMD).
 *
 * 1. Applies pending database migrations (drizzle/ SQL files) — safe to run on every boot.
 * 2. Starts `next start` on $PORT, forwarding SIGTERM/SIGINT so deploys stop it cleanly.
 * 3. If CRON_SECRET is set, calls /api/cron/reminders every CRON_INTERVAL_MIN minutes
 *    (default 15; 0 disables) so reminder notifications go out without a second machine.
 *
 * Usage outside Docker: `node scripts/fly/start.mjs` after `npm run build`.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const port = process.env.PORT ?? "3000";
const host = process.env.HOSTNAME ?? "0.0.0.0";
const win = process.platform === "win32";
const log = (msg) => process.stdout.write(`[start] ${msg}\n`);

// The volume is empty on first boot: create the upload directory the storage driver expects.
if (process.env.UPLOAD_DIR) mkdirSync(process.env.UPLOAD_DIR, { recursive: true });

log("applying migrations");
const migrate = spawnSync(win ? "npm.cmd" : "npm", ["run", "db:migrate"], { stdio: "inherit", shell: win });
if (migrate.status !== 0) {
  process.stderr.write(`[start] migrations failed (exit ${migrate.status}); not starting the server\n`);
  process.exit(migrate.status ?? 1);
}

log(`starting next on ${host}:${port}`);
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port, "-H", host], { stdio: "inherit" });
next.on("exit", (code, signal) => {
  log(`next exited (${signal ?? code})`);
  process.exit(code ?? (signal ? 1 : 0));
});
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => next.kill(sig));

const minutes = Number(process.env.CRON_INTERVAL_MIN ?? "15");
if (process.env.CRON_SECRET && Number.isFinite(minutes) && minutes > 0) {
  const tick = async () => {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/cron/reminders`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
      log(`cron reminders -> ${r.status} ${(await r.text()).slice(0, 160)}`);
    } catch (e) {
      log(`cron skipped: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  // First run a minute after boot (the server is up by then), then on the interval.
  setTimeout(() => {
    void tick();
    setInterval(tick, minutes * 60_000);
  }, 60_000);
  log(`cron ticker armed: every ${minutes} min`);
} else {
  log("cron ticker off (set CRON_SECRET to enable reminders)");
}
