"use client";

import { useState, useTransition, type FormEvent } from "react";
import { BookmarkPlus, ChevronDown, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tableTemplate, type Column } from "@/components/ui/data-table";
import { Field, Input } from "@/components/ui/form";
import { Chip, SectionHeading } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { displayServing, GRAMS_UNIT, shortServing } from "@/domain/common-foods";
import { LIMITS, sumMacros } from "@/domain/nutrition";
import { RECIPE_LIMITS } from "@/domain/recipes";
import type { MealView, NutritionEntryView } from "@/server/services/nutrition";
import { addMealAction, copyMealAction, deleteGroupAction, deleteMealAction, restoreGroupAction, saveMealAsRecipeAction } from "@/app/(app)/nutrition/actions";
import { cn } from "@/lib/cn";
import { AddEntrySheet, type AddTab, type MealTarget } from "./add-entry-sheet";
import { EditEntrySheet } from "./edit-entry-sheet";
import { fmtKcal, fmtServings, macroLabel, macroPills, macroSentence } from "./format";

type Props = {
  date: string;
  isToday: boolean;
  /** "yesterday" or a short date ("Nov 29"), for the copy button. */
  previousLabel: string;
  meals: MealView[];
  unassigned: NutritionEntryView[];
  entryCount: number;
  /** Open the add sheet for this meal straight away (the scan screen's "Search by name" / "Type it in"). */
  initialAdd?: { mealName: string; tab: AddTab } | null;
};

/* Every meal is a soft card like every other rectangle on the screen. */
const MEAL_CARD = "rounded-soft border border-line px-3.5 pb-3.5 pt-3";

export function MealLog({ date, previousLabel, meals, unassigned, initialAdd = null }: Props) {
  const initialMeal = initialAdd ? meals.find((m) => m.name.trim().toLowerCase() === initialAdd.mealName.trim().toLowerCase()) : undefined;
  const [addTarget, setAddTarget] = useState<MealTarget | null>(initialMeal ? { date, mealName: initialMeal.name, mealId: initialMeal.id } : null);
  const [editing, setEditing] = useState<{ entry: NutritionEntryView; mealName: string } | null>(null);
  const [addingMeal, setAddingMeal] = useState(false);

  const openAdd = (m: { id: string | null; name: string }) => setAddTarget({ date, mealName: m.name, mealId: m.id });

  return (
    <section aria-labelledby="meals-title">
      <SectionHeading
        id="meals-title"
        title="Meals"
        hint={
          <button type="button" onClick={() => setAddingMeal(true)} className="-my-3 -mr-2.5 inline-flex h-11 items-center rounded-soft px-2.5 text-hint text-ink-2 transition-colors hover:text-ink">
            Add meal
          </button>
        }
      />

      <ul className="mt-3.5 flex flex-col gap-3">
        {meals.map((m) => (
          <li key={m.key}>
            <MealCard meal={m} date={date} previousLabel={previousLabel} onAdd={() => openAdd(m)} onEdit={(entry) => setEditing({ entry, mealName: m.name })} />
          </li>
        ))}
        {unassigned.length ? (
          <li>
            <section aria-label="Other entries" className={MEAL_CARD}>
              <h3 className="text-[15px] font-extrabold leading-tight text-ink">Other entries</h3>
              <p className="mt-[3px] text-[12px] font-medium leading-snug text-ink-2">Logged without a meal</p>
              <FoodTable entries={unassigned} onEdit={(entry) => setEditing({ entry, mealName: "Other entries" })} className="mt-2.5" />
            </section>
          </li>
        ) : null}
      </ul>

      <AddEntrySheet target={addTarget} onClose={() => setAddTarget(null)} initialTab={initialAdd?.tab ?? "saved"} />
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
  const [saving, setSaving] = useState(false);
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
    <section aria-label={meal.name} className={MEAL_CARD}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-extrabold leading-tight text-ink">
            {meal.name}
            {empty ? null : <span className="font-semibold text-ink-2 tnum"> {fmtKcal(meal.totals.calories)} kcal</span>}
          </h3>
          {empty ? null : (
            <p className="mt-[3px] text-[12px] font-medium leading-snug text-ink-2 tnum" aria-label={`Meal total: ${macroLabel(meal.totals)}`}>
              {macroSentence(meal.totals)}
            </p>
          )}
        </div>
        <Button variant="secondary" className="shrink-0 bg-surface-2 px-3.5 text-[11px]" icon={<Plus className="size-3.5" strokeWidth={2.2} />} onClick={onAdd} aria-label={`Add food to ${meal.name}`}>
          Add
        </Button>
      </div>

      {empty ? <p className="mt-2 text-[13px] leading-snug text-ink-2">Nothing logged yet.</p> : <FoodTable entries={meal.entries} onEdit={onEdit} className="mt-2.5" />}

      {empty && meal.copyFrom ? (
        <button
          type="button"
          onClick={copy}
          disabled={copying}
          className="-ml-2.5 mt-1 inline-flex min-h-11 items-center gap-2 rounded-soft px-2.5 text-left text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-45"
        >
          <Copy className="size-3.5 shrink-0" aria-hidden />
          <span>{copying ? "Copying…" : `Copy from ${previousLabel}`}</span>
          <span className="text-[12px] font-medium normal-case tracking-normal tnum">
            {meal.copyFrom.entries} {meal.copyFrom.entries === 1 ? "item" : "items"}, {fmtKcal(meal.copyFrom.calories)} kcal
          </span>
        </button>
      ) : null}

      {!empty && meal.id && !confirmRemove ? (
        <div className="mt-2 flex">
          <Button variant="quiet" className="-ml-2.5" icon={<BookmarkPlus className="size-4" />} onClick={() => setSaving(true)}>
            Save as a saved meal
          </Button>
        </div>
      ) : null}
      {meal.id ? <SaveMealSheet open={saving} mealId={meal.id} mealName={meal.name} count={meal.entries.length} onClose={() => setSaving(false)} /> : null}

      {!meal.isDefault && meal.id ? (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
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
            <Button variant="quiet" className="-mr-2.5" icon={<Trash2 className="size-4" />} onClick={() => setConfirmRemove(true)}>
              Remove meal
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */

const head = (text: string) => <span className="font-nav text-[10px] tracking-[0.06em]">{text}</span>;

const FOOD_COLS: Column[] = [
  { key: "food", head: head("Food"), align: "left" },
  { key: "serving", head: head("Serving"), track: "92px" },
  { key: "kcal", head: head("Kcal"), track: "52px" },
];

/**
 * A meal's foods as a small table: FOOD / SERVING / KCAL on one line, the three macro pills in
 * three fixed columns beneath. Each row is the button that opens the entry for editing, so it is
 * laid out by hand on the same column template as the head rather than through `DataTable`,
 * whose row role would replace the button's.
 */
function FoodTable({ entries, onEdit, className }: { entries: NutritionEntryView[]; onEdit: (e: NutritionEntryView) => void; className?: string }) {
  const cols = tableTemplate(FOOD_COLS);
  return (
    <div className={className}>
      <div aria-hidden className="grid gap-x-2.5 border border-transparent px-3.5 pb-1.5 text-label text-ink-2" style={{ gridTemplateColumns: cols }}>
        {FOOD_COLS.map((c) => (
          <span key={c.key} className={c.align === "left" ? "text-left" : "text-center"}>
            {c.head}
          </span>
        ))}
      </div>
      <ul className="flex flex-col gap-1.5">
        {segments(entries).map((seg) =>
          seg.kind === "group" ? (
            <GroupRow key={seg.groupId} groupId={seg.groupId} name={seg.name} entries={seg.entries} cols={cols} onEdit={onEdit} />
          ) : (
            <EntryRow key={seg.entry.id} e={seg.entry} cols={cols} onEdit={onEdit} />
          ),
        )}
      </ul>
    </div>
  );
}

type Segment = { kind: "entry"; entry: NutritionEntryView } | { kind: "group"; groupId: string; name: string; entries: NutritionEntryView[] };

/** A meal's entries in order, with each logged saved meal's foods gathered under one row where its first food was. */
function segments(entries: NutritionEntryView[]): Segment[] {
  const out: Segment[] = [];
  const groups = new Map<string, Extract<Segment, { kind: "group" }>>();
  for (const e of entries) {
    if (!e.groupId) {
      out.push({ kind: "entry", entry: e });
      continue;
    }
    let g = groups.get(e.groupId);
    if (!g) {
      g = { kind: "group", groupId: e.groupId, name: e.groupName ?? "Saved meal", entries: [] };
      groups.set(e.groupId, g);
      out.push(g);
    }
    g.entries.push(e);
  }
  return out;
}

const ROW = "grid w-full items-center gap-x-2.5 rounded-soft border border-line bg-surface px-3.5 pb-3 pt-[11px] text-left transition-colors hover:border-line-strong focus-visible:border-line-strong";

function Pills({ m }: { m: Parameters<typeof macroPills>[0] }) {
  return (
    <span className={cn("col-span-full mt-2 grid grid-cols-[repeat(3,78px)] gap-1.5")}>
      {macroPills(m).map((p) => (
        <Chip key={p.key} tone={p.key} className="w-full">
          {p.text}
        </Chip>
      ))}
    </span>
  );
}

/**
 * A logged saved meal: one row with its name, how many foods and the total. Open it to see each
 * food; each opens for editing like any entry, for this day only.
 */
function GroupRow({ groupId, name, entries, cols, onEdit }: { groupId: string; name: string; entries: NutritionEntryView[]; cols: string; onEdit: (e: NutritionEntryView) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [removing, startRemove] = useTransition();
  const totals = sumMacros(entries);
  const listId = `group-${groupId}`;

  function remove() {
    startRemove(async () => {
      const res = await deleteGroupAction({ groupId });
      if (!res.ok) {
        toast.push({ tone: "bad", title: "Could not remove it", body: res.error });
        return;
      }
      toast.push({
        title: res.message ?? "Removed",
        durationMs: 6000,
        action: {
          label: "Undo",
          onClick: async () => {
            const undo = await restoreGroupAction({ groupId });
            if (!undo.ok) toast.push({ tone: "bad", title: "Could not bring it back", body: undo.error });
          },
        },
      });
    });
  }

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className={ROW}
        style={{ gridTemplateColumns: cols }}
        aria-label={`${name}, saved meal, ${entries.length} ${entries.length === 1 ? "food" : "foods"}, ${macroLabel(totals)}. ${open ? "Hide" : "Show"} foods`}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-bold leading-tight text-ink">
          <ChevronDown className={cn("size-4 shrink-0 text-ink-2 transition-transform", open && "rotate-180")} aria-hidden />
          <span className="break-words">{name}</span>
        </span>
        <span className="truncate text-center text-[12px] font-semibold leading-none text-iron-200 tnum">
          {entries.length} {entries.length === 1 ? "food" : "foods"}
        </span>
        <span className="text-center font-semicondensed text-[16px] font-extrabold leading-none text-ink tnum">{fmtKcal(totals.calories)}</span>
        <Pills m={totals} />
      </button>
      {open ? (
        <div id={listId} className="ml-4 mt-1.5 border-l border-line pl-2.5">
          <p className="pb-1.5 text-[12px] font-medium leading-snug text-ink-2">Changes here are for this day only; the saved meal stays as it is.</p>
          <ul className="flex flex-col gap-1.5">
            {entries.map((e) => (
              <EntryRow key={e.id} e={e} cols={cols} onEdit={onEdit} />
            ))}
          </ul>
          <Button variant="quiet" className="-ml-2.5 mt-1" icon={<Trash2 className="size-4" />} onClick={remove} disabled={removing}>
            {removing ? "Removing…" : `Remove ${name}`}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function EntryRow({ e, cols, onEdit }: { e: NutritionEntryView; cols: string; onEdit: (e: NutritionEntryView) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onEdit(e)}
        className={ROW}
        style={{ gridTemplateColumns: cols }}
        aria-label={`${e.name}, ${e.servingLabel === GRAMS_UNIT ? displayServing(e.servings, e.servingLabel) : e.source === "recipe" ? shortServing(e.servings, e.servingLabel) : `${fmtServings(e.servings)} ${e.servings === 1 ? "serving" : "servings"}`}, ${macroLabel(e)}. Edit`}
      >
        <span className="min-w-0 break-words text-[14px] font-bold leading-tight text-ink">{e.name}</span>
        <span className="truncate text-center text-[12px] font-semibold leading-none text-iron-200 tnum">{shortServing(e.servings, e.servingLabel)}</span>
        <span className="text-center font-semicondensed text-[16px] font-extrabold leading-none text-ink tnum">{fmtKcal(e.calories)}</span>
        <Pills m={e} />
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ */

function SaveMealSheet({ open, mealId, mealName, count, onClose }: { open: boolean; mealId: string; mealName: string; count: number; onClose: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Save as a saved meal"
      description={`Saves the ${count} ${count === 1 ? "food" : "foods"} in ${mealName} with their amounts, to add again in one go from Your foods.`}
    >
      {open ? <SaveMealForm mealId={mealId} onDone={onClose} /> : null}
    </Sheet>
  );
}

function SaveMealForm({ mealId, onDone }: { mealId: string; onDone: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveMealAsRecipeAction({ mealId, name });
      if (!res.ok) {
        setError(res.fieldErrors?.name?.[0] ?? res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Saved" });
      onDone();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Name" htmlFor="saved-meal-name" error={error}>
        <Input
          id="saved-meal-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={RECIPE_LIMITS.nameMax}
          placeholder="Usual breakfast"
          autoComplete="off"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "saved-meal-name-error" : undefined}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending || !name.trim()}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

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
