"use client";

import { Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { LIMITS } from "@/domain/nutrition";

const STEP = 0.5;

/** Servings stepper: -/+ in half servings, or type any amount (e.g. 0.75). */
export function ServingsInput({ id, value, onChange, servingLabel }: { id: string; value: string; onChange: (v: string) => void; servingLabel?: string | null }) {
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(n);
  const bump = (dir: 1 | -1) => {
    const base = valid ? n : 1;
    const next = Math.round((base + dir * STEP) / STEP) * STEP;
    const clamped = Math.min(LIMITS.servings.max, Math.max(STEP, next));
    onChange(String(clamped));
  };
  return (
    <div>
      <Label htmlFor={id}>Servings{servingLabel ? <span className="normal-case tracking-normal text-ink-3"> of {servingLabel}</span> : null}</Label>
      <div className="flex items-center gap-2">
        <IconButton label="Fewer servings" framed onClick={() => bump(-1)} disabled={valid && n <= STEP}>
          <Minus className="size-5" />
        </IconButton>
        {/* Width and size on the wrapper / style: Input's own w-full and text size would win otherwise. */}
        <div className="w-24">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={LIMITS.servings.min}
          max={LIMITS.servings.max}
          step="any"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="text-center font-semicondensed font-black tnum"
          style={{ fontSize: 20 }}
          aria-invalid={!valid || n < LIMITS.servings.min || n > LIMITS.servings.max ? true : undefined}
        />
        </div>
        <IconButton label="More servings" framed onClick={() => bump(1)} disabled={valid && n >= LIMITS.servings.max}>
          <Plus className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}

export function parseServings(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= LIMITS.servings.min && n <= LIMITS.servings.max ? n : null;
}
