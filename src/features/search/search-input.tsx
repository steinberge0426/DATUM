"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

const DEBOUNCE_MS = 250;

const fieldClass =
  "h-14 w-full rounded-soft border border-line bg-surface pl-10.5 text-[16px] text-ink placeholder:text-ink-3 transition-[border-color,box-shadow] focus:border-signal focus:shadow-[0_0_0_3px_rgb(61_126_255/0.18)] focus:outline-none";

/** Search box that keeps ?q= in sync (debounced, replace so Back leaves search). */
export function SearchInput() {
  const router = useRouter();
  const params = useSearchParams();
  const urlQ = params.get("q") ?? "";
  const [value, setValue] = useState(urlQ);
  const [pending, startTransition] = useTransition();
  const timer = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastPushed = useRef(urlQ);

  // Follow external URL changes (Back/Forward, suggestion links).
  useEffect(() => {
    if (urlQ !== lastPushed.current) {
      lastPushed.current = urlQ;
      setValue(urlQ);
    }
  }, [urlQ]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function navigate(q: string) {
    window.clearTimeout(timer.current);
    const trimmed = q.trim();
    if (trimmed === lastPushed.current.trim()) return;
    lastPushed.current = trimmed;
    startTransition(() => {
      router.replace(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search", { scroll: false });
    });
  }

  return (
    <form
      role="search"
      action="/search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(value);
      }}
      className="relative flex-1"
    >
      <label htmlFor="global-search" className="sr-only">
        Search exercises, programs and workouts
      </label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2" aria-hidden />
      <input
        ref={inputRef}
        id="global-search"
        name="q"
        type="search"
        // Search is the only thing on this page; focusing it saves a tap.
        autoFocus
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={100}
        value={value}
        placeholder="Bench press, Foundation Strength, Upper A…"
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => navigate(v), DEBOUNCE_MS);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            setValue("");
            navigate("");
          }
        }}
        className={cn(fieldClass, "pr-24", "[&::-webkit-search-cancel-button]:appearance-none")}
      />
      <div className="absolute inset-y-0 right-1 flex items-center gap-1">
        {pending ? <Loader2 className="size-4 animate-spin text-ink-3" aria-label="Searching" /> : null}
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setValue("");
              navigate("");
              inputRef.current?.focus();
            }}
            className="inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-5" aria-hidden />
          </button>
        ) : null}
      </div>
    </form>
  );
}

export function SearchInputFallback() {
  return (
    <form role="search" action="/search" className="relative flex-1">
      <label htmlFor="global-search-fallback" className="sr-only">
        Search exercises, programs and workouts
      </label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2" aria-hidden />
      <input id="global-search-fallback" name="q" type="search" autoComplete="off" placeholder="Bench press, Foundation Strength, Upper A…" className={cn(fieldClass, "pr-3.5")} />
    </form>
  );
}
