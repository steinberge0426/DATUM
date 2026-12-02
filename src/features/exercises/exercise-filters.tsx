"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Input, Label, Select } from "@/components/ui/form";
import { cn } from "@/lib/cn";

type Filters = { q: string; muscle: string; equipment: string; source: string };

function toHref(f: Filters) {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.muscle) p.set("muscle", f.muscle);
  if (f.equipment) p.set("equipment", f.equipment);
  if (f.source) p.set("source", f.source);
  const s = p.toString();
  return s ? `/exercises?${s}` : "/exercises";
}

/** Search + filters for the exercise library. State lives in the URL so it survives reloads. */
export function ExerciseFilters({
  initial,
  muscles,
  equipment,
}: {
  initial: Filters;
  muscles: { value: string; label: string }[];
  equipment: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  function apply(next: Filters, debounce = false) {
    setF(next);
    if (timer.current) window.clearTimeout(timer.current);
    const go = () => start(() => router.replace(toHref(next), { scroll: false }));
    if (debounce) timer.current = window.setTimeout(go, 250);
    else go();
  }

  const active = !!(f.q || f.muscle || f.equipment || f.source);
  const chip = (on: boolean) =>
    cn(
      "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-soft border px-3 text-[11px] font-extrabold uppercase tracking-[0.06em] transition-colors",
      on ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
    );

  return (
    <form
      role="search"
      aria-label="Exercises"
      onSubmit={(e) => {
        e.preventDefault();
        apply(f);
      }}
      className="grid gap-3"
    >
      <div>
        <Label htmlFor="ex-q" className="sr-only">
          Search
        </Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2" aria-hidden />
          <Input
            id="ex-q"
            type="search"
            value={f.q}
            onChange={(e) => apply({ ...f, q: e.target.value }, true)}
            placeholder="Bench, squat, curl…"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={80}
            className={cn("h-14 pl-10.5 [&::-webkit-search-cancel-button]:appearance-none", pending && "opacity-80")}
          />
        </div>
      </div>

      <div role="group" aria-label="Equipment" className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
        <button type="button" aria-pressed={!f.equipment} onClick={() => apply({ ...f, equipment: "" })} className={chip(!f.equipment)}>
          All
        </button>
        {equipment.map((m) => (
          <button key={m.value} type="button" aria-pressed={f.equipment === m.value} onClick={() => apply({ ...f, equipment: m.value })} className={chip(f.equipment === m.value)}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:max-w-md">
        <div>
          <Label htmlFor="ex-muscle">Muscle</Label>
          <Select id="ex-muscle" value={f.muscle} onChange={(e) => apply({ ...f, muscle: e.target.value })} className="font-bold">
            <option value="">All muscles</option>
            {muscles.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="ex-source">Show</Label>
          <Select id="ex-source" value={f.source} onChange={(e) => apply({ ...f, source: e.target.value })} className="font-bold">
            <option value="">All exercises</option>
            <option value="mine">My custom exercises</option>
          </Select>
        </div>
      </div>

      <div className="flex min-h-6 items-center gap-3 text-label text-ink-3" aria-live="polite">
        {pending ? <span>Searching…</span> : null}
        {active && !pending ? (
          <button
            type="button"
            onClick={() => apply({ q: "", muscle: "", equipment: "", source: "" })}
            className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-soft px-2 text-label text-ink-2 hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        ) : null}
      </div>
    </form>
  );
}
