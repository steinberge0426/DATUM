import type { Metadata } from "next";
import { Suspense } from "react";
import { X } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { VerifyEmailForm } from "../forms";

export const metadata: Metadata = { title: "Confirm email" };

/*
 * Rendering this page has no side effect: the token in the link is only consumed by the Confirm
 * button's Server Action (X-11), so a link scanner or mail-client preview cannot use it up.
 */
async function Body({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <div className="flex flex-col items-start gap-6">
        <span aria-hidden className="grid size-[72px] place-items-center rounded-soft border border-bad/40 bg-bad/8 text-bad">
          <X className="size-10" strokeWidth={3.2} />
        </span>
        <p role="status" className="max-w-[30ch] text-[17px] font-bold leading-snug text-bad">
          This confirmation link is incomplete.
        </p>
        <ButtonLink href="/" variant="primary" size="xl" className="mt-2 w-full">
          Back to DATUM
        </ButtonLink>
      </div>
    );
  }
  return <VerifyEmailForm token={token} />;
}

export default function VerifyPage({ searchParams }: PageProps<"/verify-email">) {
  return (
    <div className="flex flex-col">
      <h1 className="text-display text-[56px] text-ink">
        Confirm
        <br />
        email
      </h1>
      <div className="mt-7">
        <Suspense fallback={<p className="text-[14px] text-ink-2">Checking your link…</p>}>
          <Body searchParams={searchParams as Promise<{ token?: string }>} />
        </Suspense>
      </div>
    </div>
  );
}
