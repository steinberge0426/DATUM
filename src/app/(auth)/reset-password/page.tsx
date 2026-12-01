import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ResetForm } from "../forms";

export const metadata: Metadata = { title: "Choose a new password" };

async function Body({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <p className="text-[14px] leading-relaxed text-ink-2">
        This reset link is incomplete.{" "}
        <Link className="font-bold text-signal-soft hover:underline" href="/forgot-password">
          Request a new link
        </Link>
        .
      </p>
    );
  }
  return <ResetForm token={token} />;
}

export default function ResetPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <div className="flex flex-1 flex-col lg:justify-center">
      <header>
        <h1 className="text-display text-[56px] text-ink">
          New
          <br />
          password
        </h1>
      </header>
      <div className="mt-7">
        <Suspense>
          <Body searchParams={searchParams as Promise<{ token?: string }>} />
        </Suspense>
      </div>
    </div>
  );
}
