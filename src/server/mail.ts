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

/** True when mail really leaves the building (Resend with a key), not just the dev outbox. */
export function canDeliverMail(): boolean {
  return process.env.MAIL_TRANSPORT === "resend" && !!process.env.RESEND_API_KEY;
}

/**
 * Confirm-first sign-up (X-8): a new address gets the same "check your inbox" answer as a taken
 * one, and is signed in from the confirmation link. Only possible when mail is delivered, so it is
 * on whenever it can be (SIGNUP_VERIFY_FIRST=1 forces it, for testing with the outbox).
 */
export function signupVerifyFirst(): boolean {
  return process.env.SIGNUP_VERIFY_FIRST === "1" || canDeliverMail();
}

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
