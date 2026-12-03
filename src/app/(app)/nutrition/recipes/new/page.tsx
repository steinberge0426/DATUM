import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { RecipeEditor } from "@/features/nutrition/recipe-editor";

export const metadata: Metadata = { title: "New recipe" };

/** /nutrition/recipes/new?kind=dish|meal */
export default function NewRecipePage(props: PageProps<"/nutrition/recipes/new">) {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-96 max-w-2xl" />}>
      <NewRecipe searchParams={props.searchParams} />
    </Suspense>
  );
}

async function NewRecipe({ searchParams }: { searchParams: PageProps<"/nutrition/recipes/new">["searchParams"] }) {
  await requireUser();
  const sp = await searchParams;
  const kind = (Array.isArray(sp.kind) ? sp.kind[0] : sp.kind) === "meal" ? "meal" : "dish";
  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader title={kind === "dish" ? "New dish" : "New saved meal"} />
      <div className="mt-6">
        <RecipeEditor recipe={{ id: null, kind, name: "", portions: null, cookedGrams: null, items: [] }} />
      </div>
    </div>
  );
}
