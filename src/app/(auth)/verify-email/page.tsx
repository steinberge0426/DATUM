import type { Metadata } from "next";
import { Suspense } from "react";
import { Check, X } from "lucide-react";
import { AuthError, verifyEmail } from "@/server/services/auth-service";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Confirm email" };

async function Result({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  let ok = false;
  let message = "This confirmation link is incomplete.";
  if (token) {
    try {
      await verifyEmail(token);
      ok = true;
      message = "Your email is confirmed.";
    } catch (e) {
      if (!(e instanceof AuthError)) throw e;
      message = e.message;
    }
  }
  return (
    <div className="flex flex-col items-start gap-6">
      <span
        aria-hidden
        className={ok ? "grid size-[72px] place-items-center rounded-soft bg-signal text-signal-ink shadow-cta" : "grid size-[72px] place-items-center rounded-soft border border-bad/40 bg-bad/8 text-bad"}
      >
        {ok ? <Check className="size-10" strokeWidth={3.2} /> : <X className="size-10" strokeWidth={3.2} />}
      </span>
      <p role="status" className={ok ? "max-w-[30ch] text-[17px] font-bold leading-snug text-ink" : "max-w-[30ch] text-[17px] font-bold leading-snug text-bad"}>
        {message}
      </p>
      <ButtonLink href="/" variant="primary" size="xl" className="mt-2 w-full">
        {ok ? "Continue to DATUM" : "Back to DATUM"}
      </ButtonLink>
    </div>
  );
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
          <Result searchParams={searchParams as Promise<{ token?: string }>} />
        </Suspense>
      </div>
    </div>
  );
}
