"use client";

import { useEffect } from "react";

/** Registers the service worker (production builds, or dev with NEXT_PUBLIC_SW_DEV=1). */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const enabled = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_SW_DEV === "1";
    if (!enabled) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Registration failure only disables offline caching; the app keeps working.
    });
  }, []);
  return null;
}
