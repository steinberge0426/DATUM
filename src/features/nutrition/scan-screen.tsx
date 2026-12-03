"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Copy, Flashlight, FlashlightOff, Minus, PencilLine, Plus, Search } from "lucide-react";
import type { FoodCandidate } from "@/server/services/food-sources";
import { addBarcodeEntryAction, copyMealAction, lookupBarcodeAction } from "@/app/(app)/nutrition/actions";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Eyebrow, SectionHeading } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/nutrition";
import { macrosFor, servingOptions, type ServingUnit } from "@/domain/barcode";
import { fmtKcal, fmtServings } from "./format";
import { parseServings } from "./servings-input";
import { BarcodeScanner, type ScannerHandle, type ScannerState } from "./barcode-scanner";

/*
 * Scan a barcode (the Scan board): the camera card, a typed fallback, the found product as a soft
 * card with the serving size and number of servings as rows, ADD, and the other ways to add.
 */

export type ScanProps = {
  date: string;
  mealName: string;
  mealId: string | null;
  /** Where "Nutrition" and a finished add go. */
  back: string;
  /** A code to look up straight away (a retry, a link, the capture). */
  initialCode?: string | null;
  copyFrom: { fromDate: string; entries: number; calories: number; label: string } | null;
};

type Lookup = { status: "idle" } | { status: "looking"; code: string } | { status: "found"; food: FoodCandidate } | { status: "error"; code: string; message: string; reason?: string } | { status: "offline"; code: string };

const ROW = "grid h-[52px] w-full grid-cols-[minmax(0,1fr)_auto_20px] items-center gap-2.5 rounded-soft border border-line bg-surface-2 pl-3.5 pr-3 text-left";

export function ScanScreen({ date, mealName, mealId, back, initialCode, copyFrom }: ScanProps) {
  const router = useRouter();
  const toast = useToast();
  const [lookup, setLookup] = useState<Lookup>({ status: "idle" });
  const [typed, setTyped] = useState("");
  const [scanner, setScanner] = useState<ScannerState>("starting");
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const scannerRef = useRef<ScannerHandle>(null);
  const [, startTransition] = useTransition();
  const lastCode = useRef<string | null>(null);
  const lastAt = useRef(0);

  const find = useCallback(
    (raw: string, opts: { force?: boolean } = {}) => {
      const code = raw.replace(/\D/g, "");
      if (!code) return;
      // The camera sees the same label many times a second: one lookup per code per few seconds.
      if (!opts.force && code === lastCode.current && Date.now() - lastAt.current < 5000) return;
      lastCode.current = code;
      lastAt.current = Date.now();
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setLookup({ status: "offline", code });
        return;
      }
      setLookup({ status: "looking", code });
      startTransition(async () => {
        const res = await lookupBarcodeAction(code);
        if (lastCode.current !== code) return;
        if (res.ok && res.data) setLookup({ status: "found", food: res.data });
        else setLookup({ status: "error", code, message: res.ok ? "No product came back." : res.error, reason: res.ok ? undefined : res.reason });
      });
    },
    [],
  );

  // A code in the address (a retry link, the capture) is looked up on arrival.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialCode) find(initialCode);
  }, [initialCode, find]);

  // Offline: look the code up as soon as the connection is back.
  useEffect(() => {
    if (lookup.status !== "offline") return;
    const code = lookup.code;
    const again = () => find(code, { force: true });
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [lookup, find]);

  // The camera reads only while nothing is showing; "Try again" and "scan again" bring it back.
  const reading = lookup.status === "idle";
  const mealParam = `date=${encodeURIComponent(date)}&add=${encodeURIComponent(mealName)}`;
  const searchHref = `/nutrition?${mealParam}`;
  const typeHref = `/nutrition?${mealParam}&tab=quick`;

  function submitTyped(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read the field itself: a code typed before hydration is not in state yet.
    const raw = (e.currentTarget.elements.namedItem("code") as HTMLInputElement | null)?.value ?? typed;
    if (raw.replace(/\D/g, "").length < 8) {
      setLookup({ status: "error", code: raw, message: "Enter the 8, 12 or 13 digits printed under the barcode.", reason: "invalid" });
      return;
    }
    find(raw, { force: true });
  }

  return (
    <div className="mx-auto max-w-3xl pb-10">
      <header className="flex h-14 items-center justify-between border-b border-line px-5">
        <Link href={back} className="-ml-3 inline-flex h-11 items-center gap-1.5 rounded-soft pl-2 pr-3 text-meta font-bold text-ink-2 hover:text-ink">
          <ChevronLeft className="size-5" strokeWidth={1.8} aria-hidden />
          Nutrition
        </Link>
        {torch.available ? (
          <IconButton
            label={torch.on ? "Turn the torch off" : "Turn the torch on"}
            size="sm"
            framed
            className="-mr-1 bg-surface-2 text-ink-2"
            onClick={async () => {
              const on = await scannerRef.current?.toggleTorch();
              if (on != null) setTorch({ available: true, on });
            }}
          >
            {torch.on ? <FlashlightOff className="size-5" strokeWidth={1.8} /> : <Flashlight className="size-5" strokeWidth={1.8} />}
          </IconButton>
        ) : null}
      </header>

      <section aria-labelledby="scan-title" className="px-5 pt-[30px]">
        <Eyebrow>Add to {mealName}</Eyebrow>
        <h1 id="scan-title" className="mt-2.5 border-b border-line-faint pb-[22px] text-display text-[44px] text-ink">
          Scan a<br />barcode
        </h1>
      </section>

      <section aria-label="Camera" className="mt-[22px] px-5">
        <BarcodeScanner active={reading} onCode={find} onState={setScanner} onTorch={(available) => setTorch((t) => ({ ...t, available }))} handle={scannerRef} />
        <p className="mt-2.5 text-center text-meta text-ink-2">
          {scanner === "denied" || scanner === "unavailable" ? "Type the digits printed under the barcode." : scanner === "starting" ? "Starting the camera…" : "Hold the barcode inside the frame. It reads on its own."}
        </p>
        <form onSubmit={submitTyped} className="mt-3 flex gap-2" noValidate>
          <Input
            name="code"
            aria-label="Barcode number"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Barcode number"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            maxLength={20}
            className="h-12 tnum"
          />
          <Button type="submit" variant="secondary" size="lg" className="shrink-0 px-4" disabled={lookup.status === "looking"}>
            Look up
          </Button>
        </form>
      </section>

      {lookup.status === "looking" ? (
        <p className="mt-[18px] px-5 text-meta text-ink-2" aria-live="polite">
          Looking up {lookup.code}…
        </p>
      ) : null}

      {lookup.status === "offline" ? (
        <section aria-live="polite" className="mx-5 mt-[18px] rounded-soft border border-line bg-surface p-3.5">
          <p className="text-[15px] font-extrabold text-ink">You&apos;re offline.</p>
          <p className="mt-1 text-[13px] leading-[1.5] text-ink-2">
            Barcode {lookup.code} is noted. We&apos;ll look it up when you&apos;re back, or type the food in now.
          </p>
          <Button variant="secondary" size="lg" className="mt-3 w-full" onClick={() => router.push(typeHref)}>
            Type it in
          </Button>
        </section>
      ) : null}

      {lookup.status === "error" ? (
        <section role="alert" className="mx-5 mt-[18px] rounded-soft border border-line bg-surface p-3.5">
          <p className="text-[15px] font-extrabold text-ink">{lookup.reason === "not_found" ? "Not in the database yet" : lookup.reason === "invalid" ? "That is not a product barcode" : "Could not look that up"}</p>
          <p className="mt-1 text-[13px] leading-[1.5] text-ink-2">{lookup.message}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" size="lg" onClick={() => router.push(typeHref)}>
              Type it in
            </Button>
            <Button variant="secondary" size="lg" onClick={() => find(lookup.code, { force: true })}>
              Try again
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-1">
            <Button variant="quiet" size="md" onClick={() => setLookup({ status: "idle" })}>
              Scan another
            </Button>
          </div>
        </section>
      ) : null}

      {lookup.status === "found" ? <FoundCard food={lookup.food} date={date} mealName={mealName} mealId={mealId} back={back} searchHref={searchHref} onScanAgain={() => setLookup({ status: "idle" })} /> : null}

      <section aria-labelledby="ways-title" className="mt-[18px] px-5">
        <SectionHeading id="ways-title" title="Other ways to add" />
        <ul className="mt-2.5 flex flex-col gap-1.5">
          <WayRow href={searchHref} icon={<Search className="size-5" strokeWidth={1.8} />} name="Search by name" note="Your foods and common foods" />
          <WayRow href={typeHref} icon={<PencilLine className="size-5" strokeWidth={1.8} />} name="Type it in" note="Name, serving and macros" />
          {copyFrom ? (
            <WayRow
              icon={<Copy className="size-5" strokeWidth={1.8} />}
              name={`Copy from ${copyFrom.label}`}
              note={`${mealName} had ${copyFrom.entries} ${copyFrom.entries === 1 ? "item" : "items"}, ${fmtKcal(copyFrom.calories)} kcal`}
              onClick={() =>
                startTransition(async () => {
                  const res = await copyMealAction({ date, fromDate: copyFrom.fromDate, mealName, mealId });
                  if (!res.ok) {
                    toast.push({ tone: "bad", title: "Could not copy", body: res.error });
                    return;
                  }
                  toast.push({ tone: "ok", title: res.message ?? "Copied" });
                  router.push(back);
                })
              }
            />
          ) : null}
        </ul>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function FoundCard({
  food,
  date,
  mealName,
  mealId,
  back,
  searchHref,
  onScanAgain,
}: {
  food: FoodCandidate;
  date: string;
  mealName: string;
  mealId: string | null;
  back: string;
  searchHref: string;
  onScanAgain: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const options = servingOptions({ serving: food.productServing ?? null });
  const [unit, setUnit] = useState<ServingUnit>(options[0].unit);
  const [servings, setServings] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const option = options.find((o) => o.unit === unit) ?? options[0];
  const n = parseServings(servings);
  const totals = macrosFor(food, option.grams, n ?? 0);
  const pk = totals.proteinG * 4;
  const ck = totals.carbsG * 4;
  const fk = totals.fatG * 9;
  const tot = pk + ck + fk || 1;
  const amount = n === 1 ? option.label : `${fmtServings(n ?? 0)} × ${option.label}`;

  const bump = (dir: 1 | -1) => {
    const base = n ?? 1;
    const next = Math.min(LIMITS.servings.max, Math.max(0.5, Math.round((base + dir * 0.5) * 2) / 2));
    setServings(String(next));
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (n == null) {
      setError(`Enter between ${LIMITS.servings.min} and ${LIMITS.servings.max} servings.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await addBarcodeEntryAction({ date, mealName, mealId, foodId: food.foodId, unit, servings: n });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Added" });
      router.push(back);
    });
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby="found-title" className="mx-5 mt-[18px] overflow-hidden rounded-soft border border-line bg-surface">
      <div className="px-3.5 pt-3.5">
        {/* The Open Database License asks for visible credit wherever the data is shown. */}
        <p className="text-meta text-ink-2">
          {food.brand ? `${food.brand}, from ` : "From "}
          <a href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer" className="-my-3 inline-block py-3 underline underline-offset-2 hover:text-ink">
            Open Food Facts
          </a>
          {" ("}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer" className="-my-3 inline-block py-3 underline underline-offset-2 hover:text-ink">
            Open Database License
          </a>
          )
        </p>
        <h2 id="found-title" className="mt-1.5 text-[20px] font-extrabold leading-[1.2] text-ink">
          {food.name}
        </h2>
      </div>
      <div className="flex items-end justify-between gap-3 px-3.5 pt-3.5">
        <p className="text-figure text-[40px] text-ink">
          {fmtKcal(totals.calories)}
          <span className="text-[12px] font-semibold text-ink-2 font-expanded"> kcal</span>
        </p>
        <p className="pb-0.5 text-right text-meta text-ink-2">for {amount}</p>
      </div>
      <div role="img" aria-label={`Protein ${totals.proteinG} g, carbs ${totals.carbsG} g, fat ${totals.fatG} g`} className="mx-3.5 mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-[3px]">
        <span className="bg-macro-protein" style={{ width: `${(100 * pk) / tot}%` }} />
        <span className="bg-macro-carbs" style={{ width: `${(100 * ck) / tot}%` }} />
        <span className="bg-macro-fat" style={{ width: `${(100 * fk) / tot}%` }} />
      </div>
      <div aria-hidden className="mx-3.5 mt-2.5 grid grid-cols-3 gap-1.5 text-[14px] font-extrabold text-ink tnum">
        <span>
          <span className="block text-[10px] font-bold tracking-[0.06em] text-macro-protein">PROTEIN</span>
          <span className="mt-[3px] block">{totals.proteinG} g</span>
        </span>
        <span className="text-center">
          <span className="block text-[10px] font-bold tracking-[0.06em] text-macro-carbs">CARBS</span>
          <span className="mt-[3px] block">{totals.carbsG} g</span>
        </span>
        <span className="text-right">
          <span className="block text-[10px] font-bold tracking-[0.06em] text-macro-fat">FAT</span>
          <span className="mt-[3px] block">{totals.fatG} g</span>
        </span>
      </div>

      <div className="mx-3.5 mt-4 flex flex-col gap-1.5">
        {/* Serving size: the maker's serving when the record has one, else 100 g; tap to switch. */}
        <button
          type="button"
          className={ROW}
          onClick={() => setUnit(options[(options.findIndex((o) => o.unit === unit) + 1) % options.length].unit)}
          aria-label={`Serving size: ${option.label}${options.length > 1 ? ". Tap to switch." : ""}`}
          disabled={options.length < 2}
        >
          <span className="text-[13px] font-semibold text-iron-200">Serving size</span>
          <span className="text-[14px] font-extrabold text-ink tnum">{option.label}</span>
          <ChevronRight className={options.length > 1 ? "size-5 text-ink-3" : "size-5 text-transparent"} aria-hidden />
        </button>
        <div className={ROW.replace("pr-3", "pr-1.5")}>
          <label htmlFor="scan-servings" className="text-[13px] font-semibold text-iron-200">
            Number of servings
          </label>
          <span className="flex items-center gap-0.5">
            <IconButton label="Fewer servings" onClick={() => bump(-1)} disabled={(n ?? 1) <= 0.5}>
              <Minus className="size-4" />
            </IconButton>
            <input
              id="scan-servings"
              type="number"
              inputMode="decimal"
              min={LIMITS.servings.min}
              max={LIMITS.servings.max}
              step="any"
              value={servings}
              onChange={(e) => setServings(e.target.value)}
              className="h-11 w-14 rounded-soft bg-transparent text-center text-[14px] font-extrabold text-ink tnum outline-none focus-visible:bg-surface-3"
              aria-invalid={n == null ? true : undefined}
            />
            <IconButton label="More servings" onClick={() => bump(1)} disabled={(n ?? 1) >= LIMITS.servings.max}>
              <Plus className="size-4" />
            </IconButton>
          </span>
          <span aria-hidden />
        </div>
      </div>

      {error ? (
        <p role="alert" className="mx-3.5 mt-3 text-sm text-bad">
          {error}
        </p>
      ) : null}

      <div className="px-3.5 pb-3.5 pt-3">
        <Button type="submit" variant="primary" size="xl" className="h-14 w-full text-[18px]" disabled={pending || n == null}>
          {pending ? "Adding…" : "Add"}
        </Button>
        <p className="mt-2.5 text-center text-meta text-ink-2">
          Wrong product?{" "}
          <Link href={searchHref} className="-my-3.5 inline-block py-3.5 text-ink underline underline-offset-2">
            Search by name
          </Link>{" "}
          or{" "}
          <button type="button" onClick={onScanAgain} className="-my-3.5 inline-block py-3.5 text-ink underline underline-offset-2">
            scan again
          </button>
        </p>
      </div>
    </form>
  );
}

function WayRow({ href, onClick, icon, name, note }: { href?: string; onClick?: () => void; icon: React.ReactNode; name: string; note: string }) {
  const inner = (
    <>
      <span className="inline-flex size-10 items-center justify-center rounded-soft border border-tile-line bg-surface-2 text-signal-strong">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[14px] font-bold leading-[1.2] text-ink">{name}</span>
        <span className="mt-0.5 block text-[11px] font-medium text-ink-3">{note}</span>
      </span>
    </>
  );
  const cls = "grid h-14 w-full grid-cols-[40px_minmax(0,1fr)] items-center gap-3 rounded-soft border border-line bg-surface pl-2 pr-3.5 text-left transition-colors hover:border-line-strong";
  return (
    <li>
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      )}
    </li>
  );
}

export { fmtServings };
