"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Copy, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/nutrition";
import type { MealView, NutritionEntryView } from "@/server/services/nutrition";
import { addMealAction, copyMealAction, deleteMealAction } from "@/app/(app)/nutrition/actions";
import { AddEntrySheet, type MealTarget } from "./add-entry-sheet";
import { EditEntrySheet } from "./edit-entry-sheet";
import { fmtKcal, fmtServings, macroLabel, macroLine } from "./format";

type Props = {
  date: string;
  isToday: boolean;
  /** "yesterday" or a short date ("Nov 29"), for the copy button. */
  previousLabel: string;
  meals: MealView[];
  unassigned: NutritionEntryView[];
  entryCount: number;
};

export function MealLog({ date, isToday, previousLabel, meals, unassigned, entryCount }: Props) {
  const [addTarget, setAddTarget] = useState<MealTarget | null>(null);
  const [editing, setEditing] = useState<{ entry: NutritionEntryView; mealName: string } | null>(null);
  const [addingMeal, setAddingMeal] = useState(false);

  const openAdd = (m: { id: string | null; name: string }) => setAddTarget({ date, mealName: m.name, mealId: m.id });

  return (
    <section aria-labelledby="meals-title">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="meals-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          Meals
        </h2>
        <Button variant="quiet" className="-mr-3" icon={<Plus className="size-4" />} onClick={() => setAddingMeal(true)}>
          Add meal
        </Button>
      </div>

      {entryCount === 0 ? (
        <EmptyState
          className="mb-6"
          icon={<UtensilsCrossed className="size-6" />}
          title={isToday ? "No meals logged today" : "Nothing logged on this day"}
          body="Add your first food to any meal below. Saved foods take two taps; quick add covers everything else."
          action={
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openAdd(meals[0] ?? { id: null, name: "Breakfast" })}>
              Add food to {meals[0]?.name ?? "Breakfast"}
            </Button>
          }
        />
      ) : null}

      <ul className="border-t border-line">
        {meals.map((m) => (
          <li key={m.key} className="border-b border-line">
            <MealCard
              meal={m}
              date={date}
              previousLabel={previousLabel}
              onAdd={() => openAdd(m)}
              onEdit={(entry) => setEditing({ entry, mealName: m.name })}
            />
          </li>
        ))}
        {unassigned.length ? (
          <li className="border-b border-line">
            <section aria-label="Other entries">
              <div className="pb-2.5 pt-[18px]">
                <h3 className="text-[13px] font-extrabold uppercase tracking-[0.1em] text-ink">Other entries</h3>
                <p className="mt-0.5 text-[12px] font-medium text-ink-2">Logged without a meal</p>
              </div>
              <EntryList entries={unassigned} onEdit={(entry) => setEditing({ entry, mealName: "Other entries" })} />
            </section>
          </li>
        ) : null}
      </ul>

      <AddEntrySheet target={addTarget} onClose={() => setAddTarget(null)} />
      <EditEntrySheet entry={editing?.entry ?? null} mealName={editing?.mealName ?? ""} onClose={() => setEditing(null)} />
      <AddMealSheet open={addingMeal} date={date} onClose={() => setAddingMeal(false)} />
    </section>
  );
}

/* ------------------------------------------------------------------ */

function MealCard({
  meal,
  date,
  previousLabel,
  onAdd,
  onEdit,
}: {
  meal: MealView;
  date: string;
  previousLabel: string;
  onAdd: () => void;
  onEdit: (e: NutritionEntryView) => void;
}) {
  const toast = useToast();
  const [copying, startCopy] = useTransition();
  const [removing, startRemove] = useTransition();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const empty = meal.entries.length === 0;

  function copy() {
    if (!meal.copyFrom) return;
    const from = meal.copyFrom.date;
    startCopy(async () => {
      const res = await copyMealAction({ date, fromDate: from, mealName: meal.name, mealId: meal.id });
      toast.push(res.ok ? { tone: "ok", title: res.message ?? "Copied" } : { tone: "bad", title: "Could not copy the meal", body: res.error });
    });
  }

  function remove() {
    if (!meal.id) return;
    const mealId = meal.id;
    startRemove(async () => {
      const res = await deleteMealAction({ mealId });
      setConfirmRemove(false);
      toast.push(res.ok ? { title: res.message ?? "Removed" } : { tone: "bad", title: "Could not remove the meal", body: res.error });
    });
  }

  return (
    <section aria-label={meal.name}>
      <div className="flex items-center gap-3 pb-2.5 pt-[18px]">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-extrabold uppercase tracking-[0.1em] text-ink">
            {meal.name}
            {empty ? null : (
              <span className="font-semibold normal-case tracking-normal text-ink-2 tnum">
                {" "}
                · {fmtKcal(meal.totals.calories)} kcal
              </span>
            )}
          </h3>
          {empty ? null : (
            <p className="mt-0.5 text-[12px] font-medium text-ink-2 tnum" aria-label={`Meal total: ${macroLabel(meal.totals)}`}>
              {macroLine(meal.totals)}
            </p>
          )}
        </div>
        <Button variant="secondary" className="shrink-0" icon={<Plus className="size-4" />} onClick={onAdd} aria-label={`Add food to ${meal.name}`}>
          Add
        </Button>
      </div>

      {empty ? <p className="pb-3 text-[13px] text-ink-2">Nothing logged yet.</p> : <EntryList entries={meal.entries} onEdit={onEdit} />}

      {empty && meal.copyFrom ? (
        <div className="pb-2">
          {/* Not <Button>: the label must wrap on narrow screens, and Button is single-line. */}
          <button
            type="button"
            onClick={copy}
            disabled={copying}
            className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-soft px-2 py-2 text-left text-[12px] font-extrabold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-45"
          >
            <Copy className="size-4 shrink-0" aria-hidden />
            <span className="tnum">
              {copying
                ? "Copying…"
                : `Copy from ${previousLabel} · ${meal.copyFrom.entries} ${meal.copyFrom.entries === 1 ? "item" : "items"}, ${fmtKcal(meal.copyFrom.calories)} kcal`}
            </span>
          </button>
        </div>
      ) : null}

      {!meal.isDefault && meal.id ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pb-2.5 pt-1">
          {confirmRemove ? (
            <>
              <span className="mr-auto text-[13px] text-ink-2">
                Remove {meal.name}
                {meal.entries.length ? ` and its ${meal.entries.length} ${meal.entries.length === 1 ? "entry" : "entries"}` : ""}?
              </span>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)} disabled={removing}>
                Keep
              </Button>
              <Button variant="danger" onClick={remove} disabled={removing}>
                {removing ? "Removing…" : "Remove meal"}
              </Button>
            </>
          ) : (
            <Button variant="quiet" className="-mr-3" icon={<Trash2 className="size-4" />} onClick={() => setConfirmRemove(true)}>
              Remove meal
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function EntryList({ entries, onEdit }: { entries: NutritionEntryView[]; onEdit: (e: NutritionEntryView) => void }) {
  return (
    <ul className="pb-3">
      {entries.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            onClick={() => onEdit(e)}
            className="-mx-2 grid min-h-14 w-[calc(100%+16px)] grid-cols-[1fr_auto] items-center gap-3 rounded-soft px-2 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
            aria-label={`${e.name}, ${fmtServings(e.servings)} ${e.servings === 1 ? "serving" : "servings"}, ${macroLabel(e)}. Edit`}
          >
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold text-ink">{e.name}</span>
              <span className="mt-0.5 block truncate text-[12px] font-medium text-ink-2 tnum">
                {fmtServings(e.servings)} × {e.servingLabel ?? "serving"} · {macroLine(e)}
              </span>
            </span>
            <span className="shrink-0 font-semicondensed text-[20px] font-black leading-none tnum text-ink">{fmtKcal(e.calories)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */

function AddMealSheet({ open, date, onClose }: { open: boolean; date: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Add a meal" description="For anything beyond breakfast, lunch, dinner and snacks, such as a pre-workout meal.">
      {open ? <AddMealForm date={date} onDone={onClose} /> : null}
    </Sheet>
  );
}

function AddMealForm({ date, onDone }: { date: string; onDone: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await addMealAction({ date, name });
      if (!res.ok) {
        setError(res.fieldErrors?.name?.[0] ?? res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Meal added" });
      onDone();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Meal name" htmlFor="meal-name" error={error}>
        <Input
          id="meal-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.mealNameMax}
          placeholder="Pre-workout"
          autoComplete="off"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "meal-name-error" : undefined}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending || !name.trim()}>
          {pending ? "Adding…" : "Add meal"}
        </Button>
      </div>
    </form>
  );
}
