import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { listOwnedRecipes, type RecipeWithItems } from "@/server/services/recipe-store";
import { dishUnits } from "@/domain/recipes";
import { formatNumber } from "@/domain/units";
import { ButtonLink } from "@/components/ui/button";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { EmptyState, PageHeader, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { fmtKcal } from "@/features/nutrition/format";

export const metadata: Metadata = { title: "Recipes" };

/*
 * The user's recipes: dishes (cooked in a batch, logged by portion or by grams) and saved meals
 * (foods logged together, each on its own line). Each list is a small table with column heads;
 * a row opens the editor.
 */

export default function RecipesPage() {
  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        title="Recipes"
        eyebrow={
          <Link href="/nutrition" className="-my-3.5 inline-block py-3.5 hover:text-ink">
            Nutrition
          </Link>
        }
        action={
          <>
            <ButtonLink href="/nutrition/recipes/new?kind=dish" variant="primary">
              New dish
            </ButtonLink>
            <ButtonLink href="/nutrition/recipes/new?kind=meal" variant="secondary">
              New saved meal
            </ButtonLink>
          </>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <Lists />
      </Suspense>
    </div>
  );
}

const head = (text: string) => <span className="font-nav text-[10px] tracking-[0.06em]">{text}</span>;
const DISH_COLS: Column[] = [
  { key: "name", head: head("Dish"), align: "left" },
  { key: "portions", head: head("Portions"), track: "84px" },
  { key: "kcal", head: head("Kcal each"), track: "84px" },
];
const MEAL_COLS: Column[] = [
  { key: "name", head: head("Saved meal"), align: "left" },
  { key: "foods", head: head("Foods"), track: "84px" },
  { key: "kcal", head: head("Kcal"), track: "84px" },
];


async function Lists() {
  const user = await requireUser();
  const all = await listOwnedRecipes(user.id);
  const dishes = all.filter((r) => r.kind === "dish");
  const meals = all.filter((r) => r.kind === "meal");

  if (!all.length) {
    return (
      <EmptyState
        className="mt-6"
        title="No recipes yet"
        body="Make a dish you cook in a batch and log it by portion, or save a meal you eat often and add it in one go. You can also save a meal you have already logged, from its card on the Nutrition page."
      />
    );
  }

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:items-start">
      <section aria-labelledby="dishes-title">
        <SectionHeading id="dishes-title" title="Dishes" />
        {dishes.length ? (
          <DataTable columns={DISH_COLS} label="Dishes" className="mt-3">
            {dishes.map((r) => (
              <DishRow key={r.id} r={r} />
            ))}
          </DataTable>
        ) : (
          <p className="mt-3 text-[13px] leading-snug text-ink-2">Cook in a batch? Make a dish, say how many portions it makes, and log one portion at a time.</p>
        )}
      </section>
      <section aria-labelledby="meals-title">
        <SectionHeading id="meals-title" title="Saved meals" />
        {meals.length ? (
          <DataTable columns={MEAL_COLS} label="Saved meals" className="mt-3">
            {meals.map((r) => (
              <TableRow key={r.id} columns={MEAL_COLS} as="a" href={`/nutrition/recipes/${r.id}`} interactive>
                <Cell column={MEAL_COLS[0]} className="break-words text-[14px] font-bold leading-tight text-ink">
                  {r.name}
                </Cell>
                <Cell column={MEAL_COLS[1]} className="text-[13px] font-semibold text-ink-2 tnum">
                  {r.items.length}
                </Cell>
                <Cell column={MEAL_COLS[2]} className="font-semicondensed text-[16px] font-extrabold text-ink tnum">
                  {fmtKcal(r.totals.calories)}
                </Cell>
              </TableRow>
            ))}
          </DataTable>
        ) : (
          <p className="mt-3 text-[13px] leading-snug text-ink-2">Eat the same breakfast most days? Save it as a meal and add all of it in one go.</p>
        )}
      </section>
    </div>
  );
}

function DishRow({ r }: { r: RecipeWithItems }) {
  const u = dishUnits(r.totals, r.portions ?? 1, r.cookedGrams);
  return (
    <TableRow columns={DISH_COLS} as="a" href={`/nutrition/recipes/${r.id}`} interactive>
      <Cell column={DISH_COLS[0]} className="min-w-0">
        <span className="block break-words text-[14px] font-bold leading-tight text-ink">{r.name}</span>
        <span className="mt-0.5 block text-[12px] font-medium text-ink-2 tnum">
          {r.items.length} {r.items.length === 1 ? "food" : "foods"}
          {u.portion.grams ? `, ${formatNumber(u.portion.grams, 1)} g a portion` : ""}
        </span>
      </Cell>
      <Cell column={DISH_COLS[1]} className="text-[13px] font-semibold text-ink-2 tnum">
        {r.portions}
      </Cell>
      <Cell column={DISH_COLS[2]} className="font-semicondensed text-[16px] font-extrabold text-ink tnum">
        {fmtKcal(u.portion.macros.calories)}
      </Cell>
    </TableRow>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading recipes" className="mt-6 grid gap-8 lg:grid-cols-2">
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
    </div>
  );
}
