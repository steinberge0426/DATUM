"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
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
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(() => action(fd));
      }}
    >
      <FormError message={state?.error} />
      <div className="grid grid-cols-2 gap-2.5">
        <Field label={`Weight · ${weightUnit}`} htmlFor="bm-weight" error={fe(state, "weight")}>
          <Input id="bm-weight" name="weight" type="text" inputMode="decimal" autoComplete="off" placeholder="—" aria-invalid={!!fe(state, "weight")} className="h-14 bg-app font-semicondensed text-[26px] font-black tnum" />
        </Field>
        <Field
          label={
            <>
              Body fat · % <span className="font-medium normal-case tracking-normal text-ink-3">optional</span>
            </>
          }
          htmlFor="bm-bf"
          error={fe(state, "bodyFat")}
        >
          <Input id="bm-bf" name="bodyFat" type="text" inputMode="decimal" autoComplete="off" placeholder="—" aria-invalid={!!fe(state, "bodyFat")} className="h-14 bg-app font-semicondensed text-[26px] font-black tnum" />
        </Field>
        <Field label="Date" htmlFor="bm-date" error={fe(state, "date")} className="col-span-2">
          <Input id="bm-date" name="date" type="date" defaultValue={today} max={today} required aria-invalid={!!fe(state, "date")} className="bg-app" />
        </Field>
      </div>

      <details className="group rounded-soft border border-line bg-surface-2" open={!!measurementError}>
        <summary className="flex min-h-11 cursor-pointer select-none items-center justify-between px-3.5 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
          Measurements · {lengthUnit}
          <span className="text-[11px] font-medium normal-case tracking-normal text-ink-3 group-open:hidden">Optional</span>
        </summary>
        <div className="grid grid-cols-2 gap-2.5 px-3.5 pb-4 sm:grid-cols-3">
          {MEASURES.map((m) => (
            <Field key={m.key} label={m.label} htmlFor={`bm-${m.key}`} error={fe(state, m.key)}>
              <Input id={`bm-${m.key}`} name={m.key} type="text" inputMode="decimal" autoComplete="off" aria-invalid={!!fe(state, m.key)} className="bg-app tnum" />
            </Field>
          ))}
        </div>
      </details>

      <div>
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="h-13 w-full">
          {pending ? "Saving…" : "Save weigh-in"}
        </Button>
        <p className="mt-2.5 text-[12px] text-ink-3">{loggedToday ? "Already logged today. Saving again updates it." : "One entry per day. Logging the same date again updates it."}</p>
      </div>
    </form>
  );
}
