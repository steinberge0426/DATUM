"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, CopyCheck, Link2, Plus, Repeat, Trash2, Unlink2 } from "lucide-react";
import type { GroupType, Technique, TechniqueConfig } from "@/server/db/schema";
import type { BuilderExercise, BuilderSet } from "@/server/services/admin-programs";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/primitives";
import { Select } from "@/components/ui/form";
import { EQUIPMENT_LABEL, repRange, restLabel, SET_TYPE_LABEL, TECHNIQUE_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  addSetAction,
  applySetToSameTypeAction,
  linkWithNextAction,
  moveDayExerciseAction,
  removeDayExerciseAction,
  removeSetAction,
  replaceDayExerciseAction,
  unlinkFromNextAction,
  updateDayExerciseAction,
  updateSetAction,
} from "@/app/(app)/admin/programs/actions";
import { GROUP_LABEL, GROUP_TYPES, SET_TYPES, setColumns, TECHNIQUE_FIELD_LABEL, TECHNIQUE_FIELDS, TECHNIQUES } from "../options";
import { BlurInput, BlurTextarea, ConfirmSheet, useConfirm, useRunner } from "../ui";
import { ExercisePicker } from "../exercise-picker";

/* 40px hairline tool buttons inside an expanded exercise. */
const tool = "h-10 px-3.5 text-[12px] tracking-[0.06em]";

export function summarize(e: BuilderExercise) {
  const working = e.sets.filter((s) => s.setType !== "warmup");
  const warm = e.sets.length - working.length;
  const parts: string[] = [];
  if (working.length) {
    const cols = setColumns(e.exercise.trackingType);
    if (cols.reps) {
      const mins = working.map((s) => s.targetRepsMin ?? s.targetRepsMax).filter((x): x is number => x != null);
      const maxs = working.map((s) => s.targetRepsMax ?? s.targetRepsMin).filter((x): x is number => x != null);
      parts.push(mins.length ? `${working.length} × ${repRange(Math.min(...mins), Math.max(...maxs))}` : `${working.length} sets`);
    } else if (cols.distance && working.some((s) => s.targetDistanceM)) {
      parts.push(`${working.length} × ${Math.max(...working.map((s) => s.targetDistanceM ?? 0))} m`);
    } else {
      parts.push(`${working.length} × ${Math.max(...working.map((s) => s.targetDurationSec ?? 0))} s`);
    }
    const rirs = working.map((s) => s.targetRir).filter((x): x is number => x != null);
    const rpes = working.map((s) => s.targetRpe).filter((x): x is number => x != null);
    if (rirs.length) parts.push(`RIR ${Math.min(...rirs)}`);
    else if (rpes.length) parts.push(`RPE ${Math.max(...rpes)}`);
  } else parts.push("No working sets");
  if (warm) parts.push(`${warm} warm-up`);
  if (e.restSec) parts.push(`Rest ${restLabel(e.restSec)}`);
  if (e.technique !== "none") parts.push(TECHNIQUE_LABEL[e.technique]);
  if (e.tempo) parts.push(`Tempo ${e.tempo}`);
  return parts.join(" · ");
}

export function ExerciseItem({
  ex,
  label,
  index,
  count,
  next,
  isBlockStart,
  blockSize,
}: {
  ex: BuilderExercise;
  label: string | null;
  index: number;
  count: number;
  next: BuilderExercise | null;
  isBlockStart: boolean;
  blockSize: number;
}) {
  const { run } = useRunner();
  const [open, setOpen] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const confirm = useConfirm();
  const linkedToNext = !!(next && ex.groupKey && next.groupKey === ex.groupKey);

  const patch = (p: Record<string, unknown>) => run(() => updateDayExerciseAction(ex.id, p));

  const groupButton = next ? (
    linkedToNext ? (
      <Button size="sm" variant={open ? "secondary" : "quiet"} className={open ? tool : "h-8 px-2 text-[10px]"} icon={<Unlink2 className="size-4" />} onClick={() => run(() => unlinkFromNextAction(ex.id))}>
        Split {blockSize > 2 ? "block" : "superset"} here
      </Button>
    ) : (
      <Button size="sm" variant={open ? "secondary" : "quiet"} className={open ? tool : "h-8 px-2 text-[10px]"} icon={<Link2 className="size-4" />} onClick={() => run(() => linkWithNextAction(ex.id))}>
        Group with next
      </Button>
    )
  ) : null;

  return (
    <div className={cn("rounded-soft border border-line", open ? "bar-left bg-surface-2" : "bg-app", !ex.exercise.isAvailable ? "border-bad/40" : "border-line")}>
      <div className={cn("flex items-center gap-1 py-1.5 pl-3.5 pr-1", open && "border-b border-line")}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={`pde-${ex.id}`}
          className="-ml-2 flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-soft px-2 py-1 text-left hover:bg-surface-3"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-extrabold text-ink">{ex.exercise.name}</span>
              <span className="text-label text-ink-2 tnum">{label ?? String(index + 1).padStart(2, "0")}</span>
              {!ex.exercise.isAvailable ? <Chip tone="bad">Unpublished exercise</Chip> : null}
            </span>
            {!open ? <span className="mt-0.5 block truncate text-[12px] text-ink-2 tnum">{summarize(ex)}</span> : null}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-ink-2 transition-transform", open && "rotate-180 text-ink")} aria-hidden />
        </button>
        <div className="flex shrink-0 items-center">
          <IconButton size="sm" label={`Move ${ex.exercise.name} up`} disabled={index === 0} onClick={() => run(() => moveDayExerciseAction(ex.id, -1))}>
            <ArrowUp className="size-4" />
          </IconButton>
          <IconButton size="sm" label={`Move ${ex.exercise.name} down`} disabled={index === count - 1} onClick={() => run(() => moveDayExerciseAction(ex.id, 1))}>
            <ArrowDown className="size-4" />
          </IconButton>
          <IconButton size="sm" label={`Remove ${ex.exercise.name}`} onClick={() => confirm.ask(() => run(() => removeDayExerciseAction(ex.id)))}>
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      </div>

      {open ? (
        <div id={`pde-${ex.id}`} className="space-y-3.5 p-3.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_1fr_1.4fr]">
            <MiniField label="Rest (s)" id={`rest-${ex.id}`}>
              <BlurInput id={`rest-${ex.id}`} kind="int" value={ex.restSec} onSave={(v) => patch({ restSec: v })} placeholder="90" />
            </MiniField>
            <MiniField
              label={
                <>
                  Tempo <span className="font-semibold normal-case tracking-normal text-ink-3">down / hold / up / hold</span>
                </>
              }
              id={`tempo-${ex.id}`}
            >
              <BlurInput id={`tempo-${ex.id}`} value={ex.tempo} onSave={(v) => patch({ tempo: v ? String(v) : null })} placeholder="3/1/1/0" className="tnum" />
            </MiniField>
            <MiniField label="Technique" id={`tech-${ex.id}`} className="col-span-2 sm:col-span-1">
              <Select
                id={`tech-${ex.id}`}
                key={ex.technique}
                defaultValue={ex.technique}
                onChange={(e) => patch({ technique: e.target.value as Technique })}
                className="h-10 bg-app pl-3 pr-9 text-[13px]"
              >
                {TECHNIQUES.map((t) => (
                  <option key={t} value={t}>
                    {t === "none" ? "None" : TECHNIQUE_LABEL[t]}
                  </option>
                ))}
              </Select>
            </MiniField>
            {ex.groupKey && isBlockStart ? (
              <MiniField label={`Block ${ex.groupKey} type`} id={`gt-${ex.id}`} className="col-span-2 sm:col-span-3">
                <Select id={`gt-${ex.id}`} key={ex.groupType} defaultValue={ex.groupType} onChange={(e) => patch({ groupType: e.target.value as GroupType })} className="h-10 bg-app pl-3 pr-9 text-[13px] sm:max-w-60">
                  {GROUP_TYPES.filter((g) => g !== "straight").map((g) => (
                    <option key={g} value={g}>
                      {GROUP_LABEL[g]}
                    </option>
                  ))}
                </Select>
              </MiniField>
            ) : null}
          </div>

          {TECHNIQUE_FIELDS[ex.technique].length ? (
            <TechniqueConfigFields ex={ex} onSave={(cfg) => patch({ techniqueConfig: cfg })} />
          ) : null}

          <MiniField label="Coaching note" id={`note-${ex.id}`}>
            <BlurTextarea id={`note-${ex.id}`} value={ex.notes} onSave={(v) => patch({ notes: v })} rows={2} maxLength={500} placeholder="Shown to the athlete during the workout" />
          </MiniField>

          <SetsTable ex={ex} />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" className={tool} icon={<Repeat className="size-4" />} onClick={() => setReplacing(true)}>
                Replace exercise
              </Button>
              <span className="text-[11px] text-ink-3">
                {EQUIPMENT_LABEL[ex.exercise.equipment] ?? ex.exercise.equipment}. Replacing keeps the sets and notes.
              </span>
            </div>
            {groupButton}
          </div>
        </div>
      ) : groupButton ? (
        <div className="flex justify-end px-1 pb-1">{groupButton}</div>
      ) : null}

      <ExercisePicker
        open={replacing}
        onClose={() => setReplacing(false)}
        title={`Replace ${ex.exercise.name}`}
        description="The sets, rest, technique and notes stay as they are."
        excludeIds={[ex.exercise.id]}
        onPick={(h) => run(() => replaceDayExerciseAction(ex.id, h.id), { success: `Replaced with ${h.name}` })}
      />
      <ConfirmSheet
        open={confirm.open}
        onClose={confirm.close}
        onConfirm={confirm.confirm}
        title={`Remove ${ex.exercise.name}?`}
        body="Its sets and notes are removed from this day. Other weeks are not affected."
        confirmLabel="Remove exercise"
      />
    </div>
  );
}

function MiniField({ label, id, children, className }: { label: React.ReactNode; id: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-label mb-1.5 block text-ink-2">
        {label}
      </label>
      {children}
    </div>
  );
}

function TechniqueConfigFields({ ex, onSave }: { ex: BuilderExercise; onSave: (cfg: TechniqueConfig | null) => void }) {
  const fields = TECHNIQUE_FIELDS[ex.technique];
  const cfg = ex.techniqueConfig ?? {};
  return (
    <fieldset className="rounded-soft border border-line bg-surface p-3">
      <legend className="text-label px-1 text-ink-2">{TECHNIQUE_LABEL[ex.technique]} settings</legend>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {fields.map((f) => {
          const meta = TECHNIQUE_FIELD_LABEL[f];
          const id = `tc-${f}-${ex.id}`;
          return (
            <MiniField key={f} id={id} label={meta.unit ? `${meta.label} (${meta.unit})` : meta.label}>
              <BlurInput
                id={id}
                kind={f === "dropPercent" ? "decimal" : "int"}
                value={cfg[f] ?? null}
                onSave={(v) => {
                  const next: TechniqueConfig = {};
                  for (const k of fields) {
                    const val = k === f ? v : cfg[k];
                    if (typeof val === "number") next[k] = val;
                  }
                  onSave(Object.keys(next).length ? next : null);
                }}
              />
            </MiniField>
          );
        })}
      </div>
    </fieldset>
  );
}

function SetsTable({ ex }: { ex: BuilderExercise }) {
  const { run } = useRunner();
  const cols = setColumns(ex.exercise.trackingType);
  const save = (s: BuilderSet, patch: Record<string, unknown>) => run(() => updateSetAction(s.id, patch));
  const workingCount = ex.sets.filter((s) => s.setType !== "warmup").length;
  const th = "pb-2 text-center text-label";
  const cell = "border-b border-line px-0.5 py-1.5";
  const num = "h-10 min-w-11 px-1 text-center text-[13px] font-bold";

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h4 className="text-label text-ink">Sets</h4>
        {!workingCount ? <span className="text-[11px] font-bold text-warn">Add at least one working set</span> : null}
      </div>
      <div className="scrollbar-none -mx-3.5 overflow-x-auto px-3.5">
        <table className="w-full min-w-[560px] border-collapse">
          <thead>
            <tr className="border-b border-line text-ink-2">
              <th className={cn(th, "w-7 text-left")}>#</th>
              <th className={cn(th, "min-w-28 text-left")}>Type</th>
              {cols.reps ? (
                <>
                  <th className={cn(th, "w-14")}>Reps min</th>
                  <th className={cn(th, "w-14")}>Reps max</th>
                </>
              ) : null}
              {cols.effort ? (
                <>
                  <th className={cn(th, "w-12")}>RIR</th>
                  <th className={cn(th, "w-12")}>RPE</th>
                </>
              ) : null}
              {cols.percent ? <th className={cn(th, "w-14")}>%1RM</th> : null}
              {cols.duration ? <th className={cn(th, "w-16")}>Time (s)</th> : null}
              {cols.distance ? <th className={cn(th, "w-16")}>Dist (m)</th> : null}
              <th className={cn(th, "w-14")}>Rest</th>
              <th className={cn(th, "w-[4.5rem]")}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ex.sets.map((s) => {
              const n = `Set ${s.setNumber}`;
              const warm = s.setType === "warmup";
              return (
                <tr key={s.id}>
                  <td className={cn(cell, "pl-0 text-[12px] font-extrabold tracking-[0.04em] tnum", warm ? "text-ink-2" : "text-ink")}>{String(s.setNumber).padStart(2, "0")}</td>
                  <td className={cell}>
                    <Select
                      aria-label={`${n} type`}
                      key={s.setType}
                      defaultValue={s.setType}
                      onChange={(e) => save(s, { setType: e.target.value })}
                      className={cn("h-10 bg-app pl-2 pr-7 text-[12px]", warm ? "text-ink-2" : "text-ink")}
                    >
                      {SET_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {SET_TYPE_LABEL[t]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  {cols.reps ? (
                    <>
                      <td className={cell}>
                        <BlurInput aria-label={`${n} reps minimum`} kind="int" value={s.targetRepsMin} onSave={(v) => save(s, { targetRepsMin: v })} className={num} />
                      </td>
                      <td className={cell}>
                        <BlurInput aria-label={`${n} reps maximum`} kind="int" value={s.targetRepsMax} onSave={(v) => save(s, { targetRepsMax: v })} className={num} />
                      </td>
                    </>
                  ) : null}
                  {cols.effort ? (
                    <>
                      <td className={cell}>
                        <BlurInput aria-label={`${n} target RIR`} kind="decimal" value={s.targetRir} onSave={(v) => save(s, { targetRir: v })} className={num} />
                      </td>
                      <td className={cell}>
                        <BlurInput aria-label={`${n} target RPE`} kind="decimal" value={s.targetRpe} onSave={(v) => save(s, { targetRpe: v })} className={num} />
                      </td>
                    </>
                  ) : null}
                  {cols.percent ? (
                    <td className={cell}>
                      <BlurInput aria-label={`${n} percent of 1RM`} kind="decimal" value={s.targetPercent1rm} onSave={(v) => save(s, { targetPercent1rm: v })} className={num} />
                    </td>
                  ) : null}
                  {cols.duration ? (
                    <td className={cell}>
                      <BlurInput aria-label={`${n} time in seconds`} kind="int" value={s.targetDurationSec} onSave={(v) => save(s, { targetDurationSec: v })} className={num} />
                    </td>
                  ) : null}
                  {cols.distance ? (
                    <td className={cell}>
                      <BlurInput aria-label={`${n} distance in metres`} kind="decimal" value={s.targetDistanceM} onSave={(v) => save(s, { targetDistanceM: v })} className={num} />
                    </td>
                  ) : null}
                  <td className={cell}>
                    <BlurInput aria-label={`${n} rest in seconds`} kind="int" value={s.restSec} onSave={(v) => save(s, { restSec: v })} placeholder={ex.restSec ? String(ex.restSec) : ""} className={num} />
                  </td>
                  <td className={cn(cell, "pr-0")}>
                    <div className="flex justify-end">
                      <IconButton size="sm" label={`Copy set ${s.setNumber} targets to every ${SET_TYPE_LABEL[s.setType].toLowerCase()} set`} onClick={() => run(() => applySetToSameTypeAction(s.id), { success: "Targets copied" })}>
                        <CopyCheck className="size-4" />
                      </IconButton>
                      <IconButton size="sm" label={`Remove set ${s.setNumber}`} onClick={() => run(() => removeSetAction(s.id))}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!ex.sets.length ? <p className="py-2 text-[13px] text-ink-2">No sets yet.</p> : null}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" className={tool} icon={<Plus className="size-4" />} onClick={() => run(() => addSetAction(ex.id, "copy"))}>
          Add set
        </Button>
        <Button size="sm" variant="secondary" className={cn(tool, "text-ink-2 hover:text-ink")} icon={<Plus className="size-4" />} onClick={() => run(() => addSetAction(ex.id, "warmup"))}>
          Add warm-up
        </Button>
      </div>
      <p className="mt-2 text-[11px] text-ink-3">Leave a field empty for no target. Set rest overrides the exercise rest. Fields save when you leave them.</p>
    </div>
  );
}
