import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/shell/logo";
import { RetryButton } from "./retry";

export const metadata: Metadata = { title: "Offline" };

/** Served by the service worker when a page is not cached and the network is down. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[44px] pb-9 lg:justify-center lg:pt-8">
      <Logo className="h-[35px] self-start" />
      <span role="status" className="mt-12 inline-flex w-fit items-center gap-2 rounded-soft border border-warn/45 bg-warn/8 px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-warn">
        <WifiOff className="size-3.5" aria-hidden /> Offline
      </span>
      <h1 className="text-display mt-5 text-[64px]">
        No
        <br />
        connection
      </h1>
      <p className="mt-4 max-w-[32ch] text-[15px] leading-relaxed text-ink-2">
        This page isn&apos;t saved on your phone yet. A workout you already opened keeps working offline, and every logged set syncs when the signal returns.
      </p>
      <RetryButton />
    </main>
  );
}
