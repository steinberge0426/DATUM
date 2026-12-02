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
      <header className="border-b border-line-faint pb-[22px]">
        <h1 className="text-display text-[64px] text-ink">Sign in</h1>
      </header>
      <div className="mt-6">
        <Suspense fallback={<LoginForm />}>
          <LoginWithNext searchParams={searchParams as Promise<{ next?: string }>} />
        </Suspense>
      </div>
      {process.env.NODE_ENV !== "production" ? (
        <p className="mt-6 text-meta text-ink-3">
          Development: demo and admin credentials are in <code>.env.local</code> (DEMO_EMAIL / DEMO_PASSWORD) after <code>npm run db:seed</code>.
        </p>
      ) : null}
      <footer className="mt-auto flex items-center justify-between gap-4 border-t border-line pt-5 lg:mt-10">
        <span className="text-[13px] text-iron-200">New to DATUM?</span>
        <ButtonLink href="/signup" variant="chalk" size="lg" className="tracking-[0.06em]">
          Create account
        </ButtonLink>
      </footer>
    </div>
  );
}

/** Already signed in with a valid session: go straight to the app. */
async function RedirectIfSignedIn() {
  if (await getCurrentUser()) redirect("/");
  return null;
}
