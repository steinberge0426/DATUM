"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/nutrition";
import { macrosForServings } from "@/domain/barcode";
import type { NutritionEntryView } from "@/server/services/nutrition";
import { deleteEntryAction, restoreEntryAction, updateEntryServingsAction } from "@/app/(app)/nutrition/actions";
import { MacroTotals } from "./macro-totals";
import { parseServings, ServingsInput } from "./servings-input";

const SOURCE_LABEL: Record<NutritionEntryView["source"], string> = {
  manual: "Quick add",
  food: "Saved food",
  barcode: "Barcode",
  common: "Common food",
  recipe: "Dish",
  ai: "AI estimate",
  photo: "Photo",
  voice: "Voice",
};

export function EditEntrySheet({ entry, mealName, onClose }: { entry: NutritionEntryView | null; mealName: string; onClose: () => void }) {
  return (
    <Sheet
      open={!!entry}
      onClose={onClose}
      title={entry?.name ?? "Entry"}
      description={entry ? describe(entry, mealName) : undefined}
    >
      {entry ? <EditEntryBody key={entry.id} entry={entry} onDone={onClose} /> : null}
    </Sheet>
  );
}

function describe(entry: NutritionEntryView, mealName: string): string {
  const serving = entry.servingLabel ? ` One serving is ${entry.servingLabel}.` : "";
  // A food from a logged saved meal: edits change this day only, never the saved meal.
  const group = entry.groupName ? ` Part of ${entry.groupName}: a change here is for this day only and does not change the saved meal.` : "";
  return `Logged in ${mealName} (${SOURCE_LABEL[entry.source]}).${serving}${group}`;
}

function EditEntryBody({ entry, onDone }: { entry: NutritionEntryView; onDone: () => void }) {
  const toast = useToast();
  const [servings, setServings] = useState(String(entry.servings));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();
  const n = parseServings(servings);
  // The same calculation the save runs, so the preview is the number that gets saved (E-18).
  const preview = macrosForServings(entry, entry.basis, n ?? 0);
  const changed = n != null && n !== entry.servings;

  function save(e: FormEvent) {
    e.preventDefault();
    if (n == null) {
      setError(`Enter between ${LIMITS.servings.min} and ${LIMITS.servings.max} servings.`);
      return;
    }
    setError(null);
    startSave(async () => {
      const res = await updateEntryServingsAction({ entryId: entry.id, servings: n });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Updated" });
      onDone();
    });
  }

  function remove() {
    setError(null);
    startDelete(async () => {
      const res = await deleteEntryAction({ entryId: entry.id });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onDone();
      toast.push({
        title: res.message ?? "Removed",
        durationMs: 6000,
        action: {
          label: "Undo",
          onClick: async () => {
            const undo = await restoreEntryAction({ entryId: entry.id });
            if (!undo.ok) toast.push({ tone: "bad", title: "Could not restore the entry", body: undo.error });
          },
        },
      });
    });
  }

  return (
    <form onSubmit={save} noValidate>
      <ServingsInput id="edit-servings" value={servings} onChange={setServings} servingLabel={entry.servingLabel} />
      <div className="mt-5">
        <MacroTotals totals={preview} />
      </div>
      {error ? (
        <div className="mt-4">
          <FormError message={error} />
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <Button variant="danger" onClick={remove} disabled={deleting || saving} icon={<Trash2 className="size-4" />}>
          {deleting ? "Removing…" : "Remove"}
        </Button>
        <Button type="submit" variant="primary" disabled={!changed || saving || deleting}>
          {saving ? "Saving…" : "Save servings"}
        </Button>
      </div>
    </form>
  );
}
