"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, Minus, MoreHorizontal, Plus } from "lucide-react";
import type { SetState } from "@/lib/workout-types";
import type { TrackingType } from "@/server/db/schema";
import { displayWeight, toKg, type UnitSystem } from "@/domain/units";
import { repRange, SET_TYPE_LABEL, SET_TYPE_SHORT } from "@/lib/format";
import { Chip } from "@/components/ui/primitives";
import { PlasmaBlob } from "@/components/ui/plasma";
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
  /** Whether this card is the one that emits light (the next row's halo and lit tick). */
  emitter?: boolean;
  isRecord?: boolean;
  onChange: (patch: Partial<SetState>) => void;
  onToggleComplete: () => void;
  onMenu: () => void;
};

/*
 * The set table: SET / WEIGHT / REPS / LEFT IN TANK / LOG on five centred columns. One template
 * drives the head row (in the exercise card) and every set row, so heads and figures share their
 * centres. Each row is its own 58 px soft rectangle: logged rows carry the 3 px filament, the next
 * row sits a shade lighter with a breathing halo, rows to come stay quiet.
 */
export const SET_COLS = "grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)]";
/** Child rows (drops, myo, rest-pause) indent; the columns stay the same so figures line up. */
export const CHILD_COLS = SET_COLS;

const FIGURE = "font-condensed text-[28px] font-black leading-none tnum";

/** The server's ceilings for a set (src/server/services/workouts.ts `applySetUpsert`): the field never shows more than it keeps. */
const LIMITS = { weightKg: 1000, reps: 1000, durationSec: 86_400, distanceM: 1_000_000, calories: 10_000 } as const;

function NumberField({
  value,
  onCommit,
  label,
  step,
  decimals,
  suffix,
  placeholder = "—",
  disabled,
  max,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  step: number;
  decimals: boolean;
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
  /** The most the server stores (it clamps silently); the field shows the same ceiling instead of a value a reload would shrink. */
  max: number;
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
      const next = Math.min(max, decimals ? Math.round(n * 100) / 100 : Math.round(n));
      if (next !== value) onCommit(next);
      else if (next !== n) setDraft(String(next)); // typed past the ceiling: show what is kept
    } else setDraft(value == null ? "" : String(value));
  };

  const bump = (dir: 1 | -1) => {
    const base = draft === "" ? 0 : Number(draft.replace(",", ".")) || 0;
    const next = Math.min(max, Math.max(0, Math.round((base + dir * step) * 100) / 100));
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <div className={cn("relative flex min-w-0 items-baseline border-b transition-colors", focused ? "border-signal" : "border-line-faint", disabled && "opacity-80")}>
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
        className={cn("h-12 min-w-0 flex-1 bg-transparent text-center text-ink outline-none placeholder:text-ink-3", FIGURE)}
      />
      {/* Unit sits on the figure's baseline, like the logged readout; never under the digits. */}
      {suffix ? <span className="pointer-events-none shrink-0 pr-0.5 text-[11px] font-semibold uppercase text-ink-2">{suffix}</span> : null}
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

function SetRowImpl({ set, index, warmupIndex, tracking, units, effortScale, isNext, emitter = true, isRecord, onChange, onToggleComplete, onMenu }: SetRowProps) {
  const unit = units === "imperial" ? "lb" : "kg";
  const weightStep = units === "imperial" ? 5 : 2.5;
  const isChild = !!set.parentSetId;
  const isWarmup = set.setType === "warmup";
  const typeShort = SET_TYPE_SHORT[set.setType] ?? "";
  const label = isWarmup ? "Warm" : isChild ? typeShort || "↳" : String(index).padStart(2, "0");
  // Accessible name: "warm-up 1", "2", "drop after 2". Visible labels repeat ("Warm", "D"); names must not.
  const name = isWarmup ? `warm-up ${warmupIndex ?? ""}`.trim() : isChild ? `${(SET_TYPE_LABEL[set.setType] ?? "child").toLowerCase()} after ${index}` : String(index);
  const done = set.isCompleted;
  const showWeight = tracking === "weight_reps" || tracking === "bodyweight_reps";
  const showReps = tracking === "weight_reps" || tracking === "bodyweight_reps" || tracking === "reps";
  const target =
    tracking === "duration"
      ? set.durationSec
        ? `${set.durationSec} sec`
        : ""
      : set.targetRepsMin != null || set.targetRepsMax != null
        ? `${repRange(set.targetRepsMin, set.targetRepsMax)} reps`
        : "";
  const repsTarget = set.targetRepsMin != null || set.targetRepsMax != null ? repRange(set.targetRepsMin, set.targetRepsMax) : undefined;
  // Set-type tag on its own line under the figures (never over the weight): "TOP SET", "DROP", "AMRAP"…
  const tag = isChild || (set.setType !== "working" && !isWarmup) ? SET_TYPE_LABEL[set.setType] : null;
  const effortLogged = done && (set.rir != null || set.rpe != null);

  return (
    <div
      className={cn(
        "relative rounded-soft border transition-[background-color,border-color] duration-200 focus-within:z-10",
        done ? "border-logged-line bg-surface" : isNext ? "border-line-strong bg-surface-2" : "border-line bg-surface",
        isChild && "ml-5",
      )}
      data-set-id={set.id}
    >
      {/* Light stays inside the row's corners; the inputs' floating steppers sit above in the layer after. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-soft">
        {done ? <span className="absolute inset-y-0 left-0 w-[3px] bg-signal shadow-halo" /> : null}
        {isNext && emitter ? <PlasmaBlob motion="breathe" blur={26} style={{ left: -60, top: -46, width: 200, height: 150 }} /> : null}
      </div>

      <div className={cn("relative grid min-h-[58px] items-center gap-1 px-1.5", isChild ? CHILD_COLS : SET_COLS)}>
        <button
          type="button"
          onClick={onMenu}
          aria-label={`Set ${name} options${set.setType !== "working" ? `, ${SET_TYPE_LABEL[set.setType]}` : ""}`}
          className={cn(
            "flex h-11 min-w-0 items-center justify-center rounded-soft font-semicondensed font-black leading-none hover:bg-surface-3",
            isWarmup ? "text-[10px] uppercase tracking-[0.08em]" : isChild ? "text-[14px]" : "text-[18px]",
            done ? "text-signal-strong" : isWarmup || isChild ? "text-ink-2" : "text-ink",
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
              max={displayWeight(LIMITS.weightKg, units)!}
            />
          )
        ) : tracking === "duration" ? (
          done ? (
            <Readout value={set.durationSec != null ? String(set.durationSec) : "—"} suffix="sec" />
          ) : (
            <NumberField label={`Set ${name} duration in seconds`} value={set.durationSec} onCommit={(v) => onChange({ durationSec: v })} step={5} decimals={false} suffix="sec" max={LIMITS.durationSec} />
          )
        ) : tracking === "calories" ? (
          done ? (
            <Readout value={set.calories != null ? String(set.calories) : "—"} suffix="cal" />
          ) : (
            <NumberField label={`Set ${name} calories`} value={set.calories} onCommit={(v) => onChange({ calories: v })} step={1} decimals={false} suffix="cal" max={LIMITS.calories} />
          )
        ) : done ? (
          <Readout value={set.distanceM != null ? String(set.distanceM) : "—"} suffix="m" />
        ) : (
          <NumberField label={`Set ${name} distance in metres`} value={set.distanceM} onCommit={(v) => onChange({ distanceM: v })} step={10} decimals={false} suffix="m" max={LIMITS.distanceM} />
        )}

        {showReps ? (
          done ? (
            <Readout value={set.reps != null ? String(set.reps) : "—"} />
          ) : (
            <NumberField label={`Set ${name} reps`} value={set.reps} onCommit={(v) => onChange({ reps: v })} step={1} decimals={false} placeholder={repsTarget} max={LIMITS.reps} />
          )
        ) : tracking === "distance" ? (
          // Carries: the load in the third column (optional; empty for an unloaded sled or run).
          done ? (
            <Readout value={set.weightKg ? String(displayWeight(set.weightKg, units)) : "—"} suffix={set.weightKg ? unit : undefined} />
          ) : (
            <NumberField
              label={`Set ${name} load in ${unit}`}
              value={displayWeight(set.weightKg, units)}
              onCommit={(v) => onChange({ weightKg: v == null ? null : toKg(v, units) })}
              step={weightStep}
              decimals
              suffix={unit}
              max={displayWeight(LIMITS.weightKg, units)!}
            />
          )
        ) : (
          <span className="text-center text-[12px] font-semibold text-ink-3">{target}</span>
        )}

        {/* Left in tank / effort: the logged value, or the prescribed one dimmed until the set is ticked. */}
        <span className={cn("text-center font-semicondensed text-[18px] font-extrabold leading-none tnum", effortLogged ? "text-ink" : "text-ink-3")}>
          {effortLogged ? (
            <>
              <span className="sr-only">{effortScale === "rpe" ? "RPE " : "RIR "}</span>
              {effortScale === "rpe" ? (set.rpe ?? 10 - (set.rir ?? 0)) : (set.rir ?? 10 - (set.rpe ?? 10))}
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
            "relative flex size-[46px] items-center justify-center justify-self-center rounded-soft transition-[background-color,color,box-shadow,transform] duration-150 active:scale-90",
            done
              ? "bg-signal text-signal-ink shadow-cta"
              : isNext
                ? "border-2 border-core text-core shadow-[0_0_0_1px_var(--color-signal-strong),0_0_18px_2px_rgb(61_126_255/var(--glow-a)),inset_0_0_10px_rgb(220_232_255/0.14)]"
                : "border border-line text-ink-3 hover:border-line-strong hover:text-ink",
          )}
        >
          <Check className="size-5" strokeWidth={3} />
        </button>
      </div>

      {tag ? <p className={cn("relative -mt-1.5 px-3 pb-2 text-[10px] font-extrabold uppercase tracking-[0.1em]", isChild ? "text-signal-strong" : "text-ink-2")}>{tag}</p> : null}

      {done && (showReps || tracking === "duration") && !isWarmup && tracking !== "duration" ? (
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
    <div className="flex min-w-0 items-baseline justify-center gap-1 whitespace-nowrap">
      <span className={cn(FIGURE, "text-ink")}>{value}</span>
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
    <div className="relative mx-1.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-1.5 pl-2 pr-1">
      <span className="text-label text-ink-2">{scale === "rpe" ? "Effort" : "Left in tank"}</span>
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
