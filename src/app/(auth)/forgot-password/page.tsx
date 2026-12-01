import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <div className="flex flex-1 flex-col lg:justify-center">
      <header>
        <Link href="/login" className="-ml-1 inline-flex h-11 items-center gap-1.5 px-1 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:text-signal-soft">
          <ArrowLeft className="size-4" aria-hidden />
          Sign in
        </Link>
        <h1 className="text-display mt-5 text-[56px] text-ink">
          Reset
          <br />
          password
        </h1>
        <p className="mt-3.5 max-w-[32ch] text-[14px] leading-relaxed text-ink-2">Enter your account email. We will send a link to choose a new password. It expires in an hour.</p>
      </header>
      <div className="mt-7">
        <ForgotForm />
      </div>
    </div>
  );
}
