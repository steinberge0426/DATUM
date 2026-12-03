import { desc } from "drizzle-orm";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/server/auth/dal";
import { db } from "@/server/db";
import { mailOutbox } from "@/server/db/schema";

/*
 * Development-only mailbox for the "outbox" mail transport. 404 in production, and outside
 * production only an admin may read it: it lists live reset and verification links for every
 * account, so a dev server reached through a tunnel must not hand them to whoever finds the URL
 * (bug tracker X-10). The proxy no longer treats this route as public either.
 */
async function Mail() {
  await connection();
  if (process.env.NODE_ENV === "production") notFound();
  await requireAdmin();
  const mails = await db.select().from(mailOutbox).orderBy(desc(mailOutbox.createdAt)).limit(30);
  return (
    <ul className="space-y-4">
      {mails.length === 0 ? <li className="text-sm text-ink-2">No mail yet.</li> : null}
      {mails.map((m) => (
        <li key={m.id} className="rounded-soft border border-line bg-surface p-5 shadow-raise">
          <p className="text-label text-ink-3">
            To {m.to} — {m.createdAt.toLocaleString()}
          </p>
          <p className="mt-2 text-[15px] font-extrabold text-ink">{m.subject}</p>
          <pre className="mt-3 whitespace-pre-wrap break-all font-sans text-sm leading-relaxed text-ink-2">{m.text}</pre>
        </li>
      ))}
    </ul>
  );
}

export default function DevMailPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <p className="text-label mb-3 text-ink-2">Development</p>
      <h1 className="text-display text-[48px] text-ink">Dev mailbox</h1>
      <p className="mb-8 mt-3 text-sm text-ink-2">Emails sent with MAIL_TRANSPORT=outbox. Admins only; not available in production.</p>
      <Suspense fallback={<p className="text-sm text-ink-2">Loading…</p>}>
        <Mail />
      </Suspense>
    </main>
  );
}
