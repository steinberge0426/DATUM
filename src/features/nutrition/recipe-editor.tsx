"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tableTemplate, type Column } from "@/components/ui/data-table";
import { Field, FormError, Input } from "@/components/ui/form";
import { SectionHeading } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { shortServing } from "@/domain/common-foods";
import { LIMITS, rescaleEntry, sumMacros, type Macros } from "@/domain/nutrition";
import { dishUnits, RECIPE_LIMITS, type RecipeKind } from "@/domain/recipes";
import { deleteRecipeAction, previewItemAction, saveRecipeAction } from "@/app/(app)/nutrition/actions";
import { FoodSearch, type FoodChoice } from "./add-entry-sheet";
import { fmtKcal, macroSentence } from "./format";
import { MacroTotals } from "./macro-totals";
import { parseServings, ServingsInput } from "./servings-input";

/** One food in the editor: a saved item (with its id) or one just picked (with its source). */
export type EditorItem = Macros & {
  key: string;
  id?: string;
  choice?: FoodChoice;
  name: string;
  servings: number;
  servingLabel: string | null;
};

export type EditorRecipe = {
  id: string | null;
  kind: RecipeKind;
  name: string;
  portions: number | null;
  cookedGrams: number | null;
  items: EditorItem[];
};

const LIST = "/nutrition/recipes";

const head = (text: string) => <span className="font-nav text-[10px] tracking-[0.06em]">{text}</span>;
const COLS: Column[] = [
  { key: "food", head: head("Food"), align: "left" },
  { key: "amount", head: head("Amount"), track: "110px" },
  { key: "kcal", head: head("Kcal"), track: "52px" },
];

/**
 * Builds or edits a dish (cooked in a batch, logged by portion or by grams) or a saved meal
 * (foods logged together, each as its own entry). The numbers shown here are a preview; the
 * server works every amount out again from the food's source when it saves.
 */
export function RecipeEditor({ recipe }: { recipe: EditorRecipe }) {
  const router = useRouter();
  const toast = useToast();
  const isDish = recipe.kind === "dish";
  const [name, setName] = useState(recipe.name);
  const [portions, setPortions] = useState(recipe.portions != null ? String(recipe.portions) : isDish ? "4" : "");
  const [cooked, setCooked] = useState(recipe.cookedGrams != null ? String(recipe.cookedGrams) : "");
  const [items, setItems] = useState<EditorItem[]>(recipe.items);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<EditorItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();

  const totals = sumMacros(items);
  const p = Number(portions);
  const portionsOk = portions.trim() !== "" && Number.isFinite(p) && p >= RECIPE_LIMITS.portions.min && p <= RECIPE_LIMITS.portions.max;
  const g = Number(cooked);
  const cookedOk = cooked.trim() === "" || (Number.isFinite(g) && g >= RECIPE_LIMITS.cookedGrams.min && g <= RECIPE_LIMITS.cookedGrams.max);
  const units = isDish && portionsOk ? dishUnits(totals, p, cooked.trim() && cookedOk ? g : null) : null;

  function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    startSave(async () => {
      const res = await saveRecipeAction({
        id: recipe.id,
        kind: recipe.kind,
        name,
        portions: isDish ? portions : null,
        cookedGrams: isDish ? cooked : null,
        items: items.map((i) => (i.id ? { id: i.id, servings: i.servings } : { ...i.choice, servings: i.servings })),
      });
      if (!res.ok) {
        setError(res.error);
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Saved" });
      router.push(LIST);
    });
  }

  function remove() {
    if (!recipe.id) return;
    const recipeId = recipe.id;
    startDelete(async () => {
      const res = await deleteRecipeAction({ recipeId });
      if (!res.ok) {
        setError(res.error);
        setConfirmDelete(false);
        return;
      }
      toast.push({ title: res.message ?? "Deleted" });
      router.push(LIST);
    });
  }

  const kindWord = isDish ? "dish" : "saved meal";
  const err = (k: string) => fieldErrors[k]?.[0];
  return (
    <div className="max-w-2xl">
      {/* The sheets below hold forms of their own, so they sit outside this one. */}
      <form onSubmit={save} noValidate>
        <Link
          href={LIST}
          className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-soft px-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:bg-surface-3 hover:text-ink"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Recipes
        </Link>

        <p className="mb-4 text-[13px] leading-snug text-ink-2">
          {isDish
            ? "Foods you cook together in a batch. Log it by the portion, or by grams if you weigh what it makes."
            : "Foods you eat together. When you add it to a day, each food goes in on its own line, so you can change one for that day without changing the saved meal."}
        </p>
        <div className="space-y-4">
          <Field label="Name" htmlFor="recipe-name" error={err("name")}>
            <Input
              id="recipe-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={RECIPE_LIMITS.nameMax}
              placeholder={isDish ? "Chicken chili" : "Usual breakfast"}
              autoComplete="off"
              required
            />
          </Field>
          {isDish ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Portions it makes" htmlFor="recipe-portions" error={err("portions")}>
                <Input
                  id="recipe-portions"
                  type="number"
                  inputMode="decimal"
                  min={RECIPE_LIMITS.portions.min}
                  max={RECIPE_LIMITS.portions.max}
                  step="any"
                  value={portions}
                  onChange={(e) => setPortions(e.target.value)}
                  className="tnum"
                  aria-invalid={!portionsOk ? true : undefined}
                />
              </Field>
              <Field label="Cooked weight (g)" htmlFor="recipe-cooked" error={err("cookedGrams")} hint="Optional. Weigh the pot's contents to log by grams.">
                <Input
                  id="recipe-cooked"
                  type="number"
                  inputMode="decimal"
                  min={RECIPE_LIMITS.cookedGrams.min}
                  max={RECIPE_LIMITS.cookedGrams.max}
                  step="any"
                  value={cooked}
                  onChange={(e) => setCooked(e.target.value)}
                  className="tnum"
                  aria-invalid={!cookedOk ? true : undefined}
                />
              </Field>
            </div>
          ) : null}
        </div>

        <section aria-labelledby="recipe-foods" className="mt-6">
          <SectionHeading
            id="recipe-foods"
            title="Foods"
            hint={
              <button
                type="button"
                onClick={() => setPicking(true)}
                disabled={items.length >= RECIPE_LIMITS.items}
                className="-my-3 -mr-2.5 inline-flex h-11 items-center gap-1 rounded-soft px-2.5 text-hint text-ink-2 transition-colors hover:text-ink disabled:opacity-45"
              >
                <Plus className="size-3.5" aria-hidden />
                Add food
              </button>
            }
          />
          {items.length ? (
            <ItemTable items={items} onEdit={setEditing} />
          ) : (
            <p className="mt-3 text-[13px] leading-snug text-ink-2">No foods yet. Add the foods that go into this {kindWord}, with how much of each.</p>
          )}
        </section>

        {items.length ? (
          <section aria-labelledby="recipe-totals" className="mt-6">
            <SectionHeading id="recipe-totals" title={isDish ? "Whole dish" : "Total"} />
            <div className="mt-3">
              <MacroTotals totals={totals} />
            </div>
            {units ? (
              <p className="mt-3 text-[13px] font-semibold leading-snug text-ink tnum">
                {units.portion.label}: {fmtKcal(units.portion.macros.calories)} kcal. {macroSentence(units.portion.macros)}.
                {units.per100 ? <span className="text-ink-2"> 100 g: {fmtKcal(units.per100.calories)} kcal.</span> : null}
              </p>
            ) : null}
          </section>
        ) : null}

        {error ? (
          <div className="mt-4">
            <FormError message={error} />
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          {recipe.id ? (
            confirmDelete ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-ink-2">Delete {recipe.name}? Days already logged keep their values.</span>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                  Keep
                </Button>
                <Button variant="danger" onClick={remove} disabled={deleting}>
                  {deleting ? "Deleting…" : "Delete"}
                </Button>
              </span>
            ) : (
              <Button variant="quiet" className="-ml-2.5" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
                Delete {kindWord}
              </Button>
            )
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" disabled={saving || deleting || !items.length || !name.trim() || (isDish && !portionsOk)}>
            {saving ? "Saving…" : `Save ${kindWord}`}
          </Button>
        </div>
      </form>

      <Sheet open={picking} onClose={() => setPicking(false)} title={`Add a food to ${name.trim() || `this ${kindWord}`}`} size="lg">
        {picking ? (
          <FoodSearch
            picker={{
              forKind: recipe.kind,
              submitLabel: `Add to ${kindWord}`,
              submit: async (choice) => {
                const res = await previewItemAction({ forKind: recipe.kind, ...choice });
                if (!res.ok) return res.error;
                const d = res.data!;
                setItems((list) => [
                  ...list,
                  { key: crypto.randomUUID(), choice, name: d.name, servings: d.servings, servingLabel: d.servingLabel, calories: d.calories, proteinG: d.proteinG, carbsG: d.carbsG, fatG: d.fatG },
                ]);
                setPicking(false);
                return null;
              },
            }}
          />
        ) : null}
      </Sheet>

      <ItemSheet
        item={editing}
        onClose={() => setEditing(null)}
        onChange={(next) => setItems((list) => list.map((i) => (i.key === next.key ? next : i)))}
        onRemove={(key) => setItems((list) => list.filter((i) => i.key !== key))}
      />
    </div>
  );
}

/** The recipe's foods, FOOD / AMOUNT / KCAL; each row opens the food to change its amount or take it out. */
function ItemTable({ items, onEdit }: { items: EditorItem[]; onEdit: (i: EditorItem) => void }) {
  const cols = tableTemplate(COLS);
  return (
    <div className="mt-3">
      <div aria-hidden className="grid gap-x-2.5 border border-transparent px-3.5 pb-1.5 text-label text-ink-2" style={{ gridTemplateColumns: cols }}>
        {COLS.map((c) => (
          <span key={c.key} className={c.align === "left" ? "text-left" : "text-center"}>
            {c.head}
          </span>
        ))}
      </div>
      <ul className="flex flex-col gap-1.5">
        {items.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              onClick={() => onEdit(i)}
              className="grid min-h-12 w-full items-center gap-x-2.5 rounded-soft border border-line bg-surface px-3.5 py-3 text-left transition-colors hover:border-line-strong focus-visible:border-line-strong"
              style={{ gridTemplateColumns: cols }}
              aria-label={`${i.name}, ${shortServing(i.servings, i.servingLabel)}, ${fmtKcal(i.calories)} kcal. Change`}
            >
              <span className="min-w-0 break-words text-[14px] font-bold leading-tight text-ink">{i.name}</span>
              <span className="truncate text-center text-[12px] font-semibold leading-none text-iron-200 tnum">{shortServing(i.servings, i.servingLabel)}</span>
              <span className="text-center font-semicondensed text-[16px] font-extrabold leading-none text-ink tnum">{fmtKcal(i.calories)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Change how much of one food goes in, or take it out. */
function ItemSheet({ item, onClose, onChange, onRemove }: { item: EditorItem | null; onClose: () => void; onChange: (i: EditorItem) => void; onRemove: (key: string) => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title={item?.name ?? "Food"} description={item?.servingLabel ? `One serving is ${item.servingLabel}.` : undefined}>
      {item ? (
        <ItemBody
          key={item.key}
          item={item}
          onDone={onClose}
          onChange={onChange}
          onRemove={() => {
            onRemove(item.key);
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function ItemBody({ item, onDone, onChange, onRemove }: { item: EditorItem; onDone: () => void; onChange: (i: EditorItem) => void; onRemove: () => void }) {
  const [servings, setServings] = useState(String(item.servings));
  const n = parseServings(servings);
  const preview = rescaleEntry(item, item.servings, n ?? 0);

  function apply(e: FormEvent) {
    e.preventDefault();
    if (n == null) return;
    onChange({ ...item, ...preview, servings: n });
    onDone();
  }

  return (
    <form onSubmit={apply} noValidate>
      <ServingsInput id="item-servings" value={servings} onChange={setServings} servingLabel={item.servingLabel} />
      <div className="mt-5">
        <MacroTotals totals={preview} />
      </div>
      {n == null ? <p className="mt-3 text-[13px] text-ink-2">{`Enter between ${LIMITS.servings.min} and ${LIMITS.servings.max} servings.`}</p> : null}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <Button variant="danger" onClick={onRemove} icon={<Trash2 className="size-4" />}>
          Take out
        </Button>
        <Button type="submit" variant="primary" disabled={n == null || n === item.servings}>
          Change amount
        </Button>
      </div>
    </form>
  );
}
