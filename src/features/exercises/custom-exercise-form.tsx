"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";
import { Upload, X } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";
import { createExerciseAction, type ExerciseFormState } from "@/app/(app)/exercises/actions";

const TRACKING: { value: string; title: string; description: string }[] = [
  { value: "weight_reps", title: "Weight × reps", description: "Barbell, dumbbell, cable or machine work." },
  { value: "bodyweight_reps", title: "Bodyweight × reps", description: "Reps with optional added load, like pull-ups." },
  { value: "reps", title: "Reps", description: "Count reps without load." },
  { value: "duration", title: "Time", description: "Holds and timed sets, like planks." },
  { value: "distance", title: "Distance", description: "Carries, sled pushes, rowing." },
  { value: "calories", title: "Calories", description: "Bikes and machines that report calories." },
];

const PATTERNS: Record<string, string> = {
  horizontal_push: "Horizontal push",
  vertical_push: "Vertical push",
  horizontal_pull: "Horizontal pull",
  vertical_pull: "Vertical pull",
  squat: "Squat",
  hinge: "Hinge",
  lunge: "Lunge",
  isolation_upper: "Upper-body isolation",
  isolation_lower: "Lower-body isolation",
  core: "Core",
  carry: "Carry",
  conditioning: "Conditioning",
};

const MUSCLES = Object.entries(MUSCLE_LABELS);

type Media = { id: string; url: string; isVideo: boolean; name: string };

function fe(state: ExerciseFormState, k: string) {
  return state?.fieldErrors?.[k]?.[0];
}

const optional = <span className="font-medium normal-case tracking-normal text-ink-3">— optional</span>;

export function CustomExerciseForm({ defaultName }: { defaultName: string }) {
  const [state, formAction, submitting] = useActionState(createExerciseAction, undefined);
  const [, start] = useTransition();
  const [primary, setPrimary] = useState<string[]>([]);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [media, setMedia] = useState<Media | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();

  async function upload(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("purpose", "exercise_custom");
      const res = await fetch("/api/uploads", { method: "POST", body, credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { id?: string; url?: string; mime?: string; error?: string } | null;
      if (!res.ok || !json?.id || !json.url) {
        setUploadError(json?.error ?? `Upload failed (${res.status}).`);
        return;
      }
      setMedia({ id: json.id, url: json.url, isVideo: (json.mime ?? file.type).startsWith("video/"), name: file.name });
    } catch {
      setUploadError("No connection. Check your signal and try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const pending = submitting || uploading;

  return (
    <form
      noValidate
      className="space-y-[22px]"
      onSubmit={(e) => {
        e.preventDefault();
        // Dispatch manually so React does not reset the form when validation fails.
        const fd = new FormData(e.currentTarget);
        start(() => formAction(fd));
      }}
    >
      <FormError message={state?.error} />

      <Field label="Name" htmlFor="name" error={fe(state, "name")}>
        <Input id="name" name="name" defaultValue={defaultName} required maxLength={80} autoComplete="off" aria-invalid={!!fe(state, "name")} placeholder="Hack squat (Gym 80)" className="h-14" />
      </Field>

      <MuscleGroup
        legend="Primary muscles"
        hint="The muscles doing most of the work."
        name="primaryMuscles"
        value={primary}
        onChange={(v) => {
          setPrimary(v);
          setSecondary((s) => s.filter((m) => !v.includes(m)));
        }}
        error={fe(state, "primaryMuscles")}
      />
      <MuscleGroup
        legend="Secondary muscles"
        hint="Optional. Muscles that assist."
        name="secondaryMuscles"
        value={secondary}
        disabled={primary}
        onChange={setSecondary}
        error={fe(state, "secondaryMuscles")}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label="Equipment" htmlFor="equipment" error={fe(state, "equipment")}>
          <Select id="equipment" name="equipment" defaultValue="" aria-invalid={!!fe(state, "equipment")} className="h-14 font-bold">
            <option value="" disabled>
              Choose…
            </option>
            {Object.entries(EQUIPMENT_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Track by" htmlFor="trackingType" error={fe(state, "trackingType")}>
          <Select id="trackingType" name="trackingType" defaultValue="weight_reps" aria-invalid={!!fe(state, "trackingType")} className="h-14 font-bold">
            {TRACKING.map((t) => (
              <option key={t.value} value={t.value} title={t.description}>
                {t.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Body region" htmlFor="bodyRegion" error={fe(state, "bodyRegion")}>
          <Select id="bodyRegion" name="bodyRegion" defaultValue="" aria-invalid={!!fe(state, "bodyRegion")} className="h-14 font-bold">
            <option value="" disabled>
              Choose…
            </option>
            <option value="upper">Upper body</option>
            <option value="lower">Lower body</option>
            <option value="core">Core</option>
            <option value="full">Full body</option>
          </Select>
        </Field>
        <Field label={<>Pattern {optional}</>} htmlFor="movementPattern" error={fe(state, "movementPattern")} hint="Used to suggest substitutes.">
          <Select id="movementPattern" name="movementPattern" defaultValue="" className="h-14 font-bold">
            <option value="">None</option>
            {Object.entries(PATTERNS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label={<>How to do it {optional}</>} htmlFor="instructions" error={fe(state, "instructions")} hint="One step per line.">
        <Textarea id="instructions" name="instructions" rows={5} maxLength={4000} aria-invalid={!!fe(state, "instructions")} />
      </Field>

      <Field label={<>Notes {optional}</>} htmlFor="notes" error={fe(state, "notes")} hint="Seat height, pin settings, anything you want to remember.">
        <Textarea id="notes" name="notes" rows={3} maxLength={1000} aria-invalid={!!fe(state, "notes")} />
      </Field>

      <div>
        <p className="text-label mb-1.5 text-ink-2" id={`${fileId}-label`}>
          Demo video or photo {optional}
        </p>
        <input type="hidden" name="uploadId" value={media?.id ?? ""} />
        {media ? (
          <div className="flex items-start gap-4 rounded-soft border border-line bg-surface p-3">
            <div className="w-40 shrink-0 overflow-hidden rounded-soft bg-app">
              {media.isVideo ? (
                <video src={media.url} muted playsInline controls preload="metadata" className="aspect-video w-full object-contain" aria-label="Uploaded video preview" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.url} alt="Uploaded image preview" className="aspect-video w-full object-contain" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold text-ink">{media.name}</p>
              <p className="text-label mt-1 text-ink-3">Uploaded</p>
              <Button variant="quiet" className="-ml-3 mt-1" icon={<X className="size-4" />} onClick={() => setMedia(null)} disabled={pending}>
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <label
            htmlFor={fileId}
            className={cn(
              "flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-2 rounded-soft border border-dashed border-line-strong px-4 py-5 text-center text-ink-2 transition-colors hover:border-ink-3 hover:text-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal",
              uploading && "pointer-events-none opacity-60",
            )}
          >
            <Upload className="size-6" strokeWidth={1.8} aria-hidden />
            <span className="text-[12px] font-extrabold uppercase tracking-[0.08em]">{uploading ? "Uploading…" : "Upload · MP4, WebM, JPG, PNG, WebP, GIF"}</span>
            <span className="text-xs text-ink-3">Images up to 8 MB, video up to 40 MB</span>
            <input
              ref={fileRef}
              id={fileId}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              className="sr-only"
              aria-describedby={`${fileId}-label`}
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
              }}
            />
          </label>
        )}
        {uploadError || fe(state, "media") ? (
          <p role="alert" className="mt-1.5 text-sm text-bad">
            {uploadError ?? fe(state, "media")}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2.5 pt-2">
        <Button type="submit" variant="primary" size="xl" className="w-full" disabled={pending}>
          {submitting ? "Saving…" : uploading ? "Waiting for upload…" : "Save exercise"}
        </Button>
        <ButtonLink href="/exercises" variant="quiet" size="lg" className="w-full">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}

function MuscleGroup({
  legend,
  hint,
  name,
  value,
  onChange,
  disabled = [],
  error,
}: {
  legend: string;
  hint: string;
  name: string;
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: string[];
  error?: string;
}) {
  return (
    <fieldset aria-describedby={`${name}-hint`}>
      <legend className="text-label text-ink-2">{legend}</legend>
      <p id={`${name}-hint`} className="mb-2 mt-1 text-xs text-ink-3">
        {hint}
      </p>
      <div className="flex flex-wrap gap-2">
        {MUSCLES.map(([m, label]) => {
          const on = value.includes(m);
          const off = disabled.includes(m);
          return (
            <label
              key={m}
              className={cn(
                "relative inline-flex min-h-11 cursor-pointer select-none items-center rounded-soft border px-3 text-[12px] font-extrabold uppercase tracking-[0.06em] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal",
                on ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
                off && "cursor-not-allowed opacity-40",
              )}
            >
              <input
                type="checkbox"
                name={name}
                value={m}
                checked={on}
                disabled={off}
                onChange={(e) => onChange(e.target.checked ? [...value, m] : value.filter((x) => x !== m))}
                className="sr-only"
              />
              {label}
            </label>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-bad">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
