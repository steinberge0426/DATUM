"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";
import { createProgramAction, updateProgramMetaAction } from "@/app/(app)/admin/programs/actions";
import { EQUIPMENT, GOALS, LEVELS, LOCATIONS, LOCATION_LABEL, WEEKDAYS } from "./options";
import { ToggleChips, useRunner } from "./ui";

export type MetaValues = {
  name: string;
  slug: string;
  tagline: string;
  description: string;
  basedOn: string;
  goal: (typeof GOALS)[number];
  difficulty: (typeof LEVELS)[number];
  daysPerWeek: number;
  defaultWeekdays: number[];
  equipment: (typeof EQUIPMENT)[number][];
  location: (typeof LOCATIONS)[number];
  coachId: string;
  accent: string;
};

const SUGGESTED_WEEKDAYS: Record<number, number[]> = {
  1: [1],
  2: [2, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
};

function slugFrom(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/* Dense 40px controls on the app ground, the way the editor boards draw them. */
const dense = "h-10 bg-app px-3 text-[14px]";
const denseSelect = "h-10 bg-app pl-3 pr-9 text-[14px]";
const denseArea = "bg-app px-3 py-2.5 text-[14px] leading-[1.45]";

export function ProgramMetaForm({
  mode,
  programId,
  initial,
  coaches,
  durationWeeks,
  structureLocked = false,
  followers = 0,
}: {
  mode: "create" | "edit";
  programId?: string;
  initial: MetaValues;
  coaches: { id: string; name: string }[];
  durationWeeks: number;
  structureLocked?: boolean;
  followers?: number;
}) {
  const router = useRouter();
  const { run, pending } = useRunner();
  const [v, setV] = useState<MetaValues>(initial);
  const [weeks, setWeeks] = useState(String(durationWeeks));
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof MetaValues>(k: K, value: MetaValues[K]) => {
    setSaved(false);
    setV((prev) => {
      const next = { ...prev, [k]: value };
      if (k === "name" && !slugTouched) next.slug = slugFrom(String(value));
      return next;
    });
  };

  const setDays = (n: number) => {
    setSaved(false);
    setV((prev) => ({ ...prev, daysPerWeek: n, defaultWeekdays: prev.defaultWeekdays.length === n ? prev.defaultWeekdays : SUGGESTED_WEEKDAYS[n] }));
  };

  const payload = () => ({
    name: v.name,
    slug: v.slug,
    tagline: v.tagline,
    description: v.description,
    basedOn: v.basedOn,
    goal: v.goal,
    difficulty: v.difficulty,
    daysPerWeek: v.daysPerWeek,
    defaultWeekdays: v.defaultWeekdays,
    equipment: v.equipment,
    location: v.location,
    coachId: v.coachId || null,
    accent: v.accent.trim() ? v.accent.trim() : null,
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    if (mode === "create") {
      const r = await run(() => createProgramAction({ meta: payload(), durationWeeks: Number(weeks) }), { errorTitle: "Program not created" });
      if (r?.ok) router.push(`/admin/programs/${r.data.id}`);
      else if (r && !r.ok) {
        setErrors(mapErrors(r.fieldErrors));
        setFormError(r.error);
      }
      return;
    }
    const r = await run(() => updateProgramMetaAction(programId, payload()), { success: "Details saved" });
    if (r?.ok) {
      setSaved(true);
      setV((prev) => ({ ...prev, slug: r.data.slug }));
    } else if (r && !r.ok) {
      setErrors(mapErrors(r.fieldErrors));
      setFormError(r.error);
    }
  };

  const daysLocked = mode === "edit" && structureLocked;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormError message={formError} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Basics</legend>
        <Field label="Name" htmlFor="pm-name" error={errors.name}>
          <Input id="pm-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={80} required aria-invalid={!!errors.name || undefined} className={dense} />
        </Field>
        <Field label="Slug" htmlFor="pm-slug" error={errors.slug} hint="Used in the program's address. Must be unique.">
          <div className="flex items-stretch">
            <span className="flex items-center rounded-l-soft border border-r-0 border-line bg-surface-2 px-2.5 text-[12px] text-ink-2">/programs/</span>
            <Input
              id="pm-slug"
              value={v.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
              maxLength={80}
              aria-invalid={!!errors.slug || undefined}
              className={cn(dense, "rounded-l-none", !slugTouched && "text-ink-2")}
            />
          </div>
        </Field>
        <Field label="Tagline" htmlFor="pm-tagline" error={errors.tagline} className="sm:col-span-2" hint="One line shown on the program card.">
          <Input id="pm-tagline" value={v.tagline} onChange={(e) => set("tagline", e.target.value)} maxLength={140} className={dense} />
        </Field>
        <Field label="Description" htmlFor="pm-desc" error={errors.description} className="sm:col-span-2">
          <Textarea id="pm-desc" value={v.description} onChange={(e) => set("description", e.target.value)} rows={3} maxLength={4000} className={cn(denseArea, "min-h-16")} />
        </Field>
        <Field
          label="Based on"
          htmlFor="pm-based"
          error={errors.basedOn}
          className="sm:col-span-2"
          hint="Who the method comes from, for example Jim Wendler’s 5/3/1. Shown with a note that DATUM is not affiliated with them."
        >
          <Input id="pm-based" value={v.basedOn} onChange={(e) => set("basedOn", e.target.value)} maxLength={160} className={dense} />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <legend className="sr-only">Shape</legend>
        <Field label="Goal" htmlFor="pm-goal">
          <Select id="pm-goal" value={v.goal} onChange={(e) => set("goal", e.target.value as MetaValues["goal"])} className={denseSelect}>
            {GOALS.map((g) => (
              <option key={g} value={g}>
                {GOAL_LABEL[g]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Level" htmlFor="pm-level">
          <Select id="pm-level" value={v.difficulty} onChange={(e) => set("difficulty", e.target.value as MetaValues["difficulty"])} className={denseSelect}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABEL[l]}
              </option>
            ))}
          </Select>
        </Field>
        {mode === "create" ? (
          <Field label="Length (weeks)" htmlFor="pm-weeks" error={errors.durationWeeks} hint="Every week starts with empty training days. Fill one, then copy it to the rest.">
            <Input id="pm-weeks" inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value.replace(/\D/g, "").slice(0, 2))} className={cn(dense, "font-bold tnum")} />
          </Field>
        ) : (
          <div>
            <p className="text-label mb-1.5 text-ink-2">Length</p>
            <p className="flex h-10 items-center font-semicondensed text-[18px] font-extrabold tnum text-ink">
              {durationWeeks} {durationWeeks === 1 ? "week" : "weeks"}
            </p>
            <p className="mt-1.5 text-sm text-ink-3">Add, duplicate or remove weeks on the schedule tab.</p>
          </div>
        )}
        <Field
          label="Days per week"
          htmlFor="pm-days"
          error={errors.daysPerWeek}
          hint={daysLocked ? `Locked: ${followers} ${followers === 1 ? "person follows" : "people follow"} this program.` : mode === "edit" ? "Changing this does not add or remove days; publishing checks every week matches." : undefined}
        >
          <div className="flex items-center gap-2">
            <Select id="pm-days" value={v.daysPerWeek} disabled={daysLocked} onChange={(e) => setDays(Number(e.target.value))} className={cn(denseSelect, "font-bold tnum")}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "day" : "days"}
                </option>
              ))}
            </Select>
            {daysLocked ? <Lock className="size-4 shrink-0 text-ink-3" aria-label="Locked" /> : null}
          </div>
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="sr-only">Coach, location and colour</legend>
        <Field label="Coach" htmlFor="pm-coach" hint={coaches.length ? undefined : "No coach profiles exist yet."}>
          <Select id="pm-coach" value={v.coachId} onChange={(e) => set("coachId", e.target.value)} className={denseSelect}>
            <option value="">No coach</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Location" htmlFor="pm-location">
          <Select id="pm-location" value={v.location} onChange={(e) => set("location", e.target.value as MetaValues["location"])} className={denseSelect}>
            {LOCATIONS.map((l) => (
              <option key={l} value={l}>
                {LOCATION_LABEL[l]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Accent colour" htmlFor="pm-accent" error={errors.accent} hint="Tints the program cover. Hex, like #E8C547.">
          <div className="flex gap-1.5">
            <input
              type="color"
              aria-label="Pick accent colour"
              value={/^#[0-9a-fA-F]{6}$/.test(v.accent) ? v.accent : "#b8b8b8"}
              onChange={(e) => set("accent", e.target.value.toUpperCase())}
              className="size-11 shrink-0 cursor-pointer rounded-soft border border-line bg-app p-[7px]"
            />
            <Input id="pm-accent" value={v.accent} onChange={(e) => set("accent", e.target.value)} placeholder="#E8C547" maxLength={7} className={cn(dense, "tnum")} aria-invalid={!!errors.accent || undefined} />
          </div>
        </Field>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="sr-only">Schedule and equipment</legend>
        <div>
          <p id="pm-weekdays-label" className="text-label mb-2 text-ink-2">
            Default weekdays{" "}
            <span className="ml-1 font-medium normal-case tracking-normal text-ink-3 tnum">
              {v.defaultWeekdays.length} of {v.daysPerWeek}
            </span>
          </p>
          <ToggleChips
            label="Default training weekdays"
            className="grid grid-cols-7 gap-1.5 [&>button]:h-10 [&>button]:px-0"
            options={WEEKDAYS.map((d) => ({ value: d.iso, label: d.short, title: d.long }))}
            value={v.defaultWeekdays}
            onChange={(next) => set("defaultWeekdays", [...next].sort((a, b) => a - b))}
          />
          {errors.defaultWeekdays ? (
            <p role="alert" className="mt-1.5 text-sm text-bad">
              {errors.defaultWeekdays}
            </p>
          ) : (
            <p className="mt-1.5 text-sm text-ink-3">Athletes can change these when they start. Pick one weekday per training day.</p>
          )}
        </div>
        <div>
          <p className="text-label mb-2 text-ink-2">Equipment</p>
          <ToggleChips
            label="Equipment needed"
            options={EQUIPMENT.map((e) => ({ value: e, label: EQUIPMENT_LABEL[e] ?? e }))}
            value={v.equipment}
            onChange={(next) => set("equipment", next)}
          />
        </div>
      </fieldset>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <p className="text-[12px] text-ink-2">{mode === "create" ? "You can change everything here later under Details." : saved ? <span className="text-ok">Saved</span> : null}</p>
        <div className="flex items-center gap-4">
          {mode === "create" ? (
            <Link href="/admin/programs" className="text-[12px] font-bold tracking-[0.06em] text-ink-2 hover:text-ink">
              Cancel
            </Link>
          ) : null}
          <Button type="submit" variant="primary" size="md" disabled={pending} className="px-7">
            {mode === "create" ? (pending ? "Creating" : "Create program") : pending ? "Saving" : "Save details"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function mapErrors(fe?: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, msg] of Object.entries(fe ?? {})) {
    const key = k.replace(/^meta\./, "").split(".")[0];
    if (!out[key]) out[key] = msg;
  }
  return out;
}
