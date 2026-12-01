"use client";

import { useOffline } from "next/offline";
import { WifiOff } from "lucide-react";

export function OfflineBanner() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-warn/30 bg-warn/10 px-4 py-2 text-sm text-warn">
      <WifiOff className="size-4" aria-hidden />
      You are offline. Logged sets are kept on this device and sync when you reconnect.
    </div>
  );
}
