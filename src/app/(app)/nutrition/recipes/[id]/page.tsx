import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getOwnedRecipe } from "@/server/services/recipe-store";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { RecipeEditor } from "@/features/nutrition/recipe-editor";

export const metadata: Metadata = { title: "Recipe" };

export default function RecipePage(props: PageProps<"/nutrition/recipes/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-96 max-w-2xl" />}>
      <Recipe params={props.params} />
    </Suspense>
  );
}

async function Recipe({ params }: { params: PageProps<"/nutrition/recipes/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  // Another user's recipe is the same as a missing one.
  const r = /^[0-9a-f-]{36}$/i.test(id) ? await getOwnedRecipe(user.id, id) : null;
  if (!r) notFound();
  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader title={r.kind === "dish" ? "Edit dish" : "Edit saved meal"} />
      <div className="mt-6">
        <RecipeEditor
          recipe={{
            id: r.id,
            kind: r.kind,
            name: r.name,
            portions: r.portions,
            cookedGrams: r.cookedGrams,
            items: r.items.map((i) => ({
              key: i.id,
              id: i.id,
              name: i.name,
              servings: i.servings,
              servingLabel: i.servingLabel,
              calories: i.calories,
              proteinG: i.proteinG,
              carbsG: i.carbsG,
              fatG: i.fatG,
            })),
          }}
        />
      </div>
    </div>
  );
}
