"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/primitives";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { addSubstitutionAction, moveSubstitutionAction, removeSubstitutionAction, updateSubstitutionNoteAction } from "@/app/(app)/admin/exercises/actions";
import { BlurInput, useRunner } from "./ui";
import { ExercisePicker } from "./exercise-picker";

type Sub = { id: string; substituteId: string; name: string; equipment: string; isPublished: boolean; note: string | null; rank: number };

export function ExerciseSubstitutions({ exerciseId, exerciseName, subs }: { exerciseId: string; exerciseName: string; subs: Sub[] }) {
  const { run, pending } = useRunner();
  const [picking, setPicking] = useState(false);

  return (
    <section aria-labelledby="subs-title">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="subs-title" className="text-label text-ink-2">
          Substitutes
        </h2>
        <span className="text-label text-ink-2">Shown in this order</span>
      </div>
      <p className="px-5 pt-4 text-[12px] text-ink-2">Offered first when an athlete swaps {exerciseName} mid-workout, in this order. Keep the movement intent the same.</p>

      {subs.length ? (
        <ol className="mt-3">
          {subs.map((s, i) => (
            <li key={s.id} className="border-t border-line px-5 py-3.5">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 text-[13px] font-extrabold text-ink">
                  <span className="mr-2 text-[11px] font-bold text-ink-2 tnum">{String(i + 1).padStart(2, "0")}</span>
                  <Link href={`/admin/exercises/${s.substituteId}`} className="hover:underline">
                    {s.name}
                  </Link>
                  <span className="ml-2 inline-flex items-center gap-2 text-[12px] font-medium text-ink-3">
                    {EQUIPMENT_LABEL[s.equipment] ?? s.equipment}
                    {!s.isPublished ? <Chip tone="warn">Unpublished</Chip> : null}
                  </span>
                </p>
                <div className="-mr-2.5 flex shrink-0">
                  <IconButton size="sm" label={`Move ${s.name} up`} disabled={i === 0} onClick={() => run(() => moveSubstitutionAction(s.id, -1))}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton size="sm" label={`Move ${s.name} down`} disabled={i === subs.length - 1} onClick={() => run(() => moveSubstitutionAction(s.id, 1))}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton size="sm" label={`Remove ${s.name}`} onClick={() => run(() => removeSubstitutionAction(s.id), { success: `${s.name} removed` })}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </div>
              <BlurInput
                aria-label={`Note for ${s.name}`}
                value={s.note}
                onSave={(v) => run(() => updateSubstitutionNoteAction(s.id, v ? String(v) : null))}
                maxLength={200}
                placeholder="Why it works, e.g. same press angle"
                className="mt-2"
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mx-5 mt-4 rounded-soft border border-dashed border-line-strong px-4 py-4 text-[13px] text-ink-2">
          No curated substitutes. Athletes are offered exercises with the same movement pattern and primary muscle instead.
        </p>
      )}

      <div className="border-t border-line px-5 py-4">
        <Button
          variant="ghost"
          size="sm"
          className="h-10 w-full justify-start border border-dashed border-line-strong px-3 text-[12px] tracking-[0.08em] text-ink-2 hover:text-ink"
          icon={<Plus className="size-4" />}
          disabled={pending}
          onClick={() => setPicking(true)}
        >
          Add substitute
        </Button>
      </div>

      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        title={`Substitutes for ${exerciseName}`}
        description="Pick an exercise that trains the same thing with different equipment or setup."
        excludeIds={[exerciseId, ...subs.map((s) => s.substituteId)]}
        onPick={(h) => run(() => addSubstitutionAction(exerciseId, h.id, null), { success: `${h.name} added` })}
      />
    </section>
  );
}
