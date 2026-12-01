/**
 * Mailer behind a tiny interface. Transports:
 *  - "outbox" (default): writes to the mail_outbox table; readable at /dev/mail in development.
 *  - "resend": sends through the Resend HTTP API (RESEND_API_KEY).
 */
import "server-only";
import { db } from "@/server/db";
import { mailOutbox } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";

export type Mail = { to: string; subject: string; text: string; html?: string };

export async function sendMail(mail: Mail): Promise<void> {
  const transport = process.env.MAIL_TRANSPORT ?? "outbox";
  if (transport === "resend" && process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.MAIL_FROM ?? "DATUM <no-reply@example.com>",
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) throw new Error(`Mail delivery failed (${res.status})`);
    return;
  }
  await db.insert(mailOutbox).values({ id: newId(), ...mail });
}

export function appUrl(path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}
