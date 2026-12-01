import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { runReminderJob } from "@/server/services/reminders";

/**
 * Scheduler entry point. Call with `Authorization: Bearer $CRON_SECRET`.
 * Disabled (404) when CRON_SECRET is not configured.
 */
export async function GET(req: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const result = await runReminderJob();
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
