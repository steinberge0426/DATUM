"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Camera, Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Segmented } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { cmToFeetInches, type UnitSystem } from "@/domain/units";
import { cn } from "@/lib/cn";
import { removeAvatarAction, setAvatarAction, updateNameAction, updateTrainingProfileAction, type ProfileFormState } from "@/app/(app)/profile/actions";

function fe(state: ProfileFormState, k: string) {
  return state?.fieldErrors?.[k]?.[0];
}

/** Toast once per successful submit. */
function useSavedToast(state: ProfileFormState) {
  const toast = useToast();
  const last = useRef<ProfileFormState>(undefined);
  useEffect(() => {
    if (state && state !== last.current && state.ok && state.message) toast.push({ tone: "ok", title: state.message });
    last.current = state;
  }, [state, toast]);
}

/* ------------------------------------------------------------------ */

export function AvatarEditor({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const src = preview ?? avatarUrl;
  const working = busy || pending;

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function upload(file: File) {
    if (file.size > 8 * 1024 * 1024) {
      toast.push({ tone: "bad", title: "Photo is too large", body: "Use an image under 8 MB." });
      return;
    }
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    const body = new FormData();
    body.set("file", file);
    body.set("purpose", "avatar");
    let id: string | null = null;
    let message = "Check your connection and try again.";
    try {
      const res = await fetch("/api/uploads", { method: "POST", body, credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (res.ok && json?.id) id = json.id;
      else if (json?.error) message = json.error;
    } catch {
      /* network error: message above */
    }
    setBusy(false);
    if (!id) {
      setPreview(null);
      toast.push({ tone: "bad", title: "Could not upload the photo", body: message });
      return;
    }
    startTransition(async () => {
      const res = await setAvatarAction(id);
      if (res?.error) {
        setPreview(null);
        toast.push({ tone: "bad", title: "Could not save the photo", body: res.error });
      } else {
        toast.push({ tone: "ok", title: "Profile photo updated" });
      }
    });
  }

  return (
    <div className="flex shrink-0 flex-col items-start gap-3">
      <div className="relative size-[88px] shrink-0 overflow-hidden rounded-xs border border-line-strong bg-surface-3 shadow-[var(--shadow-raise)]">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className={cn("size-full object-cover", working && "opacity-60")} />
        ) : (
          <span aria-hidden className="grid size-full place-items-center font-condensed text-[36px] font-black uppercase text-ink">
            {name.slice(0, 1)}
          </span>
        )}
      </div>
      <div className="flex flex-col items-start gap-1">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
        <Button variant="secondary" size="md" disabled={working} onClick={() => inputRef.current?.click()} icon={<Camera className="size-4" aria-hidden />}>
          {working ? "Uploading…" : avatarUrl ? "Change photo" : "Add photo"}
        </Button>
        {avatarUrl && !working ? (
          <Button
            variant="quiet"
            size="md"
            icon={<Trash2 className="size-4" aria-hidden />}
            onClick={() =>
              startTransition(async () => {
                await removeAvatarAction();
                setPreview(null);
                toast.push({ tone: "ok", title: "Profile photo removed" });
              })
            }
          >
            Remove
          </Button>
        ) : null}
        <p className="max-w-[22ch] text-[11px] font-medium leading-snug text-ink-3">JPEG, PNG, WebP or GIF, up to 8 MB. Only you can see it.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function NameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(updateNameAction, undefined);
  const [value, setValue] = useState(name);
  useSavedToast(state);
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
      <Field label="Name" htmlFor="profile-name" error={fe(state, "name")} className="flex-1">
        <Input id="profile-name" name="name" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="name" maxLength={80} required aria-invalid={!!fe(state, "name")} />
      </Field>
      <Button type="submit" variant="secondary" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save name"}
      </Button>
    </form>
  );
}

/* ------------------------------------------------------------------ */

export function TrainingProfileForm({
  initial,
}: {
  initial: {
    goal: string | null;
    experience: string | null;
    daysPerWeek: number | null;
    location: string | null;
    equipment: string[];
    units: UnitSystem;
    heightCm: number | null;
  };
}) {
  const [state, action, pending] = useActionState(updateTrainingProfileAction, undefined);
  const [units, setUnits] = useState<UnitSystem>(initial.units);
  const [equipment, setEquipment] = useState<string[]>(initial.equipment);
  // Controlled so values survive React's form reset after each action.
  const [goal, setGoal] = useState(initial.goal ?? "");
  const [experience, setExperience] = useState(initial.experience ?? "");
  const [days, setDays] = useState(initial.daysPerWeek ? String(initial.daysPerWeek) : "");
  const [location, setLocation] = useState(initial.location ?? "");
  const ftIn = initial.heightCm != null ? cmToFeetInches(initial.heightCm) : null;
  const [heightCm, setHeightCm] = useState(initial.heightCm != null ? String(Math.round(initial.heightCm)) : "");
  const [heightFt, setHeightFt] = useState(ftIn ? String(ftIn.feet) : "");
  const [heightIn, setHeightIn] = useState(ftIn ? String(ftIn.inches) : "");
  useSavedToast(state);

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormError message={state?.error} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Training goal" htmlFor="p-goal" error={fe(state, "goal")}>
          <Select id="p-goal" name="goal" value={goal} onChange={(e) => setGoal(e.target.value)} required>
            <option value="" disabled>
              Choose a goal
            </option>
            {Object.entries(GOAL_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Experience" htmlFor="p-exp" error={fe(state, "experience")}>
          <Select id="p-exp" name="experience" value={experience} onChange={(e) => setExperience(e.target.value)} required>
            <option value="" disabled>
              Choose your level
            </option>
            {Object.entries(LEVEL_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Days per week" htmlFor="p-days" error={fe(state, "daysPerWeek")}>
          <Select id="p-days" name="daysPerWeek" value={days} onChange={(e) => setDays(e.target.value)} required>
            <option value="" disabled>
              Choose days
            </option>
            {[2, 3, 4, 5, 6].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Where you train" htmlFor="p-loc" error={fe(state, "location")}>
          <Select id="p-loc" name="location" value={location} onChange={(e) => setLocation(e.target.value)} required>
            <option value="" disabled>
              Choose a location
            </option>
            <option value="commercial_gym">Commercial gym</option>
            <option value="home_gym">Home gym</option>
            <option value="minimal">Minimal equipment</option>
          </Select>
        </Field>
      </div>

      <fieldset>
        <legend className="text-label mb-1.5 text-ink-2">Equipment you can use</legend>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(EQUIPMENT_LABEL).map(([v, l]) => {
            const on = equipment.includes(v);
            return (
              <label
                key={v}
                className={cn(
                  "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xs border px-3.5 text-[11px] font-extrabold uppercase tracking-[0.08em] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal",
                  on ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                <input
                  type="checkbox"
                  name="equipment"
                  value={v}
                  checked={on}
                  onChange={(e) => setEquipment((list) => (e.target.checked ? [...list, v] : list.filter((x) => x !== v)))}
                  className="sr-only"
                />
                {on ? <Check className="size-3.5" aria-hidden /> : null}
                {l}
              </label>
            );
          })}
        </div>
        {fe(state, "equipment") ? (
          <p role="alert" className="mt-1.5 text-sm text-bad">
            {fe(state, "equipment")}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="text-label mb-1.5 text-ink-2" id="p-units-label">
            Units
          </p>
          <input type="hidden" name="units" value={units} />
          <Segmented
            label="Units"
            value={units}
            onChange={setUnits}
            options={[
              { value: "metric", label: "Metric (kg, cm)" },
              { value: "imperial", label: "Imperial (lb, ft)" },
            ]}
          />
        </div>
        {units === "metric" ? (
          <Field label="Height (cm)" htmlFor="p-height" error={fe(state, "height")}>
            <Input id="p-height" name="heightCm" inputMode="decimal" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="Optional" className="tnum" />
          </Field>
        ) : (
          <fieldset>
            <legend className="text-label mb-1.5 text-ink-2">Height</legend>
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <Input aria-label="Feet" name="heightFt" inputMode="numeric" value={heightFt} onChange={(e) => setHeightFt(e.target.value)} placeholder="ft" className="pr-10 tnum" />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[12px] font-bold uppercase text-ink-2">ft</span>
              </div>
              <div className="relative">
                <Input aria-label="Inches" name="heightIn" inputMode="numeric" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} placeholder="in" className="pr-10 tnum" />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[12px] font-bold uppercase text-ink-2">in</span>
              </div>
            </div>
            {fe(state, "height") ? (
              <p role="alert" className="mt-1.5 text-sm text-bad">
                {fe(state, "height")}
              </p>
            ) : null}
          </fieldset>
        )}
      </div>

      <div className="flex justify-end border-t border-line pt-5">
        <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto" disabled={pending}>
          {pending ? "Saving…" : "Save training profile"}
        </Button>
      </div>
    </form>
  );
}
