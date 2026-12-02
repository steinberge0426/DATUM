import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/dal";
import { ButtonLink } from "@/components/ui/button";
import { LoginForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

async function LoginWithNext({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <LoginForm next={next} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="flex flex-1 flex-col lg:justify-center">
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <header>
        <h1 className="text-display text-[56px] text-ink">Sign in</h1>
      </header>
      <div className="mt-7 pb-8">
        <Suspense fallback={<LoginForm />}>
          <LoginWithNext searchParams={searchParams as Promise<{ next?: string }>} />
        </Suspense>
      </div>
      {process.env.NODE_ENV !== "production" ? (
        <p className="mb-8 mt-6 rounded-soft border border-dashed border-line-strong px-3.5 py-3 text-[12px] leading-relaxed text-ink-3">
          Development: demo and admin credentials are in <code>.env.local</code> (DEMO_EMAIL / DEMO_PASSWORD) after running <code>npm run db:seed</code>.
        </p>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-4 border-t border-line pt-[20px] lg:mt-10">
        <span className="text-[13px] text-ink-2">New to DATUM?</span>
        <ButtonLink href="/signup" variant="secondary" className="border-chalk hover:border-chalk">
          Create account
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
