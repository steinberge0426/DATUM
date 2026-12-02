"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { GlassDock } from "@/components/ui/dock";
import { Emitter, PlasmaBlob } from "@/components/ui/plasma";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { cmToFeetInches, feetInchesToCm, fromKg, toKg, type UnitSystem } from "@/domain/units";
import { cn } from "@/lib/cn";
import { saveOnboardingAction } from "@/app/(app)/onboarding/actions";

type Goal = "build_muscle" | "get_stronger" | "lose_fat" | "general_fitness" | "athletic";
type Level = "beginner" | "intermediate" | "advanced";
type Location = "commercial_gym" | "home_gym" | "minimal";
type Equip = keyof typeof EQUIPMENT_LABEL;

export type OnboardingInitial = {
  goal: Goal | null;
  experience: Level | null;
  daysPerWeek: number | null;
  equipment: string[] | null;
  location: Location | null;
  units: UnitSystem | null;
  bodyweightKg: number | null;
  heightCm: number | null;
};

const GOALS: { value: Goal; title: string; body: string }[] = [
  { value: "build_muscle", title: "Build muscle", body: "More size, with volume spread across the week." },
  { value: "get_stronger", title: "Get stronger", body: "Move more weight on the big lifts." },
  { value: "lose_fat", title: "Lose fat", body: "Keep your strength while you lean out." },
  { value: "general_fitness", title: "General fitness", body: "Feel capable and train consistently." },
  { value: "athletic", title: "Improve athletic performance", body: "Power, speed and strength for sport." },
];

const LEVELS: { value: Level; title: string; body: string }[] = [
  { value: "beginner", title: "Beginner", body: "Less than a year of regular lifting, or returning after a long break." },
  { value: "intermediate", title: "Intermediate", body: "One to three years. You know the main lifts and progress week to week." },
  { value: "advanced", title: "Advanced", body: "Several years. Progress takes planned blocks and easy weeks." },
];

const LOCATIONS: { value: Location; title: string; body: string }[] = [
  { value: "commercial_gym", title: "Commercial gym", body: "Racks, cables and machines." },
  { value: "home_gym", title: "Home gym", body: "A rack or dumbbells and a bench at home." },
  { value: "minimal", title: "Minimal equipment", body: "Dumbbells, bands or bodyweight, anywhere." },
];

const PRESETS: Record<Location, Equip[]> = {
  commercial_gym: ["barbell", "dumbbell", "cable", "machine", "smith_machine", "kettlebell", "bench", "pullup_bar", "bodyweight"],
  home_gym: ["barbell", "dumbbell", "bench", "pullup_bar", "bodyweight"],
  minimal: ["dumbbell", "bands", "bodyweight"],
};

const STEPS = ["goal", "experience", "days", "location", "equipment", "units", "bodyweight", "height"] as const;
type Step = (typeof STEPS)[number];

function guessUnits(): UnitSystem {
  const region = (typeof navigator !== "undefined" ? navigator.language : "").split("-")[1]?.toUpperCase();
  return region === "US" || region === "LR" || region === "MM" ? "imperial" : "metric";
}

function trimNumber(n: number) {
  return String(Math.round(n * 10) / 10);
}

/* The soft radio / check row: quiet by default, a hint of signal with an inset glow when picked. */
const rowClass = (on: boolean) =>
  cn(
    "relative flex min-h-14 w-full items-center gap-3.5 rounded-soft border bg-surface px-3.5 py-[11px] text-left transition-[border-color,box-shadow] duration-150",
    on ? "border-logged-line shadow-[inset_0_0_14px_rgb(61_126_255/var(--glow-a))]" : "border-line hover:border-line-strong",
  );

/* The 24 px mark at the end of a row: an outline until picked, then the one blue thing in its row. */
function Mark({ on, square = false }: { on: boolean; square?: boolean }) {
  return (
    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center border transition-colors", square ? "rounded-bar" : "rounded-soft", on ? "border-signal bg-signal text-signal-ink" : "border-line-strong text-transparent")}>
      <Check className="size-3.5" strokeWidth={3.5} />
    </span>
  );
}

/* The numeral input for bodyweight and height: tall, condensed, with the unit at the right. */
const numeralClass = "h-16 pr-14 text-[32px] font-black font-condensed tnum";
const unitClass = "pointer-events-none absolute inset-y-0 right-4 flex items-center text-[12px] font-bold uppercase tracking-[0.06em] text-ink-2";

export function OnboardingFlow({ initial, firstName }: { initial: OnboardingInitial; firstName: string }) {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal | null>(initial.goal);
  const [experience, setExperience] = useState<Level | null>(initial.experience);
  const [days, setDays] = useState<number | null>(initial.daysPerWeek);
  const [location, setLocation] = useState<Location | null>(initial.location);
  const [equipment, setEquipment] = useState<string[]>(initial.equipment ?? []);
  const [equipmentTouched, setEquipmentTouched] = useState(Boolean(initial.equipment?.length));
  const [units, setUnits] = useState<UnitSystem | null>(initial.units);
  const [bodyweight, setBodyweight] = useState(initial.bodyweightKg != null && initial.units ? trimNumber(fromKg(initial.bodyweightKg, initial.units)) : "");
  const ftIn = initial.heightCm != null ? cmToFeetInches(initial.heightCm) : null;
  const [heightCm, setHeightCm] = useState(initial.heightCm != null ? String(Math.round(initial.heightCm)) : "");
  const [heightFt, setHeightFt] = useState(ftIn ? String(ftIn.feet) : "");
  const [heightIn, setHeightIn] = useState(ftIn ? String(ftIn.inches) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    // Suggest a unit system from the browser locale the first time through.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!initial.units) setUnits(guessUnits());
  }, [initial.units]);

  useEffect(() => {
    if (mounted.current) headingRef.current?.focus();
    mounted.current = true;
  }, [step]);

  const current: Step = STEPS[step];
  const u: UnitSystem = units ?? "metric";

  const bwNumber = bodyweight.trim() === "" ? null : Number(bodyweight.replace(",", "."));
  const bwValid = bwNumber == null || (Number.isFinite(bwNumber) && (u === "metric" ? bwNumber >= 30 && bwNumber <= 300 : bwNumber >= 66 && bwNumber <= 660));
  const heightValueCm = (() => {
    if (u === "metric") return heightCm.trim() === "" ? null : Number(heightCm.replace(",", "."));
    if (heightFt.trim() === "" && heightIn.trim() === "") return null;
    const ft = Number(heightFt || 0);
    const inch = Number(heightIn || 0);
    if (!Number.isFinite(ft) || !Number.isFinite(inch) || inch < 0 || inch >= 12) return Number.NaN;
    return Math.round(feetInchesToCm(ft, inch) * 10) / 10;
  })();
  const heightValid = heightValueCm == null || (Number.isFinite(heightValueCm) && heightValueCm >= 100 && heightValueCm <= 250);

  const canContinue: Record<Step, boolean> = {
    goal: goal != null,
    experience: experience != null,
    days: days != null,
    location: location != null,
    equipment: equipment.length > 0,
    units: units != null,
    bodyweight: bwValid,
    height: heightValid,
  };

  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));
  const back = () => setStep((s) => Math.max(s - 1, 0));

  function submit() {
    if (!goal || !experience || !days || !location || !units || !equipment.length) return;
    setError(null);
    startTransition(async () => {
      const res = await saveOnboardingAction({
        goal,
        experience,
        daysPerWeek: days,
        equipment: equipment as never,
        location,
        units,
        bodyweight: bwNumber,
        heightCm: heightValueCm,
      });
      if (res?.error) setError(res.error);
    });
  }

  const titles: Record<Step, { title: string; sub: string }> = {
    goal: { title: `What are you training for${firstName ? `, ${firstName}` : ""}?`, sub: "This shapes which programs we suggest." },
    experience: { title: "How long have you been lifting?", sub: "Be honest. It decides how fast the weight goes up." },
    days: { title: "How many days a week can you train?", sub: "Pick what you can keep up for months, not your best week." },
    location: { title: "Where do you train?", sub: "We use this to suggest the right equipment next." },
    equipment: { title: "What equipment do you have?", sub: "Select everything you can use. You can change this later in your profile." },
    units: { title: "Which units do you use?", sub: "Weights, bodyweight and height are shown in these units everywhere." },
    bodyweight: { title: "What do you weigh today?", sub: "Saved as your first weigh-in. Optional." },
    height: { title: "How tall are you?", sub: "Used for body metrics. Optional." },
  };

  const last = step === STEPS.length - 1;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] w-full max-w-xl flex-col">
      <Emitter className="-mx-5 overflow-hidden rounded-none px-5 pt-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        <PlasmaBlob blur={28} style={{ left: -60, top: -70, width: 240, height: 160 }} />
        <div className="relative flex items-center gap-3.5">
          <button type="button" onClick={back} disabled={step === 0 || pending} className={cn("-ml-2 inline-flex h-11 min-w-11 items-center px-2 text-hint text-ink-2 hover:text-ink", step === 0 && "hidden")}>
            Back
          </button>
          <div
            className="grid flex-1 grid-cols-8 gap-1"
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={1}
            aria-valuemax={STEPS.length}
            aria-valuenow={step + 1}
            aria-valuetext={`Step ${step + 1} of ${STEPS.length}`}
          >
            {STEPS.map((s, i) => (
              <span key={s} className={cn("h-[3px] rounded-bar transition-colors duration-300", i === step ? "bg-signal shadow-halo" : i < step ? "bg-iron-600" : "bg-surface-3")} />
            ))}
          </div>
          <span className="whitespace-nowrap text-hint text-ink-2 tnum">
            {step + 1} of {STEPS.length}
          </span>
        </div>
        <h1 ref={headingRef} tabIndex={-1} className="relative mt-7 break-words text-display text-[44px] text-ink outline-none sm:text-[56px]">
          {titles[current].title}
        </h1>
        <p className="relative mt-3 border-b border-line-faint pb-[22px] text-[14px] leading-[1.45] text-ink-2">{titles[current].sub}</p>
      </Emitter>

      <form
        key={current}
        className="flex flex-1 animate-[var(--animate-rise)] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canContinue[current]) return;
          if (last) submit();
          else next();
        }}
        noValidate
      >
        <div className="mt-[22px] flex-1">
          {current === "goal" ? <Options options={GOALS} value={goal} onPick={setGoal} label="Training goal" /> : null}
          {current === "experience" ? <Options options={LEVELS} value={experience} onPick={setExperience} label="Experience" /> : null}
          {current === "days" ? (
            <div role="radiogroup" aria-label="Days per week" className="grid grid-cols-5 gap-1.5">
              {[2, 3, 4, 5, 6].map((d) => {
                const on = days === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${d} days a week`}
                    onClick={() => setDays(d)}
                    className={cn(rowClass(on), "min-h-0 flex-col justify-center gap-1.5 px-1 py-4 text-center")}
                  >
                    <span className={cn("text-[40px] font-black leading-[0.9] font-tight tnum", on ? "text-signal-strong" : "text-ink")}>{d}</span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-ink-2">days</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {current === "location" ? (
            <Options
              options={LOCATIONS}
              value={location}
              label="Training location"
              onPick={(v) => {
                if (!equipmentTouched) setEquipment(PRESETS[v]);
                setLocation(v);
              }}
            />
          ) : null}
          {current === "equipment" ? (
            <div>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(EQUIPMENT_LABEL) as Equip[]).map((e) => {
                  const on = equipment.includes(e);
                  return (
                    <button
                      key={e}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setEquipmentTouched(true);
                        setEquipment((list) => (on ? list.filter((x) => x !== e) : [...list, e]));
                      }}
                      className={cn(rowClass(on), "min-h-13 gap-3 py-2.5 text-[14px] font-bold text-ink")}
                    >
                      <span className="min-w-0 flex-1">{EQUIPMENT_LABEL[e]}</span>
                      <Mark on={on} square />
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-meta text-ink-2 tnum" aria-live="polite">
                {equipment.length} selected
              </p>
            </div>
          ) : null}
          {current === "units" ? (
            <Options
              options={[
                { value: "metric" as const, title: "Metric", body: "Kilograms and centimetres" },
                { value: "imperial" as const, title: "Imperial", body: "Pounds, feet and inches" },
              ]}
              value={units}
              label="Units"
              onPick={(v) => {
                if (units && v !== units && bwNumber != null && Number.isFinite(bwNumber)) {
                  setBodyweight(trimNumber(fromKg(toKg(bwNumber, units), v)));
                }
                setUnits(v);
              }}
            />
          ) : null}
          {current === "bodyweight" ? (
            <Field label={`Bodyweight (${u === "metric" ? "kg" : "lb"})`} htmlFor="ob-bw" error={bwValid ? null : u === "metric" ? "Enter a weight between 30 and 300 kg." : "Enter a weight between 66 and 660 lb."}>
              <div className="relative">
                <Input
                  id="ob-bw"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  value={bodyweight}
                  onChange={(e) => setBodyweight(e.target.value)}
                  placeholder={u === "metric" ? "80" : "175"}
                  aria-invalid={!bwValid}
                  className={numeralClass}
                />
                <span className={unitClass}>{u === "metric" ? "kg" : "lb"}</span>
              </div>
            </Field>
          ) : null}
          {current === "height" ? (
            u === "metric" ? (
              <Field label="Height (cm)" htmlFor="ob-h" error={heightValid ? null : "Enter a height between 100 and 250 cm."}>
                <div className="relative">
                  <Input id="ob-h" inputMode="decimal" autoFocus value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="178" aria-invalid={!heightValid} className={numeralClass} />
                  <span className={unitClass}>cm</span>
                </div>
              </Field>
            ) : (
              <fieldset>
                <legend className="mb-2 text-meta text-ink-2">Height</legend>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="relative">
                    <Input aria-label="Feet" inputMode="numeric" autoFocus value={heightFt} onChange={(e) => setHeightFt(e.target.value)} placeholder="5" aria-invalid={!heightValid} className={cn(numeralClass, "pr-12")} />
                    <span className={unitClass}>ft</span>
                  </div>
                  <div className="relative">
                    <Input aria-label="Inches" inputMode="numeric" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} placeholder="10" aria-invalid={!heightValid} className={cn(numeralClass, "pr-12")} />
                    <span className={unitClass}>in</span>
                  </div>
                </div>
                {!heightValid ? (
                  <p role="alert" className="mt-1.5 text-sm text-bad">
                    Enter a height between 3′4″ and 8′2″, with inches from 0 to 11.
                  </p>
                ) : null}
              </fieldset>
            )
          ) : null}
        </div>

        {/* The glass bar with the one way forward. On phones it rides above the dock; on desktop it is a plain row. */}
        <GlassDock className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] -mx-5 mt-6 space-y-3 px-5 pb-5 pt-3.5 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:shadow-none lg:supports-[backdrop-filter]:bg-transparent lg:supports-[backdrop-filter]:backdrop-blur-none">
          <FormError message={error} />
          <Button
            type="submit"
            variant="primary"
            size="xl"
            className="w-full disabled:bg-surface-3 disabled:text-ink-2 disabled:opacity-100 disabled:shadow-none"
            disabled={!canContinue[current] || pending}
          >
            {last ? (pending ? "Finding your programs…" : "See my programs") : "Continue"}
          </Button>
          {(current === "bodyweight" && bodyweight === "") || (current === "height" && heightValueCm == null) ? (
            <p className="text-center text-[12px] text-ink-3">Leave it empty to skip this question.</p>
          ) : null}
        </GlassDock>
      </form>
    </div>
  );
}

function Options<T extends string>({
  options,
  value,
  onPick,
  label,
}: {
  options: { value: T; title: string; body: string }[];
  value: T | null;
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onPick(o.value)} className={rowClass(on)}>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-extrabold leading-[1.2] text-ink">{o.title}</span>
              <span className="text-[13px] leading-[1.4] text-ink-2">{o.body}</span>
            </span>
            <Mark on={on} />
          </button>
        );
      })}
    </div>
  );
}
