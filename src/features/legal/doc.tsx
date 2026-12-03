import type { ReactNode } from "react";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";

/*
 * Building blocks for the Privacy, Terms and Data & credits pages. Plain text, one column,
 * headings in order. The wording is a draft for a lawyer to review (docs/LEGAL_REVIEW.md).
 */

export const LEGAL_UPDATED = "3 December 2026";

export function LegalTitle({ title, intro }: { title: string; intro: ReactNode }) {
  return (
    <header className="border-b border-line pb-6">
      <h1 className="text-display text-[48px] text-ink sm:text-[56px]">{title}</h1>
      <p className="mt-3 text-[12px] text-ink-3">Last updated {LEGAL_UPDATED}</p>
      <div className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-ink-2">{intro}</div>
    </header>
  );
}

export function LegalSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="scroll-mt-6 border-b border-line-faint py-6">
      <h2 id={id ? `${id}-h` : undefined} className="text-heading text-ink">
        {title}
      </h2>
      <div className="mt-3 max-w-[62ch] space-y-3 text-[14px] leading-[1.6] text-ink-2 [&_li]:mt-1.5 [&_strong]:text-ink [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
    </section>
  );
}

/** An inline link with a 44 px tap area that does not change the line height. */
export function TextLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  const cls = "-my-3 inline-block py-3 text-ink underline underline-offset-2 hover:text-signal";
  return external ? (
    <a href={href} className={cls} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/** The contact address, read at request time so it can be set after the image is built. */
export function ContactLine() {
  return (
    <Suspense fallback={<span>the contact address on this page</span>}>
      <Contact />
    </Suspense>
  );
}

async function Contact() {
  await connection();
  const email = process.env.APP_CONTACT_EMAIL?.trim();
  return email ? <TextLink href={`mailto:${email}`}>{email}</TextLink> : <span>the DATUM team through the address we will publish here</span>;
}

/** Links between the three pages, at the foot of each. */
export function LegalLinks({ current }: { current: "privacy" | "terms" | "credits" }) {
  const items = [
    { key: "privacy", href: "/privacy", label: "Privacy" },
    { key: "terms", href: "/terms", label: "Terms" },
    { key: "credits", href: "/credits", label: "Data & credits" },
  ] as const;
  return (
    <nav aria-label="Legal" className="flex flex-wrap gap-x-6 pt-6 text-[13px]">
      {items.map((i) =>
        i.key === current ? (
          <span key={i.key} aria-current="page" className="inline-flex h-11 items-center font-bold text-ink">
            {i.label}
          </span>
        ) : (
          <Link key={i.key} href={i.href} className="inline-flex h-11 items-center text-ink-2 underline underline-offset-2 hover:text-ink">
            {i.label}
          </Link>
        ),
      )}
    </nav>
  );
}
