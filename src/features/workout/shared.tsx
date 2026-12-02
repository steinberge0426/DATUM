"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

/* Small pieces the workout-mode modules share: two-digit counters, a mounted clock, a fetch hook. */

/** "01", "06" — the boards count exercises and sets with two digits. */
export const pad2 = (n: number) => String(n).padStart(2, "0");

/** Current time, null until mounted so server and client render the same first frame. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** GET a JSON endpoint for a sheet; `url` null means "not yet". */
export function useFetched<T>(url: string | null) {
  const [state, setState] = useState<{ loading: boolean; data: T | null; error: string | null }>({ loading: !!url, data: null, error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url) return;
    const ctl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((s) => ({ ...s, loading: true, error: null }));
    void apiFetch<T>(url, { signal: ctl.signal }).then((r) => {
      if (ctl.signal.aborted) return;
      setState(r.ok ? { loading: false, data: r.data, error: null } : { loading: false, data: null, error: r.error });
    });
    return () => ctl.abort();
  }, [url, nonce]);
  return { ...state, retry: () => setNonce((n) => n + 1) };
}

export function LoadState({ loading, error, retry }: { loading: boolean; error: string | null; retry: () => void }) {
  if (loading)
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-ink-2">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </p>
    );
  if (error)
    return (
      <div className="py-6">
        <p className="text-sm text-bad">{error}</p>
        <Button className="mt-3" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  return null;
}
