"use client";

import { useActionState, useEffect, useRef, useTransition, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { logBodyAction, type BodyFormState } from "@/app/(app)/body/actions";

const MEASURES = [
  { key: "waistCm", label: "Waist" },
  { key: "chestCm", label: "Chest" },
  { key: "hipsCm", label: "Hips" },
  { key: "armCm", label: "Arm" },
  { key: "thighCm", label: "Thigh" },
  { key: "neckCm", label: "Neck" },
] as const;

function fe(state: BodyFormState, k: string) {
  return state?.fieldErrors?.[k]?.[0];
}

/* The caps label tier (measurement names and units), with the field's error under the control. */
function Labelled({ htmlFor, label, aside, error, className, children }: { htmlFor: string; label: ReactNode; aside?: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-label text-ink-2">
          {label}
        </label>
        {aside ? <span className="text-[12px] font-medium text-ink-2">{aside}</span> : null}
      </div>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="mt-1.5 text-sm text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* A number input with its unit sitting inside the box, on the right. */
function UnitInput({ unit, className, ...rest }: { unit: string } & ComponentProps<typeof Input>) {
  return (
    <div className="relative">
      <Input {...rest} className={cn("h-13 bg-app pr-10 font-semicondensed text-[26px] font-black tnum", className)} />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-label text-ink-2">
        {unit}
      </span>
    </div>
  );
}

/** Weigh-in form. Values are typed in the user's units; the server converts to kg / cm. */
export function BodyLogForm({ today, weightUnit, lengthUnit, loggedToday }: { today: string; weightUnit: string; lengthUnit: string; loggedToday: boolean }) {
  const [state, action, pending] = useActionState(logBodyAction, undefined);
  const [, start] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (!state?.ok || !state.savedAt) return;
    toast.push({ tone: "ok", title: "Saved", body: "Your entry is in the chart and table below." });
    const form = formRef.current;
    if (!form) return;
    const date = (form.elements.namedItem("date") as HTMLInputElement | null)?.value;
    form.reset();
    const dateInput = form.elements.namedItem("date") as HTMLInputElement | null;
    if (dateInput && date) dateInput.value = date;
    // Only react to a new successful save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.savedAt]);

  const measurementError = MEASURES.map((m) => fe(state, m.key)).find(Boolean);

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(() => action(fd));
      }}
    >
      <FormError message={state?.error} />
      <div className={cn("grid grid-cols-2 gap-2.5", state?.error && "mt-3")}>
        <Labelled
          htmlFor="bm-weight"
          label={
            <>
              Weight<span className="sr-only"> in {weightUnit}</span>
            </>
          }
          error={fe(state, "weight")}
        >
          <UnitInput id="bm-weight" name="weight" unit={weightUnit} type="text" inputMode="decimal" autoComplete="off" aria-invalid={!!fe(state, "weight")} aria-describedby={fe(state, "weight") ? "bm-weight-error" : undefined} />
        </Labelled>
        <Labelled
          htmlFor="bm-bf"
          label={
            <>
              Body fat<span className="sr-only"> in percent</span>
            </>
          }
          aside="Optional"
          error={fe(state, "bodyFat")}
        >
          <UnitInput id="bm-bf" name="bodyFat" unit="%" type="text" inputMode="decimal" autoComplete="off" aria-invalid={!!fe(state, "bodyFat")} aria-describedby={fe(state, "bodyFat") ? "bm-bf-error" : undefined} />
        </Labelled>
      </div>

      <Labelled htmlFor="bm-date" label="Date" error={fe(state, "date")} className="mt-3">
        <Input id="bm-date" name="date" type="date" defaultValue={today} max={today} required aria-invalid={!!fe(state, "date")} className="h-12 bg-app text-[15px] font-semibold" />
      </Labelled>

      <details className="group mt-3 rounded-soft border border-line bg-app" open={!!measurementError}>
        <summary className="flex min-h-12 cursor-pointer select-none items-center justify-between px-3.5 text-label text-ink-2 hover:text-ink">
          Measurements · {lengthUnit}
          <span className="text-[12px] font-medium normal-case tracking-normal group-open:hidden">Optional</span>
        </summary>
        <div className="grid grid-cols-2 gap-2.5 px-3.5 pb-4 sm:grid-cols-3">
          {MEASURES.map((m) => (
            <Labelled key={m.key} htmlFor={`bm-${m.key}`} label={m.label} error={fe(state, m.key)}>
              <UnitInput id={`bm-${m.key}`} name={m.key} unit={lengthUnit} type="text" inputMode="decimal" autoComplete="off" aria-invalid={!!fe(state, m.key)} className="h-12 text-[20px]" />
            </Labelled>
          ))}
        </div>
      </details>

      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-3.5 h-[54px] w-full font-cta text-[17px] font-black tracking-[0.04em]">
        {pending ? "Saving…" : "Save weigh-in"}
      </Button>
      <p className="mt-2.5 text-[12px] font-medium text-ink-2">{loggedToday ? "Already logged today. Saving again updates it." : "One entry per day. Logging the same date again updates it."}</p>
    </form>
  );
}
