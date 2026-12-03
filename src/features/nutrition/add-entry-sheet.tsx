"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, ScanBarcode, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { Segmented } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { COMMON_FOODS_CREDIT, commonMacros, commonServingLabel, displayServing, GRAMS_UNIT, gramsForLabel } from "@/domain/common-foods";
import { LIMITS, scaleMacros, type Macros } from "@/domain/nutrition";
import { formatNumber } from "@/domain/units";
import type { FoodCandidate } from "@/server/services/food-sources";
import { addFoodEntryAction, quickAddEntryAction, searchFoodsAction } from "@/app/(app)/nutrition/actions";
import { fmtKcal, macroSentence } from "./format";
import { MacroTotals } from "./macro-totals";
import { parseServings, ServingsInput } from "./servings-input";

export type MealTarget = { date: string; mealName: string; mealId: string | null };

export type AddTab = "saved" | "quick";
type Tab = AddTab;

export function AddEntrySheet({ target, onClose, initialTab = "saved" }: { target: MealTarget | null; onClose: () => void; initialTab?: AddTab }) {
  return (
    <Sheet open={!!target} onClose={onClose} title={target ? `Add to ${target.mealName}` : "Add food"} size="lg">
      {target ? <AddEntryBody key={`${target.date}:${target.mealName}`} target={target} onDone={onClose} initialTab={initialTab} /> : null}
    </Sheet>
  );
}

/** The scan screen for this meal: /nutrition/scan?date&meal&mealId. */
export function scanHref(target: MealTarget) {
  const q = new URLSearchParams({ date: target.date, meal: target.mealName });
  if (target.mealId) q.set("mealId", target.mealId);
  return `/nutrition/scan?${q.toString()}`;
}

function AddEntryBody({ target, onDone, initialTab }: { target: MealTarget; onDone: () => void; initialTab: AddTab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [prefillName, setPrefillName] = useState("");
  return (
    <div>
      {/* Packaged food: the camera reads the label (design: the Scan board). */}
      <Link href={scanHref(target)} onClick={onDone} className="mb-4 grid h-14 w-full grid-cols-[40px_minmax(0,1fr)_20px] items-center gap-3 rounded-soft border border-line bg-surface pl-2 pr-3.5 transition-colors hover:border-line-strong">
        <span className="inline-flex size-10 items-center justify-center rounded-soft border border-tile-line bg-surface-2 text-signal-strong">
          <ScanBarcode className="size-5" strokeWidth={1.8} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-bold leading-[1.2] text-ink">Scan a barcode</span>
          <span className="mt-0.5 block text-[11px] font-medium text-ink-3">Packaged food, from its label</span>
        </span>
        <ChevronRight className="size-5 text-ink-3" aria-hidden />
      </Link>
      <Segmented<Tab>
        label="How to add"
        value={tab}
        onChange={setTab}
        options={[
          { value: "saved", label: "Foods" },
          { value: "quick", label: "Quick add" },
        ]}
        className="mb-4 w-full [&>button]:flex-1"
      />
      {tab === "saved" ? (
        <SavedFoods
          target={target}
          onDone={onDone}
          onQuickAdd={(name) => {
            setPrefillName(name);
            setTab("quick");
          }}
        />
      ) : (
        <QuickAdd target={target} onDone={onDone} initialName={prefillName} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Foods: your foods first, then common foods                          */
/* ------------------------------------------------------------------ */

type Recent = NonNullable<FoodCandidate["recent"]>;

/** The grams one serving label stands for on a common food candidate. */
const commonGrams = (f: FoodCandidate, label: string) => (f.servings ? gramsForLabel({ servings: f.servings }, label) : null);

/**
 * The portion logged last time, with its totals, when it can still be logged the same way:
 * a common food's portion it still offers, or a saved food's own serving.
 */
function lastPortion(f: FoodCandidate): { recent: Recent; totals: Macros } | null {
  const r = f.recent;
  if (!r) return null;
  if (f.sourceId === "common") {
    const grams = r.servingLabel && f.per100 ? commonGrams(f, r.servingLabel) : null;
    return grams != null ? { recent: r, totals: commonMacros({ per100: f.per100! }, grams, r.servings) } : null;
  }
  if (r.servingLabel == null || r.servingLabel === f.servingLabel) return { recent: r, totals: scaleMacros(f, r.servings) };
  return null;
}

function FoodRow({ f, onPick }: { f: FoodCandidate; onPick: () => void }) {
  const last = lastPortion(f);
  const totals = last?.totals ?? f;
  const lastLabel = last ? (last.recent.servingLabel ?? f.servingLabel) : null;
  // "Last: 3 large" rather than "1 × 3 large" when one serving was logged.
  const portion = last ? `Last: ${last.recent.servings === 1 && lastLabel !== GRAMS_UNIT ? lastLabel : displayServing(last.recent.servings, lastLabel)}` : f.servingLabel;
  return (
    <li>
      <button type="button" onClick={onPick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{f.name}</span>
          <span className="block truncate text-[12px] font-medium text-ink-2 tnum">
            {f.brand ? `${f.brand} · ` : ""}
            {portion} · {macroSentence(totals)}
          </span>
        </span>
        <span className="shrink-0 font-semicondensed text-[18px] font-black tnum text-ink">{fmtKcal(totals.calories)}</span>
        <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
      </button>
    </li>
  );
}

/** One group of results: a column-head row (group name, kcal) over the rows. */
function FoodGroup({ id, title, foods, onPick }: { id: string; title: string; foods: FoodCandidate[]; onPick: (f: FoodCandidate) => void }) {
  if (!foods.length) return null;
  return (
    <section aria-labelledby={id} className="mt-3 overflow-hidden rounded-soft border border-line">
      <div className="flex h-9 items-center gap-3 border-b border-line bg-surface-2 pl-4 pr-11 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2">
        <h3 id={id} className="flex-1">
          {title}
        </h3>
        <span aria-hidden>kcal</span>
      </div>
      <ul className="divide-y divide-line">
        {foods.map((f) => (
          <FoodRow key={`${f.sourceId}:${f.ref}`} f={f} onPick={() => onPick(f)} />
        ))}
      </ul>
    </section>
  );
}

function SavedFoods({ target, onDone, onQuickAdd }: { target: MealTarget; onDone: () => void; onQuickAdd: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodCandidate[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FoodCandidate | null>(null);
  const [searching, startSearch] = useTransition();
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    const t = window.setTimeout(
      () => {
        startSearch(async () => {
          const res = await searchFoodsAction(query);
          if (mine !== seq.current) return;
          if (res.ok) {
            setResults(res.data ?? []);
            setSearchError(null);
          } else {
            setSearchError(res.error);
          }
        });
      },
      query ? 200 : 0,
    );
    return () => window.clearTimeout(t);
  }, [query]);

  if (selected) {
    return selected.sourceId === "common" ? (
      <CommonFoodDetail food={selected} target={target} onBack={() => setSelected(null)} onDone={onDone} />
    ) : (
      <FoodDetail food={selected} target={target} onBack={() => setSelected(null)} onDone={onDone} />
    );
  }

  const trimmed = query.trim();
  const yours = results?.filter((f) => f.group !== "common") ?? [];
  const common = results?.filter((f) => f.group === "common") ?? [];
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <Input
          type="search"
          aria-label="Search foods"
          placeholder="Search foods, like eggs or chicken breast"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={80}
          className="pl-10"
          autoComplete="off"
        />
      </div>
      <p className="mt-2 text-[12px] font-medium text-ink-3" aria-live="polite">
        {searching ? "Searching…" : results ? (trimmed ? `${results.length} ${results.length === 1 ? "match" : "matches"}` : yours.length ? "Most logged first" : null) : null}
      </p>

      {searchError ? (
        <div className="mt-3">
          <FormError message={searchError} />
        </div>
      ) : null}

      <FoodGroup id="foods-yours" title="Your foods" foods={yours} onPick={setSelected} />
      <FoodGroup id="foods-common" title="Common foods" foods={common} onPick={setSelected} />

      {results && results.length === 0 && !searching ? (
        <div className="mt-3 rounded-soft border border-line px-4 py-4">
          <p className="text-[15px] font-extrabold text-ink">{trimmed ? `No foods match “${trimmed}”` : "No foods of yours yet"}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">
            {trimmed
              ? "Use quick add to log it, and tick “Save as a food” to find it here next time."
              : "Type a food to find it among about 250 common foods, or use quick add for anything else."}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => onQuickAdd(trimmed)}>
            Quick add{trimmed ? ` “${trimmed}”` : ""}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function BackToFoods({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-soft px-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:bg-surface-3 hover:text-ink">
      <ChevronLeft className="size-4" aria-hidden />
      Back to foods
    </button>
  );
}

function FoodDetail({ food, target, onBack, onDone }: { food: FoodCandidate; target: MealTarget; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  // Opens on the amount logged last time when it was in this food's own serving.
  const [servings, setServings] = useState(() => String(lastPortion(food)?.recent.servings ?? 1));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const n = parseServings(servings);
  const totals = scaleMacros(food, n ?? 0);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (n == null) {
      setError(`Enter between ${LIMITS.servings.min} and ${LIMITS.servings.max} servings.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await addFoodEntryAction({ ...target, sourceId: food.sourceId, ref: food.ref, servings: n });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Added" });
      onDone();
    });
  }

  return (
    <form onSubmit={submit} noValidate>
      <BackToFoods onBack={onBack} />
      <h3 className="text-display text-[28px] text-ink">{food.name}</h3>
      <p className="mt-2 text-[12px] font-semibold text-ink-2 tnum">
        {food.brand ? `${food.brand} · ` : ""}
        {fmtKcal(food.calories)} kcal per {food.servingLabel}
      </p>

      <div className="mt-5">
        <ServingsInput id="add-servings" value={servings} onChange={setServings} servingLabel={food.servingLabel} />
      </div>

      <div className="mt-5">
        <MacroTotals totals={totals} />
      </div>

      {error ? (
        <div className="mt-4">
          <FormError message={error} />
        </div>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="mt-5 w-full" disabled={pending || n == null}>
        {pending ? "Adding…" : `Add to ${target.mealName}`}
      </Button>
    </form>
  );
}

const GRAMS_MIN = Math.round(LIMITS.servings.min * 100);
const GRAMS_MAX = Math.round(LIMITS.servings.max * 100);

/** A built-in common food: pick a portion (its servings or grams) and an amount. */
function CommonFoodDetail({ food, target, onBack, onDone }: { food: FoodCandidate; target: MealTarget; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const servingsList = food.servings ?? [];
  const per100 = food.per100 ?? { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  const last = lastPortion(food);
  // Opens on the portion logged last time, otherwise the food's first serving.
  const [unit, setUnit] = useState(() => last?.recent.servingLabel ?? food.servingLabel);
  const [amount, setAmount] = useState(() => (last ? String(last.recent.servingLabel === GRAMS_UNIT ? Math.round(last.recent.servings * 1000) / 10 : last.recent.servings) : "1"));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byGrams = unit === GRAMS_UNIT;
  const grams = Number(amount);
  const gramsOk = amount.trim() !== "" && Number.isFinite(grams) && grams >= GRAMS_MIN && grams <= GRAMS_MAX;
  const n = byGrams ? (gramsOk ? grams / 100 : null) : parseServings(amount);
  const unitGrams = byGrams ? 100 : (commonGrams(food, unit) ?? 0);
  const totals = commonMacros({ per100 }, unitGrams, n ?? 0);

  function pickUnit(next: string) {
    setUnit(next);
    setAmount(next === GRAMS_UNIT ? "100" : "1");
    setError(null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (n == null) {
      setError(byGrams ? `Enter between ${GRAMS_MIN} and ${formatNumber(GRAMS_MAX)} g.` : `Enter between ${LIMITS.servings.min} and ${LIMITS.servings.max} servings.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await addFoodEntryAction({ ...target, sourceId: "common", ref: food.ref, unit, servings: n });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Added" });
      onDone();
    });
  }

  return (
    <form onSubmit={submit} noValidate>
      <BackToFoods onBack={onBack} />
      <h3 className="text-display text-[28px] text-ink">{food.name}</h3>
      <p className="mt-2 text-[12px] font-semibold text-ink-2 tnum">{fmtKcal(per100.calories)} kcal per 100 g</p>

      <div className="mt-5">
        <Field label="Portion" htmlFor="common-unit">
          <Select id="common-unit" value={unit} onChange={(e) => pickUnit(e.target.value)}>
            {servingsList.map((s) => {
              const label = commonServingLabel(s);
              return (
                <option key={label} value={label}>
                  {label}
                </option>
              );
            })}
            <option value={GRAMS_UNIT}>Grams</option>
          </Select>
        </Field>
      </div>

      <div className="mt-4">
        {byGrams ? (
          <Field label="Amount in grams" htmlFor="common-grams">
            <div className="w-32">
              <Input
                id="common-grams"
                type="number"
                inputMode="decimal"
                min={GRAMS_MIN}
                max={GRAMS_MAX}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="text-center font-semicondensed font-black tnum"
                style={{ fontSize: 20 }}
                aria-invalid={!gramsOk ? true : undefined}
              />
            </div>
          </Field>
        ) : (
          <ServingsInput id="common-servings" value={amount} onChange={setAmount} />
        )}
      </div>

      <div className="mt-5">
        <MacroTotals totals={totals} />
      </div>

      {error ? (
        <div className="mt-4">
          <FormError message={error} />
        </div>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="mt-5 w-full" disabled={pending || n == null}>
        {pending ? "Adding…" : `Add to ${target.mealName}`}
      </Button>
      <p className="mt-3 text-center text-[11px] font-medium text-ink-3">{COMMON_FOODS_CREDIT}</p>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Quick add                                                           */
/* ------------------------------------------------------------------ */

function QuickAdd({ target, onDone, initialName }: { target: MealTarget; onDone: () => void; initialName: string }) {
  const toast = useToast();
  const [v, setV] = useState({ name: initialName, calories: "", proteinG: "", carbsG: "", fatG: "", servingLabel: "" });
  const [saveAsFood, setSaveAsFood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();

  const set = (k: keyof typeof v) => (e: ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await quickAddEntryAction({ ...target, ...v, saveAsFood, servingLabel: saveAsFood ? v.servingLabel : undefined });
      if (!res.ok) {
        setError(res.error);
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Added" });
      onDone();
    });
  }

  const err = (k: string) => fieldErrors[k];
  const describe = (k: string) => (fieldErrors[k] ? { "aria-invalid": true as const, "aria-describedby": `qa-${k}-error` } : {});

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <FormError message={error} />
      <Field label="Name" htmlFor="qa-name" error={err("name")}>
        <Input id="qa-name" value={v.name} onChange={set("name")} maxLength={LIMITS.nameMax} required autoComplete="off" placeholder="Chicken wrap" {...describe("name")} />
      </Field>
      <Field label="Calories (kcal)" htmlFor="qa-calories" error={err("calories")}>
        <Input id="qa-calories" type="number" inputMode="decimal" min={0} max={LIMITS.entryCalories.max} step="any" value={v.calories} onChange={set("calories")} required className="tnum" {...describe("calories")} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Protein (g)" htmlFor="qa-proteinG" error={err("proteinG")}>
          <Input id="qa-proteinG" type="number" inputMode="decimal" min={0} max={LIMITS.entryMacro.max} step="any" value={v.proteinG} onChange={set("proteinG")} className="tnum" {...describe("proteinG")} />
        </Field>
        <Field label="Carbs (g)" htmlFor="qa-carbsG" error={err("carbsG")}>
          <Input id="qa-carbsG" type="number" inputMode="decimal" min={0} max={LIMITS.entryMacro.max} step="any" value={v.carbsG} onChange={set("carbsG")} className="tnum" {...describe("carbsG")} />
        </Field>
        <Field label="Fat (g)" htmlFor="qa-fatG" error={err("fatG")}>
          <Input id="qa-fatG" type="number" inputMode="decimal" min={0} max={LIMITS.entryMacro.max} step="any" value={v.fatG} onChange={set("fatG")} className="tnum" {...describe("fatG")} />
        </Field>
      </div>
      <p className="text-[12px] font-medium text-ink-3">Leave a macro empty if you do not know it; it counts as 0 g.</p>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-soft text-[15px] font-bold text-ink">
        <input type="checkbox" checked={saveAsFood} onChange={(e) => setSaveAsFood(e.target.checked)} className="size-5 accent-[var(--color-signal)]" />
        Save as a food for next time
      </label>
      {saveAsFood ? (
        <Field label="Serving size" htmlFor="qa-servingLabel" error={err("servingLabel")} hint="For example 1 wrap or 250 g. The values above are for one serving.">
          <Input id="qa-servingLabel" value={v.servingLabel} onChange={set("servingLabel")} maxLength={LIMITS.servingLabelMax} placeholder="1 serving" autoComplete="off" {...describe("servingLabel")} />
        </Field>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? "Adding…" : `Add to ${target.mealName}`}
      </Button>
    </form>
  );
}
