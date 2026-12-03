"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import type { BuilderDay, BuilderExercise } from "@/server/services/admin-programs";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { addDayExerciseAction, copyDayToAllWeeksAction, deleteDayAction, moveDayAction, updateDayAction } from "@/app/(app)/admin/programs/actions";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast";
import { GROUP_LABEL } from "../options";
import { BlurInput, BlurTextarea, ConfirmSheet, useConfirm, useRunner } from "../ui";
import { ExercisePicker } from "../exercise-picker";
import { ExerciseItem } from "./exercise-item";

function blocks(items: BuilderExercise[]) {
  const out: BuilderExercise[][] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.groupKey && last && last[0].groupKey === it.groupKey) last.push(it);
    else out.push([it]);
  }
  return out;
}

export function DayCard({
  day,
  dayCount,
  weekCount,
  structureLocked,
}: {
  day: BuilderDay;
  dayCount: number;
  weekCount: number;
  structureLocked: boolean;
}) {
  const { run } = useRunner();
  const [adding, setAdding] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [skipDeload, setSkipDeload] = useState(true);
  const del = useConfirm();
  const patch = (p: Record<string, unknown>) => run(() => updateDayAction(day.id, p));
  const toast = useToast();
  const grouped = blocks(day.exercises);
  const indexOf = new Map(day.exercises.map((e, i) => [e.id, i]));
  const setCount = day.exercises.reduce((n, e) => n + e.sets.length, 0);

  return (
    <Card
      as="article"
      className={cn("p-5 lg:has-[[aria-expanded=true]]:col-span-2", !day.exercises.length && "border-dashed border-line-strong")}
      aria-labelledby={`day-${day.id}-title`}
    >
      <header>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <span id={`day-${day.id}-title`} className="shrink-0 font-condensed text-[24px] font-black uppercase leading-none text-ink tnum">
              Day {day.dayNumber}
            </span>
            <BlurInput
              aria-label={`Day ${day.dayNumber} name`}
              value={day.name}
              onSave={(v) => patch({ name: v })}
              maxLength={80}
              className="h-9 min-w-0 flex-1 border-transparent bg-transparent px-1.5 font-condensed text-[24px] font-black uppercase leading-none text-ink-2 hover:border-line focus:bg-app focus:text-ink"
            />
          </div>
          <span className="hidden shrink-0 text-label text-ink-2 tnum sm:block">
            {day.exercises.length} {day.exercises.length === 1 ? "exercise" : "exercises"} · {setCount} {setCount === 1 ? "set" : "sets"}
          </span>
        </div>
        <div className="-ml-2 mt-1 flex items-center">
          <IconButton size="sm" label={`Move day ${day.dayNumber} earlier`} disabled={day.dayNumber === 1} onClick={() => run(() => moveDayAction(day.id, -1))}>
            <ArrowUp className="size-4" />
          </IconButton>
          <IconButton size="sm" label={`Move day ${day.dayNumber} later`} disabled={day.dayNumber === dayCount} onClick={() => run(() => moveDayAction(day.id, 1))}>
            <ArrowDown className="size-4" />
          </IconButton>
          <IconButton size="sm" label={`Copy day ${day.dayNumber} to every week`} disabled={weekCount < 2} onClick={() => setCopyOpen(true)}>
            <Copy className="size-4" />
          </IconButton>
          <IconButton
            size="sm"
            label={structureLocked ? "Days are locked while people follow this program" : `Delete day ${day.dayNumber}`}
            disabled={structureLocked}
            onClick={() => del.ask(() => run(() => deleteDayAction(day.id), { success: "Day deleted" }))}
          >
            <Trash2 className="size-4" />
          </IconButton>
        </div>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_6rem] gap-2.5">
          <div>
            <label htmlFor={`focus-${day.id}`} className="text-label mb-1.5 block text-ink-2">
              Focus
            </label>
            <BlurInput id={`focus-${day.id}`} value={day.focus} onSave={(v) => patch({ focus: v })} maxLength={120} placeholder="e.g. Horizontal press and row" />
          </div>
          <div>
            <label htmlFor={`min-${day.id}`} className="text-label mb-1.5 block text-ink-2">
              Minutes
            </label>
            <BlurInput id={`min-${day.id}`} kind="int" value={day.estimatedMinutes} onSave={(v) => patch({ estimatedMinutes: v })} placeholder="Auto" />
          </div>
        </div>
        <details className="group mt-2">
          <summary className="flex min-h-9 max-lg:min-h-11 cursor-pointer list-none items-center text-[12px] font-bold text-ink-2 hover:text-ink">
            {day.notes ? "Day notes" : "Add day notes"}
            <span className="ml-1 font-medium text-ink-3 group-open:hidden">({day.notes ? "show" : "optional"})</span>
          </summary>
          <BlurTextarea aria-label={`Day ${day.dayNumber} notes`} value={day.notes} onSave={(v) => patch({ notes: v })} rows={2} maxLength={1000} placeholder="Shown at the top of the session" />
        </details>
      </header>

      {day.exercises.length ? (
        <ol className="mt-3.5 space-y-2">
          {grouped.map((block) => {
            const isGroup = block.length > 1;
            return (
              <li key={block[0].id} className={cn(isGroup && "rounded-soft border border-dashed border-line-strong p-1.5")}>
                {isGroup ? (
                  <p className="text-label px-2 pb-1.5 pt-1 text-ink-2">
                    {GROUP_LABEL[block[0].groupType]} {block[0].groupKey}: {block.map((_, i) => `${block[0].groupKey}${i + 1}`).join(" → ")}, then rest
                  </p>
                ) : null}
                <div className={cn(isGroup && "space-y-1.5")}>
                  {block.map((ex, i) => {
                    const index = indexOf.get(ex.id) ?? 0;
                    const flat = day.exercises;
                    return (
                      <ExerciseItem
                        key={ex.id}
                        ex={ex}
                        label={isGroup ? `${ex.groupKey}${i + 1}` : null}
                        index={index}
                        count={flat.length}
                        next={flat[index + 1] ?? null}
                        isBlockStart={i === 0}
                        blockSize={block.length}
                      />
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-3.5 rounded-soft border border-dashed border-line-strong px-3.5 py-4 text-[13px] text-ink-2">No exercises yet. Add the first one from the library.</p>
      )}

      <Button variant="secondary" size="sm" className="mt-3 h-11 w-full text-[12px] tracking-[0.06em]" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
        Add exercise
      </Button>

      <ExercisePicker
        open={adding}
        onClose={() => setAdding(false)}
        keepOpen
        title={`Add to ${day.name}`}
        description="Each exercise starts with three working sets. Pick several in a row; close when you are done."
        onPick={(h) => run(() => addDayExerciseAction(day.id, h.id), { success: `Added ${h.name}` })}
      />

      <ConfirmSheet
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        title={`Copy ${day.name} to every week?`}
        tone="primary"
        confirmLabel="Copy to all weeks"
        body={
          <>
            Replaces day {day.dayNumber} in every other week with this day&apos;s name, notes, exercises and sets.
            {structureLocked ? " Weeks without a day " + day.dayNumber + " are skipped." : " Weeks that end before this day get it added."}
          </>
        }
        onConfirm={async () => {
          setCopyOpen(false);
          const r = await run(() => copyDayToAllWeeksAction(day.id, skipDeload));
          if (r?.ok) {
            const d = r.data;
            toast.push({ title: `Copied to ${d.copied} ${d.copied === 1 ? "week" : "weeks"}${d.skipped ? `, ${d.skipped} skipped` : ""}`, tone: "ok" });
          }
        }}
      >
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
          <input type="checkbox" checked={skipDeload} onChange={(e) => setSkipDeload(e.target.checked)} className="size-5 accent-[var(--color-signal)]" />
          Skip deload weeks
        </label>
      </ConfirmSheet>

      <ConfirmSheet
        open={del.open}
        onClose={del.close}
        onConfirm={del.confirm}
        title={`Delete day ${day.dayNumber}?`}
        body="The day and all its exercises and sets are removed from this week. Later days move up one."
        confirmLabel="Delete day"
      />
    </Card>
  );
}
