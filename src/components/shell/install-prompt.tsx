"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const KEY = "datum-install-dismissed";

/** Offers "Install app" where the browser supports it, and Add to Home Screen guidance on iOS. */
export function InstallPrompt() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    const dismissed = localStorage.getItem(KEY);
    if (standalone || (dismissed && Date.now() - Number(dismissed) < 14 * 86_400_000)) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
      setHidden(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
    if (isIos) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIos(true);
      setHidden(false);
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (hidden) return null;
  const dismiss = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <div className="mx-auto mt-4 flex w-full max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-10">
      <div className="flex w-full items-center gap-3 rounded-xs border border-line bg-surface px-4 py-3 shadow-[var(--shadow-raise)]">
        <Download className="size-5 shrink-0 text-signal" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-ink-2">
          {ios ? (
            <>Install DATUM: tap Share, then <span className="font-semibold text-ink">Add to Home Screen</span>. It opens full-screen and keeps working on weak gym signal.</>
          ) : (
            <>Install DATUM for a full-screen app that keeps working on weak gym signal.</>
          )}
        </p>
        {evt ? (
          <Button
            variant="primary"
            size="sm"
            onClick={async () => {
              await evt.prompt();
              await evt.userChoice;
              setEvt(null);
              setHidden(true);
            }}
          >
            Install
          </Button>
        ) : null}
        <button type="button" onClick={dismiss} aria-label="Dismiss install suggestion" className="inline-flex size-9 items-center justify-center rounded-xs text-ink-3 hover:bg-surface-3 hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
