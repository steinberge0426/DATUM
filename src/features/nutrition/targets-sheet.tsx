"use client";

import Link from "next/link";
import { useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Target } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { LIMITS, macroCalories, type Macros, type TargetEstimate } from "@/domain/nutrition";
import { saveTargetsAction } from "@/app/(app)/nutrition/actions";
import { fmtKcal } from "./format";

export type TargetsSheetProps = {
  targets: Macros | null;
  estimate: (TargetEstimate & { weighInLabel: string; weightLabel: string }) | null;
  label: string;
  variant?: ButtonVariant;
  className?: string;
};

type Values = Record<keyof Macros, string>;

const toValues = (m: Macros | null): Values => ({
  calories: m ? String(m.calories) : "",
  proteinG: m ? String(m.proteinG) : "",
  carbsG: m ? String(m.carbsG) : "",
  fatG: m ? String(m.fatG) : "",
});

export function TargetsButton({ targets, estimate, label, variant = "secondary", className }: TargetsSheetProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)} className={className} icon={variant === "quiet" ? <Target className="size-4" /> : undefined}>
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Daily targets" description="Used for what is left today and your weekly balance.">
        {open ? <TargetsForm targets={targets} estimate={estimate} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}

function TargetsForm({ targets, estimate, onDone }: Pick<TargetsSheetProps, "targets" | "estimate"> & { onDone: () => void }) {
  const toast = useToast();
  const [values, setValues] = useState<Values>(() => toValues(targets));
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();

  const n = (s: string) => (s.trim() === "" ? 0 : Number(s));
  const implied = macroCalories({ proteinG: n(values.proteinG), carbsG: n(values.carbsG), fatG: n(values.fatG) });
  const cal = n(values.calories);
  const gap = cal ? implied - cal : 0;

  const set = (k: keyof Macros) => (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveTargetsAction(values);
      if (!res.ok) {
        setError(res.error);
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      toast.push({ tone: "ok", title: res.message ?? "Targets saved" });
      onDone();
    });
  }

  const field = (k: keyof Macros, label: string, unit: string, limits: { min: number; max: number }) => (
    <Field label={`${label} (${unit})`} htmlFor={`target-${k}`} error={fieldErrors[k]}>
      <Input
        id={`target-${k}`}
        name={k}
        inputMode="numeric"
        type="number"
        min={limits.min}
        max={limits.max}
        step={1}
        required
        value={values[k]}
        onChange={set(k)}
        aria-invalid={fieldErrors[k] ? true : undefined}
        aria-describedby={fieldErrors[k] ? `target-${k}-error` : undefined}
        className="tnum"
      />
    </Field>
  );

  return (
    <form id="targets-form" onSubmit={submit} className="space-y-5" noValidate>
      <FormError message={error} />
      {field("calories", "Calories", "kcal", LIMITS.targetCalories)}
      <div className="grid grid-cols-3 gap-3">
        {field("proteinG", "Protein", "g", LIMITS.targetProtein)}
        {field("carbsG", "Carbs", "g", LIMITS.targetCarbs)}
        {field("fatG", "Fat", "g", LIMITS.targetFat)}
      </div>
      <p className="text-sm text-ink-2 tnum" aria-live="polite">
        Your macros add up to {fmtKcal(implied)} kcal
        {cal && Math.abs(gap) >= 50 ? (
          <span className="text-warn">
            , {fmtKcal(Math.abs(gap))} {gap > 0 ? "more" : "less"} than the calorie target
          </span>
        ) : null}
        .
      </p>

      {estimate ? (
        <div className="rounded-soft border border-line bg-surface-2 px-4 py-4 shadow-[inset_3px_0_0_var(--color-signal)]">
          <p className="text-label text-ink">Estimate from your latest weigh-in</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Based on {estimate.weightLabel} on {estimate.weighInLabel}: protein {estimate.proteinPerKg} g per kg of bodyweight{estimate.proteinPerKg > 2 ? " (higher while losing fat, to protect muscle)" : ""}, fat about 0.9 g per kg, and carbs fill the rest
            {targets ? " of your current calorie target" : " of a rough maintenance figure"}. It is a starting point, not a prescription.
          </p>
          <p className="mt-3 font-condensed text-[24px] font-black leading-[0.9] tnum text-ink">
            {fmtKcal(estimate.calories)} kcal · P {estimate.proteinG} · C {estimate.carbsG} · F {estimate.fatG}
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => {
              setValues(toValues(estimate));
              setFieldErrors({});
            }}
          >
            Use estimate
          </Button>
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-ink-3">
          Log a weigh-in on the <Link href="/body" className="font-semibold text-ink-2 underline underline-offset-2 hover:text-ink">Body page</Link> to get a protein and fat estimate based on your bodyweight.
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save targets"}
        </Button>
      </div>
    </form>
  );
}
