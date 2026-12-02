"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, Minus, MoreHorizontal, Plus } from "lucide-react";
import type { SetState } from "@/lib/workout-types";
import type { TrackingType } from "@/server/db/schema";
import { displayWeight, toKg, type UnitSystem } from "@/domain/units";
import { repRange, SET_TYPE_LABEL, SET_TYPE_SHORT } from "@/lib/format";
import { Chip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

export type SetRowProps = {
  set: SetState;
  index: number; // 1-based among main sets
  /** 1-based among this exercise's warm-up sets, so each warm-up row has a distinct accessible name. */
  warmupIndex?: number;
  tracking: TrackingType;
  units: UnitSystem;
  effortScale: "rir" | "rpe";
  isNext: boolean;
  isRecord?: boolean;
  onChange: (patch: Partial<SetState>) => void;
  onToggleComplete: () => void;
  onMenu: () => void;
};

/*
 * The set table: SET / WEIGHT / REPS / RIR / LOG. One template drives the head row (in the
 * exercise card) and every set row, so heads and figures share their columns. Child rows (drops,
 * myo, rest-pause) indent and narrow the number column.
 */
export const SET_COLS = "grid-cols-[52px_minmax(0,1fr)_minmax(0,1fr)_56px_64px]";
export const CHILD_COLS = "grid-cols-[32px_minmax(0,1fr)_minmax(0,1fr)_56px_64px]";
const COLS = SET_COLS;

function NumberField({
  value,
  onCommit,
  label,
  step,
  decimals,
  suffix,
  placeholder = "—",
  disabled,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  step: number;
  decimals: boolean;
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string>(value == null ? "" : String(value));
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!focused) setDraft(value == null ? "" : String(value));
  }, [value, focused]);

  const commit = (raw: string) => {
    const cleaned = raw.replace(",", ".").trim();
    if (cleaned === "") {
      if (value != null) onCommit(null); // leaving an already-empty field is not an edit (V-10)
      return;
    }
    const n = Number(cleaned);
    if (Number.isFinite(n) && n >= 0) {
      const next = decimals ? Math.round(n * 100) / 100 : Math.round(n);
      if (next !== value) onCommit(next);
    } else setDraft(value == null ? "" : String(value));
  };

  const bump = (dir: 1 | -1) => {
    const base = draft === "" ? 0 : Number(draft.replace(",", ".")) || 0;
    const next = Math.max(0, Math.round((base + dir * step) * 100) / 100);
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <div className={cn("relative flex min-w-0 items-baseline border-b transition-colors", focused ? "border-signal" : "border-line-strong", disabled && "opacity-80")}>
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Decrease ${label}`}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => bump(-1)}
        className="hidden w-11 shrink-0 items-center justify-center self-stretch text-ink-3 hover:text-ink sm:flex"
      >
        <Minus className="size-4" />
      </button>
      <input
        ref={ref}
        aria-label={label}
        inputMode={decimals ? "decimal" : "numeric"}
        enterKeyHint="done"
        autoComplete="off"
        value={draft}
        placeholder={placeholder}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          setFocused(false);
          commit(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "ArrowUp") {
            e.preventDefault();
            bump(1);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            bump(-1);
          }
        }}
        onChange={(e) => setDraft(e.target.value)}
        className="h-14 min-w-0 flex-1 bg-transparent text-center font-condensed text-[30px] font-black leading-none tnum text-ink outline-none placeholder:text-ink-3"
      />
      {/* Unit sits on the figure's baseline, like the logged readout; never under the digits. */}
      {suffix ? <span className="pointer-events-none shrink-0 pr-1 text-[10px] font-semibold uppercase text-ink-2">{suffix}</span> : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Increase ${label}`}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => bump(1)}
        className="hidden w-11 shrink-0 items-center justify-center self-stretch text-ink-3 hover:text-ink sm:flex"
      >
        <Plus className="size-4" />
      </button>
      {focused ? (
        // Phone: quick steppers float above the field while typing (no tiny inline buttons).
        <div className="absolute -top-12 left-1/2 z-20 flex -translate-x-1/2 rounded-soft border border-line-strong bg-surface-3 shadow-float sm:hidden">
          <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={() => bump(-1)} className="h-11 w-14 text-[13px] font-extrabold tnum text-ink" aria-label={`Decrease ${label} by ${step}`}>
            −{step}
          </button>
          <span className="w-px bg-[var(--line-strong)]" />
          <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={() => bump(1)} className="h-11 w-14 text-[13px] font-extrabold tnum text-ink" aria-label={`Increase ${label} by ${step}`}>
            +{step}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SetRowImpl({ set, index, warmupIndex, tracking, units, effortScale, isNext, isRecord, onChange, onToggleComplete, onMenu }: SetRowProps) {
  const unit = units === "imperial" ? "lb" : "kg";
  const weightStep = units === "imperial" ? 5 : 2.5;
  const isChild = !!set.parentSetId;
  const typeShort = SET_TYPE_SHORT[set.setType] ?? "";
  const label = set.setType === "warmup" ? "W" : isChild ? typeShort || "↳" : String(index);
  // Accessible name: "warm-up 1", "2", "drop after 2". Visible labels repeat ("W", "D"); names must not.
  const name = set.setType === "warmup" ? `warm-up ${warmupIndex ?? ""}`.trim() : isChild ? `${(SET_TYPE_LABEL[set.setType] ?? "child").toLowerCase()} after ${index}` : label;
  const done = set.isCompleted;
  const showWeight = tracking === "weight_reps" || tracking === "bodyweight_reps";
  const showReps = tracking === "weight_reps" || tracking === "bodyweight_reps" || tracking === "reps";
  const target =
    tracking === "duration"
      ? set.durationSec
        ? `${set.durationSec} s`
        : ""
      : set.targetRepsMin != null || set.targetRepsMax != null
        ? `${repRange(set.targetRepsMin, set.targetRepsMax)} reps`
        : "";
  const repsTarget = set.targetRepsMin != null || set.targetRepsMax != null ? repRange(set.targetRepsMin, set.targetRepsMax) : undefined;
  // Set-type tag on its own line under the figures (never over the weight): "TOP SET", "DROP", "AMRAP"…
  const tag = isChild || (set.setType !== "working" && set.setType !== "warmup") ? SET_TYPE_LABEL[set.setType] : null;

  return (
    <div
      className={cn(
        "relative grid items-center gap-x-2 border-b border-line transition-[background-color] duration-200",
        isChild ? cn(CHILD_COLS, "ml-5 py-0.5") : cn(COLS, "py-2"),
        done && "bar-left",
        isNext && "bg-surface-2",
      )}
      data-set-id={set.id}
    >
      <button
        type="button"
        onClick={onMenu}
        aria-label={`Set ${name} options${set.setType !== "working" ? `, ${SET_TYPE_LABEL[set.setType]}` : ""}`}
        className={cn(
          "flex h-14 items-center justify-start rounded-soft pl-3 font-semicondensed font-black leading-none hover:bg-surface-3",
          isChild ? "text-[16px]" : "text-[22px]",
          done ? "text-signal" : set.setType === "warmup" || isChild ? "text-ink-2" : "text-ink",
        )}
      >
        {label}
      </button>

      {showWeight ? (
        done ? (
          <Readout value={set.weightKg ? String(displayWeight(set.weightKg, units)) : tracking === "bodyweight_reps" ? "BW" : "—"} suffix={set.weightKg ? unit : undefined} />
        ) : (
          <NumberField
            label={`Set ${name} weight in ${unit}`}
            value={displayWeight(set.weightKg, units)}
            onCommit={(v) => onChange({ weightKg: v == null ? null : toKg(v, units) })}
            step={weightStep}
            decimals
            suffix={tracking === "bodyweight_reps" ? `+${unit}` : unit}
          />
        )
      ) : tracking === "duration" ? (
        done ? (
          <Readout value={set.durationSec != null ? String(set.durationSec) : "—"} suffix="sec" />
        ) : (
          <NumberField label={`Set ${name} duration in seconds`} value={set.durationSec} onCommit={(v) => onChange({ durationSec: v })} step={5} decimals={false} suffix="sec" />
        )
      ) : tracking === "calories" ? (
        done ? (
          <Readout value={set.calories != null ? String(set.calories) : "—"} suffix="cal" />
        ) : (
          <NumberField label={`Set ${name} calories`} value={set.calories} onCommit={(v) => onChange({ calories: v })} step={1} decimals={false} suffix="cal" />
        )
      ) : (
        done ? (
          <Readout value={set.distanceM != null ? String(set.distanceM) : "—"} suffix="m" />
        ) : (
          <NumberField label={`Set ${name} distance in metres`} value={set.distanceM} onCommit={(v) => onChange({ distanceM: v })} step={10} decimals={false} suffix="m" />
        )
      )}

      {showReps ? (
        done ? (
          <Readout value={set.reps != null ? String(set.reps) : "—"} />
        ) : (
          <NumberField label={`Set ${name} reps`} value={set.reps} onCommit={(v) => onChange({ reps: v })} step={1} decimals={false} placeholder={repsTarget} />
        )
      ) : (
        <span className="text-center text-[12px] font-semibold text-ink-3">{target}</span>
      )}

      {/* RIR / RPE: the logged effort, or the prescribed effort dimmed until the set is ticked. */}
      <span className={cn("font-semicondensed text-[22px] font-extrabold leading-none tnum", done && (set.rir != null || set.rpe != null) ? "text-ink" : "text-ink-3")}>
        {done && (set.rir != null || set.rpe != null) ? (
          <>
            <span className="sr-only">{effortScale === "rpe" ? "RPE " : "RIR "}</span>
            {effortScale === "rpe" ? set.rpe ?? 10 - (set.rir ?? 0) : set.rir ?? 10 - (set.rpe ?? 10)}
          </>
        ) : set.targetRir != null && showReps ? (
          <>
            <span className="sr-only">Target {effortScale === "rpe" ? "RPE " : "RIR "}</span>
            {effortScale === "rpe" ? 10 - set.targetRir : set.targetRir}
          </>
        ) : (
          "—"
        )}
      </span>

      <button
        type="button"
        onClick={onToggleComplete}
        aria-pressed={done}
        aria-label={done ? `Set ${name} completed. Tap to undo.` : `Complete set ${name}`}
        className={cn(
          "flex size-14 items-center justify-center justify-self-end rounded-soft transition-[background-color,color,border-color,transform] duration-150 active:scale-90",
          done ? "border border-signal bg-signal text-signal-ink" : isNext ? "border-2 border-chalk text-ink" : "border border-line text-ink-3 hover:border-line-strong hover:text-ink",
        )}
      >
        <Check className="size-6" strokeWidth={3} />
      </button>

      {tag ? <span className={cn("col-span-full -mt-1 pb-1.5 pl-3 text-[10px] font-extrabold uppercase tracking-[0.1em]", isChild ? "text-signal-soft" : "text-ink-2")}>{tag}</span> : null}

      {done && (showReps || tracking === "duration") && set.setType !== "warmup" && tracking !== "duration" ? (
        <EffortPicker
          setName={name}
          scale={effortScale}
          rir={set.rir}
          rpe={set.rpe}
          onPick={(v) => onChange(effortScale === "rpe" ? { rpe: v, rir: Math.max(0, 10 - v) } : { rir: v, rpe: 10 - v })}
          isRecord={isRecord}
          note={set.note}
          onMenu={onMenu}
        />
      ) : null}
    </div>
  );
}

function Readout({ value, suffix }: { value: string; suffix?: string }) {
  return (
    <div className="flex h-14 items-baseline justify-center gap-1">
      <span className="font-condensed text-[34px] font-black leading-none tnum">{value}</span>
      {suffix ? <span className="text-[11px] font-semibold uppercase text-ink-2">{suffix}</span> : null}
    </div>
  );
}

function EffortPicker({
  setName,
  scale,
  rir,
  rpe,
  onPick,
  isRecord,
  note,
  onMenu,
}: {
  setName: string;
  scale: "rir" | "rpe";
  rir: number | null;
  rpe: number | null;
  onPick: (v: number) => void;
  isRecord?: boolean;
  note: string | null;
  onMenu: () => void;
}) {
  const options = scale === "rpe" ? [6, 7, 8, 9, 10] : [0, 1, 2, 3, 4];
  const current = scale === "rpe" ? rpe : rir;
  return (
    <div className="col-span-full mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-2 pl-3 pr-1">
      <span className="text-label text-ink-2">
        {scale === "rpe" ? "RPE" : "Reps left"}
      </span>
      <div role="radiogroup" aria-label={`${scale === "rpe" ? "Rate of perceived exertion" : "Reps in reserve"} for set ${setName}`} className="flex gap-1">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={current === o}
            onClick={() => onPick(o)}
            className={cn(
              "h-11 min-w-11 rounded-soft px-2 font-condensed text-[18px] font-black tnum transition-colors",
              current === o ? "bg-chalk text-iron-950" : "text-ink-2 hover:bg-surface-3 hover:text-ink",
            )}
          >
            {scale === "rir" && o === 4 ? "4+" : o}
          </button>
        ))}
      </div>
      {isRecord ? (
        <Chip tone="signal" className="ml-auto">
          Personal record
        </Chip>
      ) : null}
      {note ? (
        <button type="button" onClick={onMenu} className="w-full truncate text-left text-xs text-ink-2 hover:text-ink">
          Note: {note}
        </button>
      ) : null}
    </div>
  );
}

export const SetRow = memo(SetRowImpl);

export function SetMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Exercise options" className="inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink">
      <MoreHorizontal className="size-5" />
    </button>
  );
}
