"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL, LEVEL_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";
import { createExerciseAction, updateExerciseAction } from "@/app/(app)/admin/exercises/actions";
import { BODY_REGIONS, EQUIPMENT, LEVELS, MUSCLES, PATTERN_LABEL, PATTERNS, REGION_LABEL, TRACKING_LABEL, TRACKING_TYPES } from "./options";
import { ToggleChips, useRunner } from "./ui";

export type ExerciseFormValues = {
  name: string;
  slug: string;
  description: string;
  notes: string;
  instructions: string;
  formCues: string;
  commonMistakes: string;
  primaryMuscles: (typeof MUSCLES)[number][];
  secondaryMuscles: (typeof MUSCLES)[number][];
  equipment: (typeof EQUIPMENT)[number];
  movementPattern: (typeof PATTERNS)[number] | "";
  bodyRegion: (typeof BODY_REGIONS)[number];
  difficulty: (typeof LEVELS)[number];
  trackingType: (typeof TRACKING_TYPES)[number];
  isPublished: boolean;
};

export const EMPTY_EXERCISE: ExerciseFormValues = {
  name: "",
  slug: "",
  description: "",
  notes: "",
  instructions: "",
  formCues: "",
  commonMistakes: "",
  primaryMuscles: [],
  secondaryMuscles: [],
  equipment: "barbell",
  movementPattern: "",
  bodyRegion: "upper",
  difficulty: "beginner",
  trackingType: "weight_reps",
  isPublished: true,
};

const toLines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const slugFrom = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/* Dense 40px controls on the app ground, the way the editor boards draw them. */
const dense = "h-10 bg-app px-3 text-[14px]";
const denseSelect = "h-10 bg-app pl-3 pr-9 text-[14px]";
const denseArea = "bg-app px-3 py-2.5 text-[14px] leading-[1.45]";

export function ExerciseForm({ mode, exerciseId, initial }: { mode: "create" | "edit"; exerciseId?: string; initial: ExerciseFormValues }) {
  const router = useRouter();
  const { run, pending } = useRunner();
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = <K extends keyof ExerciseFormValues>(k: K, value: ExerciseFormValues[K]) =>
    setV((prev) => {
      const next = { ...prev, [k]: value };
      if (k === "name" && !slugTouched) next.slug = slugFrom(String(value));
      return next;
    });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    const payload = {
      name: v.name,
      slug: v.slug,
      description: v.description,
      notes: v.notes,
      instructions: toLines(v.instructions),
      formCues: toLines(v.formCues),
      commonMistakes: toLines(v.commonMistakes),
      primaryMuscles: v.primaryMuscles,
      secondaryMuscles: v.secondaryMuscles,
      equipment: v.equipment,
      movementPattern: v.movementPattern || null,
      bodyRegion: v.bodyRegion,
      difficulty: v.difficulty,
      trackingType: v.trackingType,
      isPublished: v.isPublished,
    };
    if (mode === "create") {
      const r = await run(() => createExerciseAction(payload), { errorTitle: "Exercise not created", success: "Exercise created" });
      if (r?.ok) router.push(`/admin/exercises/${r.data.id}`);
      else if (r && !r.ok) {
        setErrors(firstKey(r.fieldErrors));
        setFormError(r.error);
      }
      return;
    }
    const r = await run(() => updateExerciseAction(exerciseId, payload), { success: "Exercise saved" });
    if (r && !r.ok) {
      setErrors(firstKey(r.fieldErrors));
      setFormError(r.error);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={formError} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Basics</legend>
        <Field label="Name" htmlFor="ex-name" error={errors.name}>
          <Input id="ex-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={80} aria-invalid={!!errors.name || undefined} className={dense} />
        </Field>
        <Field label="Slug" htmlFor="ex-slug" error={errors.slug} hint="Used in the exercise address. Unique in the library.">
          <div className="flex items-stretch">
            <span className="flex items-center rounded-l-soft border border-r-0 border-line bg-surface-2 px-2.5 text-[12px] text-ink-2">/exercises/</span>
            <Input
              id="ex-slug"
              value={v.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
              maxLength={80}
              aria-invalid={!!errors.slug || undefined}
              className={cn(dense, "rounded-l-none")}
            />
          </div>
        </Field>
        <Field label="Description" htmlFor="ex-desc" error={errors.description} className="sm:col-span-2">
          <Textarea id="ex-desc" value={v.description} onChange={(e) => set("description", e.target.value)} rows={2} maxLength={2000} className={cn(denseArea, "min-h-16")} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="sr-only">Coaching</legend>
        <Field label="Instructions" htmlFor="ex-steps" error={errors.instructions} hint="One step per line, in order.">
          <Textarea id="ex-steps" value={v.instructions} onChange={(e) => set("instructions", e.target.value)} rows={6} className={cn(denseArea, "min-h-[132px]")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Form cues" htmlFor="ex-cues" error={errors.formCues} hint="One short cue per line.">
            <Textarea id="ex-cues" value={v.formCues} onChange={(e) => set("formCues", e.target.value)} rows={3} className={cn(denseArea, "min-h-[88px]")} />
          </Field>
          <Field label="Common mistakes" htmlFor="ex-mistakes" error={errors.commonMistakes} hint="One per line.">
            <Textarea id="ex-mistakes" value={v.commonMistakes} onChange={(e) => set("commonMistakes", e.target.value)} rows={3} className={cn(denseArea, "min-h-[88px]")} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="ex-notes" error={errors.notes} hint="Extra context shown on the exercise page.">
          <Textarea id="ex-notes" value={v.notes} onChange={(e) => set("notes", e.target.value)} rows={2} maxLength={1000} className={cn(denseArea, "min-h-16")} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Muscles</legend>
        <div>
          <p className="text-label mb-2 text-ink-2">
            Primary muscles <span className="font-medium normal-case tracking-normal text-ink-3">(at least one)</span>
          </p>
          <ToggleChips
            label="Primary muscles"
            options={MUSCLES.map((m) => ({ value: m, label: MUSCLE_LABELS[m] ?? m }))}
            value={v.primaryMuscles}
            onChange={(next) => {
              set("primaryMuscles", next);
              set("secondaryMuscles", v.secondaryMuscles.filter((m) => !next.includes(m)));
            }}
          />
          {errors.primaryMuscles ? (
            <p role="alert" className="mt-1.5 text-sm text-bad">
              {errors.primaryMuscles}
            </p>
          ) : null}
        </div>
        <div>
          <p className="text-label mb-2 text-ink-2">Secondary muscles</p>
          <ToggleChips
            label="Secondary muscles"
            options={MUSCLES.filter((m) => !v.primaryMuscles.includes(m)).map((m) => ({ value: m, label: MUSCLE_LABELS[m] ?? m }))}
            value={v.secondaryMuscles}
            onChange={(next) => set("secondaryMuscles", next)}
          />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Classification</legend>
        <Field label="Equipment" htmlFor="ex-eq">
          <Select id="ex-eq" value={v.equipment} onChange={(e) => set("equipment", e.target.value as ExerciseFormValues["equipment"])} className={denseSelect}>
            {EQUIPMENT.map((x) => (
              <option key={x} value={x}>
                {EQUIPMENT_LABEL[x] ?? x}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Movement pattern" htmlFor="ex-pattern">
          <Select id="ex-pattern" value={v.movementPattern} onChange={(e) => set("movementPattern", e.target.value as ExerciseFormValues["movementPattern"])} className={denseSelect}>
            <option value="">Not set</option>
            {PATTERNS.map((x) => (
              <option key={x} value={x}>
                {PATTERN_LABEL[x]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4 sm:col-span-2 sm:grid-cols-3">
          <Field label="Body region" htmlFor="ex-region">
            <Select id="ex-region" value={v.bodyRegion} onChange={(e) => set("bodyRegion", e.target.value as ExerciseFormValues["bodyRegion"])} className={denseSelect}>
              {BODY_REGIONS.map((x) => (
                <option key={x} value={x}>
                  {REGION_LABEL[x]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Difficulty" htmlFor="ex-level">
            <Select id="ex-level" value={v.difficulty} onChange={(e) => set("difficulty", e.target.value as ExerciseFormValues["difficulty"])} className={denseSelect}>
              {LEVELS.map((x) => (
                <option key={x} value={x}>
                  {LEVEL_LABEL[x]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tracking type" htmlFor="ex-track" error={errors.trackingType} hint="What the athlete logs for each set." className="col-span-2 sm:col-span-1">
            <Select id="ex-track" value={v.trackingType} onChange={(e) => set("trackingType", e.target.value as ExerciseFormValues["trackingType"])} className={denseSelect}>
              {TRACKING_TYPES.map((x) => (
                <option key={x} value={x}>
                  {TRACKING_LABEL[x]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </fieldset>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <button
          type="button"
          role="switch"
          aria-checked={v.isPublished}
          onClick={() => set("isPublished", !v.isPublished)}
          className="inline-flex h-10 items-center gap-3 text-left"
        >
          <span
            aria-hidden
            className={cn(
              "flex h-6 w-11 shrink-0 items-center rounded-soft border p-[2px] transition-colors",
              v.isPublished ? "justify-end border-signal bg-signal" : "justify-start border-line bg-surface-3",
            )}
          >
            <span className={cn("block size-[18px] rounded-soft", v.isPublished ? "bg-signal-ink" : "bg-iron-400")} />
          </span>
          <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink">
            {v.isPublished ? "Published" : "Unpublished"}
            <span className="ml-1.5 font-medium normal-case tracking-normal text-ink-2">
              {v.isPublished ? "Visible in the athlete library" : "Unpublished exercises are hidden from athletes."}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-4">
          <Link href="/admin/exercises" className="text-[12px] font-bold tracking-[0.06em] text-ink-2 hover:text-ink">
            Cancel
          </Link>
          <Button type="submit" variant="primary" size="md" disabled={pending} className="px-7">
            {mode === "create" ? (pending ? "Creating" : "Create exercise") : pending ? "Saving" : "Save exercise"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function firstKey(fe?: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, msg] of Object.entries(fe ?? {})) {
    const key = k.split(".")[0];
    if (!out[key]) out[key] = msg;
  }
  return out;
}
