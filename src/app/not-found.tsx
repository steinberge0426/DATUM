import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found" };

/**
 * The 404 in the product's own voice: before this file Next's unstyled default ("404 | This page
 * could not be found.") rendered inside the app chrome (QA V-35). Rendered by every `notFound()`
 * and by unmatched routes, signed in or out, so it carries its own wordmark and a way home.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[44px] pb-9 lg:justify-center lg:pt-8">
      <Logo className="h-[35px] self-start" />
      <p className="mt-12 text-eyebrow text-ink-2">Page not found</p>
      <h1 className="text-display mt-3.5 text-[64px] text-ink">
        Nothing
        <br />
        here
      </h1>
      <p className="mt-4 max-w-[32ch] text-[15px] leading-relaxed text-ink-2">The link may be old, or the workout, program or exercise it pointed at has been removed.</p>
      <div className="mt-8 flex flex-col gap-2">
        <Link href="/" className={buttonClass("primary", "xl", "w-full")}>
          Go to today
        </Link>
        <Link href="/history" className={buttonClass("secondary", "lg", "w-full")}>
          Open history
        </Link>
      </div>
    </main>
  );
}
