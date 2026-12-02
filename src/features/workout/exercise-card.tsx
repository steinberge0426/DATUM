"use client";

import { useMemo, useState } from "react";
import { BookOpen, History as HistoryIcon, MoreHorizontal, Plus } from "lucide-react";
import type { SetState, WorkoutExerciseState, WorkoutState } from "@/lib/workout-types";
import { SET_COLS, SetRow } from "./set-row";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/primitives";
import { Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { formatWeightValue } from "@/domain/units";
import { celebratable, detectRecords } from "@/domain/records";
import { EQUIPMENT_LABEL, prescriptionLabel, restLabel, setLine, TECHNIQUE_LABEL, tempoWords } from "@/lib/format";

/* One exercise in workout mode: its title row, prescription, previous / target figures and set table. */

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
  onHistory,
  onSubstitute,
  onMenu,
  onAddSet,
  onAddChild,
  onNotes,
}: {
  ex: WorkoutExerciseState;
  label: string | null;
  current?: boolean;
  w: WorkoutState;
  readOnly: boolean;
  onToggle: (ex: WorkoutExerciseState, set: SetState) => void;
  onChange: (set: SetState, patch: Partial<SetState>) => void;
  onSetMenu: (set: SetState) => void;
  onInfo: () => void;
  onHistory: () => void;
  onSubstitute: () => void;
  onMenu: () => void;
  onAddSet: () => void;
  onAddChild: (parent: SetState, kind: "drop" | "rest_pause" | "myo") => void;
  onNotes: (n: string) => void;
}) {
  const units = w.settings.units;
  const rec = ex.recommendation;
  const prevTop = ex.previous?.sets.filter((s) => s.setType !== "warmup").sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
  const nextSet = ex.sets.find((s) => !s.isCompleted);
  const skipped = ex.status === "skipped";
  let mainIndex = 0;
  let warmupIndex = 0;
  const lastWorking = [...ex.sets].reverse().find((s) => !s.parentSetId && s.setType !== "warmup");
  const childKind = ex.technique === "drop_set" ? "drop" : ex.technique === "rest_pause" ? "rest_pause" : ex.technique === "myo_reps" ? "myo" : null;
  const [notesOpen, setNotesOpen] = useState(!!ex.notes);
  const showsReps = ["weight_reps", "bodyweight_reps", "reps"].includes(ex.exercise.trackingType);
  const effortTarget =
    ex.prescription?.targetRir != null && !ex.prescription.durationSec && ex.exercise.trackingType !== "duration"
      ? w.settings.effortScale === "rpe"
        ? `RPE ${10 - ex.prescription.targetRir}`
        : `${ex.prescription.targetRir} RIR`
      : null;
  const muscles = ex.exercise.primaryMuscles.map((m) => m.replace(/_/g, " ")).join(" · ");
  const equipment = EQUIPMENT_LABEL[ex.exercise.equipment] ?? ex.exercise.equipment.replace(/_/g, " ");
  const tempo = tempoWords(ex.tempo);

  // Session PR markers: sets that beat previous bests.
  const recordSetIds = useMemo(() => {
    const t = ex.exercise.trackingType;
    if (t !== "weight_reps" && t !== "bodyweight_reps") return new Set<string>();
    if (!Object.keys(ex.bests).length) return new Set<string>();
    const done = ex.sets.filter((s) => s.isCompleted).map((s) => ({ ...s, completed: true }));
    return new Set(celebratable(detectRecords(done, ex.bests, { formula: w.settings.oneRmFormula, trackingType: t })).map((r) => r.setId).filter(Boolean) as string[]);
  }, [ex.sets, ex.bests, ex.exercise.trackingType, w.settings.oneRmFormula]);

  return (
    <article
      data-exercise-id={ex.id}
      aria-labelledby={`ex-${ex.id}`}
      className={cn("scroll-mt-20", label && "rounded-soft border bg-surface p-5 shadow-raise", label && (current ? "border-line-strong" : "border-line"), skipped && "opacity-60")}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-2">
          {label ? <span className={cn("font-semicondensed text-[20px] font-black leading-none", current ? "text-signal" : "text-ink-2")}>{label}</span> : null}
          <p className="text-label text-ink-2">
            {muscles}
            {muscles && equipment ? <span className="text-ink-3"> / </span> : null}
            {equipment}
          </p>
          {label ? <Chip tone={current ? "solid" : "neutral"}>{current ? "Now" : "Then"}</Chip> : null}
        </div>
        <div className="-mr-2.5 flex shrink-0 items-center">
          <IconButton label={`How to do ${ex.exercise.name}`} onClick={onInfo}><BookOpen className="size-5" /></IconButton>
          <IconButton label={`${ex.exercise.name} history`} onClick={onHistory}><HistoryIcon className="size-5" /></IconButton>
          {!readOnly ? <IconButton label="Exercise options" onClick={onMenu}><MoreHorizontal className="size-5" /></IconButton> : null}
        </div>
      </div>
      <h2 id={`ex-${ex.id}`} className={cn("text-display mt-2.5 [overflow-wrap:anywhere]", label ? "text-[44px]" : "text-[52px] sm:text-[64px]")}>
        {ex.exercise.name}
      </h2>
      {ex.originalExercise ? <p className="mt-2 text-xs text-ink-3">Substituted for {ex.originalExercise.name}</p> : null}
      <p className="mt-3.5 font-semicondensed text-[26px] font-black uppercase leading-none tracking-[0.02em] tnum">
        {ex.prescription ? prescriptionLabel(ex.prescription) : `${ex.sets.length} sets`}
        <span className="ml-1.5 text-[13px] font-semibold tracking-normal text-ink-2" style={{ fontStretch: "100%" }}>
          {effortTarget ? `· ${effortTarget} ` : ""}· Rest {restLabel(ex.restSec ?? w.settings.restTimerDefaultSec)}
        </span>
      </p>

      {ex.technique !== "none" ? (
        <div className="mt-5 rounded-soft border border-line bg-surface bar-left px-4.5 py-4">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-signal">{TECHNIQUE_LABEL[ex.technique]}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-2 first-letter:uppercase">{techniqueHint(ex)}</p>
        </div>
      ) : null}
      {ex.programNotes ? <p className="mt-3.5 text-sm leading-relaxed text-ink-2">{ex.programNotes}</p> : null}

      {ex.exercise.trackingType === "weight_reps" ? (
        <>
          <dl className="mt-5 grid grid-cols-2 border-y border-line">
            <div className="border-r border-line py-3.5 pr-3">
              <dt className="text-label text-ink-2">Previous</dt>
              <dd className="mt-1.5 font-condensed text-[40px] font-black leading-[0.9] tnum">{prevTop ? setLine(prevTop.weightKg, prevTop.reps, units) : "—"}</dd>
            </div>
            <div className="py-3.5 pl-4">
              <dt className="text-label text-signal">Target</dt>
              <dd className={cn("mt-1.5 font-black leading-[0.9] tnum", rec?.weightKg ? "font-condensed text-[40px]" : "text-display text-[26px]")}>
                {rec?.weightKg ? `${formatWeightValue(rec.weightKg, units)} × ${rec.reps}` : "Find your load"}
              </dd>
            </div>
          </dl>
          {rec?.reason ? <p className="mt-3.5 text-[13px] leading-relaxed text-ink-2">{rec.reason}</p> : null}
        </>
      ) : null}

      {/* The tempo as one sentence (design review D-7): no meter, no pacer. */}
      {tempo ? <p className="mt-3.5 text-[13px] leading-relaxed text-ink-2">{tempo}</p> : null}

      {skipped ? (
        <p className="mt-5 rounded-soft border border-dashed border-line-strong p-4 text-sm text-ink-2">Skipped for today. Use the options menu to bring it back.</p>
      ) : (
        <>
          {/* Inside a superset card the table bleeds to the card edges so the figure columns keep their width on a phone. */}
          <div className={cn("mt-6", label && "-mx-5")}>
          <div className={cn("text-label grid gap-x-2 pb-2.5 pl-3 text-ink-2", SET_COLS)}>
            <span>Set</span>
            <span className="text-center">{labelFor(ex.exercise.trackingType)}</span>
            <span className="text-center">{showsReps ? "Reps" : ""}</span>
            <span>{showsReps ? (w.settings.effortScale === "rpe" ? "RPE" : "RIR") : ""}</span>
            <span className="text-right">Log</span>
          </div>
          <ol className="border-t border-line" aria-label={`${ex.exercise.name} sets`}>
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
                    tracking={ex.exercise.trackingType}
                    units={units}
                    effortScale={w.settings.effortScale}
                    isNext={!readOnly && nextSet?.id === s.id}
                    isRecord={recordSetIds.has(s.id)}
                    onChange={(patch) => onChange(s, patch)}
                    onToggleComplete={() => onToggle(ex, s)}
                    onMenu={() => !readOnly && onSetMenu(s)}
                  />
                  {showChildCta ? (
                    <button
                      type="button"
                      onClick={() => onAddChild(s, childKind!)}
                      className="ml-7 mt-3 flex h-13 w-[calc(100%-1.75rem)] items-center justify-center gap-2 rounded-soft border border-dashed border-signal text-[13px] font-extrabold uppercase tracking-[0.08em] text-signal-soft transition-colors hover:bg-signal/8"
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
            <div className="mt-3.5 flex gap-2">
              <Button variant="secondary" size="lg" icon={<Plus className="size-4" />} onClick={onAddSet} className="flex-1 px-3">
                Add set
              </Button>
              <Button variant="secondary" size="lg" onClick={onSubstitute} aria-label={`Substitute ${ex.exercise.name}`} className="flex-1 px-3">
                Substitute
              </Button>
            </div>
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
      return `after the last set, rest ${c.intraRestSec ?? 15} s and do ${c.miniSets ?? 3} mini-sets of ${c.miniReps ?? 4}.`;
    case "rest_pause":
      return `rest ${c.intraRestSec ?? 15} s after the last set, then squeeze out more reps.`;
    case "isometric":
      return `hold for ${c.holdSec ?? 30} s each set.`;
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
