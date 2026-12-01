import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/dal";
import { ButtonLink } from "@/components/ui/button";
import { SignupForm } from "../forms";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <div className="flex flex-1 flex-col lg:justify-center">
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <header>
        <h1 className="text-display text-[56px] text-ink">
          Create
          <br />
          account
        </h1>
        <p className="mt-3.5 max-w-[32ch] text-[14px] leading-relaxed text-ink-2">Three fields, then a few questions so your first session is right.</p>
      </header>
      <div className="mt-7 pb-8">
        <SignupForm />
      </div>
      <div className="mt-auto flex items-center justify-between gap-4 border-t border-line pt-[20px] lg:mt-10">
        <span className="text-[13px] text-ink-2">Already training with us?</span>
        <ButtonLink href="/login" variant="secondary" className="border-chalk hover:border-chalk">
          Sign in
        </ButtonLink>
      </div>
    </div>
  );
}

/** Already signed in with a valid session: go straight to the app. */
async function RedirectIfSignedIn() {
  if (await getCurrentUser()) redirect("/");
  return null;
}
