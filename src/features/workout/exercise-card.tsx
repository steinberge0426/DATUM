"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, BookOpen, ChevronDown, ChevronUp, MoreHorizontal, Plus } from "lucide-react";
import type { SetState, WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import { SET_COLS, SetRow } from "./set-row";
import { Button, IconButton } from "@/components/ui/button";
import { Pill, PillRow } from "@/components/ui/rows";
import { PlasmaBlob } from "@/components/ui/plasma";
import { Textarea } from "@/components/ui/form";
import { MuscleFigure, pickView } from "@/features/exercises/muscle-figure";
import { cn } from "@/lib/cn";
import { formatWeightValue, weightUnit } from "@/domain/units";
import { celebratable, detectRecords } from "@/domain/records";
import { bestSet, setLabel } from "@/features/history/set-format";
import { effortWords, EQUIPMENT_LABEL, prescriptionWords, restWords, TECHNIQUE_LABEL, tempoWords } from "@/lib/format";

/*
 * One exercise in workout mode, as the Main board draws it: muscles and the actions on the top
 * line, the name, the how-to row (collapsed until asked, open on a first meeting), the
 * prescription in words, the hot TARGET pill beside LAST TIME, then the set table.
 */

const SMALL_UNIT = "text-[12px] font-semibold text-ink-2 font-expanded";

export function ExerciseCard({
  ex,
  label,
  current,
  w,
  readOnly,
  onToggle,
  onChange,
  onSetMenu,
  onInfo,
  onSubstitute,
  onMenu,
  onAddSet,
  onAddChild,
  onNotes,
}: {
  ex: WorkoutExerciseState;
  /** "A1" inside a superset; null for a lone exercise. */
  label: string | null;
  /** In a superset, the exercise to do now (the only card that emits light). */
  current?: boolean;
  w: WorkoutState;
  readOnly: boolean;
  onToggle: (ex: WorkoutExerciseState, set: SetState) => void;
  onChange: (set: SetState, patch: Partial<SetState>) => void;
  onSetMenu: (set: SetState) => void;
  onInfo: () => void;
  onSubstitute: () => void;
  onMenu: () => void;
  onAddSet: () => void;
  onAddChild: (parent: SetState, kind: "drop" | "rest_pause" | "myo") => void;
  onNotes: (n: string) => void;
}) {
  const units = w.settings.units;
  const unit = weightUnit(units);
  const tracking = ex.exercise.trackingType;
  const rec = ex.recommendation;
  const prevTop = ex.previous?.sets.filter((s) => s.setType !== "warmup").sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
  const nextSet = ex.sets.find((s) => !s.isCompleted);
  const skipped = ex.status === "skipped";
  const doneCount = ex.sets.filter((s) => s.isCompleted).length;
  let mainIndex = 0;
  let warmupIndex = 0;
  const lastWorking = [...ex.sets].reverse().find((s) => !s.parentSetId && s.setType !== "warmup");
  const childKind = ex.technique === "drop_set" ? "drop" : ex.technique === "rest_pause" ? "rest_pause" : ex.technique === "myo_reps" ? "myo" : null;
  const [notesOpen, setNotesOpen] = useState(!!ex.notes);
  const showsReps = ["weight_reps", "bodyweight_reps", "reps"].includes(tracking);
  // Nothing said twice: when the coach's note already says "as many reps as you can", the generic AMRAP line goes.
  const noteSaysIt = ex.technique === "amrap" && /as many/i.test(ex.programNotes ?? "");
  // Holds, carries, intervals and bodyweight work: what the best set was last time, in its own terms.
  const prevBest = tracking === "weight_reps" ? undefined : bestSet(ex.previous?.sets.filter((s) => s.setType !== "warmup") ?? [], tracking);
  const prevBestText = prevBest ? lastTimeText(prevBest, tracking, units) : null;
  const emitter = !label || !!current;

  // The how-to row: the user's choice wins; otherwise open on a first meeting until the first tick.
  const steps = ex.instructions ?? [];
  const primary = ex.primaryMuscles ?? [];
  const secondary = ex.secondaryMuscles ?? [];
  const hasHowTo = steps.length > 0 || primary.length > 0;
  const [howToChoice, setHowToChoice] = useState<boolean | null>(null);
  const howToOpen = howToChoice ?? (ex.previous == null && doneCount === 0);

  // The server sends `distanceM` for carries alongside `durationSec` for holds (see prescriptionFor).
  const prescription = ex.prescription as (NonNullable<WorkoutExerciseState["prescription"]> & { distanceM?: number | null }) | null;
  const carry = tracking === "distance" || !!prescription?.distanceM;
  const effort =
    prescription?.targetRir != null && !prescription.durationSec && tracking !== "duration" && !carry
      ? effortWords(w.settings.effortScale === "rpe" ? 10 - prescription.targetRir : prescription.targetRir, w.settings.effortScale)
      : "";
  // "3 carries of 15 m" for a carry; `prescriptionWords` covers sets of reps and timed holds.
  const prescriptionText = !prescription
    ? `${ex.sets.length} ${ex.sets.length === 1 ? "set" : "sets"}`
    : carry
      ? `${prescription.sets} ${prescription.sets === 1 ? "carry" : "carries"}${prescription.distanceM ? ` of ${prescription.distanceM} m` : ""}`
      : prescriptionWords(prescription);
  const restText = `rest ${restWords(ex.restSec ?? w.settings.restTimerDefaultSec)} between sets`;
  const tempo = tempoWords(ex.tempo);
  const muscles = ex.exercise.primaryMuscles.map((m) => m.replace(/_/g, " ")).join(", ");
  const equipment = EQUIPMENT_LABEL[ex.exercise.equipment] ?? ex.exercise.equipment.replace(/_/g, " ");

  // Session PR markers: sets that beat previous bests.
  const recordSetIds = useMemo(() => {
    if (tracking !== "weight_reps" && tracking !== "bodyweight_reps") return new Set<string>();
    if (!Object.keys(ex.bests).length) return new Set<string>();
    const done = ex.sets.filter((s) => s.isCompleted).map((s) => ({ ...s, completed: true }));
    return new Set(celebratable(detectRecords(done, ex.bests, { formula: w.settings.oneRmFormula, trackingType: tracking })).map((r) => r.setId).filter(Boolean) as string[]);
  }, [ex.sets, ex.bests, tracking, w.settings.oneRmFormula]);

  return (
    <article
      data-exercise-id={ex.id}
      aria-labelledby={`ex-${ex.id}`}
      className={cn("scroll-mt-24", label && "rounded-soft border bg-surface p-5", label && (current ? "border-line-strong" : "border-line"), skipped && "opacity-60")}
    >
      {/* Top line: what it works, and the actions. */}
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-label text-ink-2">
          {label ? <span className={cn("mr-2", current ? "text-signal-strong" : "text-ink")}>{label}</span> : null}
          {muscles}
          {muscles && equipment ? <span className="text-iron-650"> / </span> : null}
          {equipment}
        </p>
        <div className="-mr-2.5 flex shrink-0 items-center gap-1">
          {!readOnly ? (
            <Button variant="secondary" size="sm" className="h-11 gap-1.5 px-3 text-[11px]" icon={<ArrowLeftRight className="size-3.5" strokeWidth={2} />} onClick={onSubstitute} aria-label={`Substitute ${ex.exercise.name}`}>
              Substitute
            </Button>
          ) : null}
          <IconButton label={`How to do ${ex.exercise.name}`} onClick={onInfo}>
            <BookOpen className="size-5" strokeWidth={1.8} />
          </IconButton>
          <IconButton label="Exercise options" onClick={onMenu}>
            <MoreHorizontal className="size-5" />
          </IconButton>
        </div>
      </div>

      <h2 id={`ex-${ex.id}`} className={cn("mt-[18px] border-b border-line-faint pb-5 text-display text-ink [overflow-wrap:anywhere]", label ? "text-[44px]" : "text-[60px]")}>
        {ex.exercise.name}
      </h2>
      {ex.originalExercise ? <p className="mt-2 text-meta text-ink-3">Substituted for {ex.originalExercise.name}</p> : null}

      {/* How to do it: the body figure and three steps; a 56 px row until opened. */}
      {hasHowTo ? (
        <section aria-labelledby={`howto-${ex.id}`} className="mt-5 rounded-soft border border-line bg-surface">
          {howToOpen ? (
            <div className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-3.5 py-2.5 pl-2.5 pr-3.5">
              <div className="flex justify-center">{primary.length ? <MuscleFigure primary={primary} secondary={secondary} view={pickView(primary)} size={76} /> : <BookOpen className="size-6 text-ink-3" aria-hidden />}</div>
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p id={`howto-${ex.id}`} className="text-heading text-ink">
                    How to do it
                  </p>
                  <button type="button" aria-expanded onClick={() => setHowToChoice(false)} className="-my-2 -mr-2 inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:text-ink" aria-label="Hide how to do it">
                    <ChevronUp className="size-5" />
                  </button>
                </div>
                {steps.length ? (
                  <ol className="mt-1.5 list-decimal pl-4 text-[12px] leading-[1.45] text-iron-200">
                    {steps.slice(0, 3).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                ) : null}
                <button type="button" onClick={onInfo} className="mt-1.5 min-h-7 text-[12px] font-bold text-ink-2 hover:text-ink">
                  Cues and common mistakes
                </button>
              </div>
            </div>
          ) : (
            <button type="button" aria-expanded={false} onClick={() => setHowToChoice(true)} className="flex h-14 w-full items-center gap-3.5 px-2 text-left">
              <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-soft border border-tile-line bg-surface-2">
                {primary.length ? <MuscleFigure primary={primary} secondary={secondary} view={pickView(primary)} size={17} decorative /> : <BookOpen className="size-[18px] text-signal-strong" />}
              </span>
              <span id={`howto-${ex.id}`} className="flex-1 text-heading text-ink">
                How to do it
              </span>
              <ChevronDown className="mr-2 size-5 shrink-0 text-ink-2" aria-hidden />
            </button>
          )}
        </section>
      ) : null}

      {/* The prescription in words. */}
      <p className="mt-2.5 font-semicondensed text-[24px] font-black leading-none tracking-[0.02em] text-ink">
        {prescriptionText}
        <span className="ml-1.5 text-[13px] font-semibold tracking-normal text-ink-2" style={{ fontStretch: "100%" }}>
          {[effort, restText].filter(Boolean).join(", ")}
        </span>
      </p>
      {tempo ? <p className="mt-1.5 text-[12px] font-medium text-ink-2">{tempo}</p> : null}
      {ex.programNotes ? <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{ex.programNotes}</p> : null}

      {tracking === "weight_reps" ? (
        <>
          <div className="relative mt-[18px]">
            {emitter ? <PlasmaBlob blur={28} style={{ left: -30, top: -34, width: 230, height: 150 }} /> : null}
            <PillRow className="relative">
              <Pill
                tone="hot"
                grow={prevTop ? 1.3 : 1}
                lit
                label="Target"
                value={
                  rec?.weightKg ? (
                    <>
                      {formatWeightValue(rec.weightKg, units)} <span className={SMALL_UNIT}>{unit}</span> × {rec.reps} <span className={SMALL_UNIT}>reps</span>
                    </>
                  ) : (
                    <span className="font-semicondensed text-[22px] font-extrabold tracking-normal">Find your load</span>
                  )
                }
              />
              {prevTop ? <Pill label="Last time" value={`${formatWeightValue(prevTop.weightKg, units)} × ${prevTop.reps}`} /> : null}
            </PillRow>
          </div>
          {rec?.reason ? <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">{rec.reason}</p> : null}
        </>
      ) : prevBestText ? (
        <PillRow className="mt-[18px]">
          <Pill label="Last time" value={prevBestText} />
        </PillRow>
      ) : null}

      {ex.technique !== "none" && !noteSaysIt ? (
        <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">
          <span className="font-extrabold text-signal-strong">{TECHNIQUE_LABEL[ex.technique]}: </span>
          {techniqueHint(ex)}
        </p>
      ) : null}

      {skipped ? (
        <p className="mt-5 rounded-soft border border-line p-4 text-sm text-ink-2">Skipped for today. Use the options menu to bring it back.</p>
      ) : (
        <>
          <div className="mt-5">
            <div className={cn("grid gap-1 px-[7px] pb-2 text-center text-label text-ink-2", SET_COLS)}>
              <span>Set</span>
              <span>{labelFor(tracking)}</span>
              <span>{showsReps ? "Reps" : tracking === "distance" ? "Load" : ""}</span>
              <span>{showsReps ? (w.settings.effortScale === "rpe" ? "Effort" : "Left in tank") : ""}</span>
              <span>Log</span>
            </div>
            <ol className="flex flex-col gap-1.5" aria-label={`${ex.exercise.name} sets`}>
              {ex.sets.map((s) => {
                if (!s.parentSetId && s.setType !== "warmup") mainIndex++;
                if (s.setType === "warmup") warmupIndex++;
                const showChildCta = !readOnly && childKind && s.id === lastWorking?.id && s.isCompleted && !ex.sets.some((c) => c.parentSetId === s.id);
                return (
                  <li key={s.id}>
                    <SetRow
                      set={s}
                      index={mainIndex}
                      warmupIndex={warmupIndex}
                      tracking={tracking}
                      units={units}
                      effortScale={w.settings.effortScale}
                      isNext={!readOnly && nextSet?.id === s.id}
                      emitter={emitter}
                      isRecord={recordSetIds.has(s.id)}
                      onChange={(patch) => onChange(s, patch)}
                      onToggleComplete={() => onToggle(ex, s)}
                      onMenu={() => !readOnly && onSetMenu(s)}
                    />
                    {showChildCta ? (
                      <button
                        type="button"
                        onClick={() => onAddChild(s, childKind!)}
                        className="ml-5 mt-1.5 flex h-12 w-[calc(100%-1.25rem)] items-center justify-center gap-2 rounded-soft border border-dashed border-signal text-[13px] font-extrabold uppercase tracking-[0.08em] text-signal-strong transition-colors hover:bg-signal/8"
                      >
                        <Plus className="size-4" /> Add {childKind === "drop" ? "drop set" : childKind === "myo" ? "myo-rep mini-set" : "rest-pause set"}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
          {!readOnly ? (
            <Button variant="secondary" size="lg" icon={<Plus className="size-4" />} onClick={onAddSet} className="mt-3.5 w-full tracking-[0.06em]">
              Add set
            </Button>
          ) : null}
          {!readOnly && !notesOpen ? (
            <Button variant="quiet" size="md" onClick={() => setNotesOpen(true)} className="-ml-4 mt-1.5">
              Add note
            </Button>
          ) : null}
          {notesOpen ? <NotesField key={ex.id} label={`Notes for ${ex.exercise.name}`} value={ex.notes ?? ""} onSave={onNotes} readOnly={readOnly} /> : null}
        </>
      )}
    </article>
  );
}

function techniqueHint(ex: WorkoutExerciseState) {
  const c = ex.techniqueConfig ?? {};
  switch (ex.technique) {
    case "drop_set":
      return `on the last set, drop the weight about ${c.dropPercent ?? 20}% and keep going${c.drops ? ` (${c.drops} drop${c.drops > 1 ? "s" : ""})` : ""}.`;
    case "myo_reps":
      return `after the last set, rest ${c.intraRestSec ?? 15} sec and do ${c.miniSets ?? 3} mini-sets of ${c.miniReps ?? 4}.`;
    case "rest_pause":
      return `rest ${c.intraRestSec ?? 15} sec after the last set, then squeeze out more reps.`;
    case "isometric":
      return `hold for ${c.holdSec ?? 30} sec each set.`;
    case "amrap":
      return "last set: as many good reps as possible.";
    case "failure":
      return "take the last set to technical failure.";
    case "tempo":
      return `control the tempo ${ex.tempo ?? ""}.`;
    default:
      return "follow the coach's notes.";
  }
}

/** "45 s", "100 kg for 15 m", "18 cal", "12 reps", "+10 kg × 8": the unit always shown on the pill. */
function lastTimeText(s: Parameters<typeof setLabel>[0], tracking: string, units: WorkoutState["settings"]["units"]): string | null {
  const text = setLabel(s, tracking, units);
  if (text === "—") return null;
  if (tracking === "bodyweight_reps" && s.weightKg) return text.replace(" × ", ` ${weightUnit(units)} × `);
  return text;
}

/** Column heading for the first figure; the unit itself sits beside each value. */
function labelFor(t: string) {
  if (t === "duration") return "Seconds";
  if (t === "distance") return "Metres";
  if (t === "calories") return "Calories";
  if (t === "reps") return "";
  return "Weight";
}

export function NotesField({ label, value, onSave, readOnly }: { label: string; value: string; onSave: (v: string) => void; readOnly: boolean }) {
  const [v, setV] = useState(value);
  return (
    <Textarea
      aria-label={label}
      placeholder="How did it feel? Setup notes for next time…"
      value={v}
      readOnly={readOnly}
      maxLength={1000}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      className="mt-3 min-h-20 text-[15px]"
    />
  );
}

export function WorkoutNotes({ notes, onSave, readOnly }: { notes: string | null; onSave: (n: string) => void; readOnly: boolean }) {
  const [open, setOpen] = useState(!!notes);
  if (!open)
    return readOnly ? null : (
      <button type="button" onClick={() => setOpen(true)} className="mt-8 h-11 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-3 transition-colors hover:text-ink">
        Add a note to this workout
      </button>
    );
  return (
    <div className="mt-8 border-t border-line pt-5">
      <p className="text-label text-ink-2">Workout notes</p>
      <NotesField label="Workout notes" value={notes ?? ""} onSave={onSave} readOnly={readOnly} />
    </div>
  );
}
