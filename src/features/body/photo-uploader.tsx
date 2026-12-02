"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Camera, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { addProgressPhotoAction } from "@/app/(app)/body/actions";

type Pose = "front" | "side" | "back" | "other";

/** Uploads an image to /api/uploads, then links it as a progress photo. */
export function PhotoUploader({ today }: { today: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [date, setDate] = useState(today);
  const [pose, setPose] = useState<Pose>("front");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const toast = useToast();
  const busy = uploading || saving;

  async function submit() {
    if (!file) {
      setError("Choose a photo first.");
      return;
    }
    setError(null);
    setUploading(true);
    let uploadId: string;
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("purpose", "progress_photo");
      const res = await fetch("/api/uploads", { method: "POST", body, credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !json?.id) {
        setError(json?.error ?? `Upload failed (${res.status}).`);
        return;
      }
      uploadId = json.id;
    } catch {
      setError("No connection. Check your signal and try again.");
      return;
    } finally {
      setUploading(false);
    }
    start(async () => {
      const res = await addProgressPhotoAction({ uploadId, date, pose });
      if (res.error) {
        setError(res.error);
        return;
      }
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      toast.push({ tone: "ok", title: "Photo added", body: "Only you can see your progress photos." });
    });
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="grid gap-2.5 border-t border-line pt-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
    >
      <div>
        <p className="text-label mb-1.5 text-ink-2">Photo</p>
        <label
          htmlFor={id}
          className={cn(
            "flex h-12 cursor-pointer items-center gap-2 rounded-soft border border-dashed border-line-strong bg-surface-2 px-3.5 text-[13px] font-semibold text-ink-2 transition-colors hover:border-iron-400 hover:text-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <Camera className="size-4 shrink-0 text-ink-3" aria-hidden />
          <span className="truncate">{file ? file.name : "Choose an image"}</span>
          <input
            ref={fileRef}
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              setError(null);
              setFile(e.target.files?.[0] ?? null);
            }}
          />
        </label>
      </div>
      <Field label="Date" htmlFor={`${id}-date`}>
        <Input id={`${id}-date`} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} disabled={busy} />
      </Field>
      <Field label="Pose" htmlFor={`${id}-pose`}>
        <Select id={`${id}-pose`} value={pose} onChange={(e) => setPose(e.target.value as Pose)} disabled={busy}>
          <option value="front">Front</option>
          <option value="side">Side</option>
          <option value="back">Back</option>
          <option value="other">Other</option>
        </Select>
      </Field>
      <Button type="submit" variant="secondary" size="lg" disabled={busy || !file} className="h-12" icon={<Plus className="size-4" aria-hidden />}>
        {uploading ? "Uploading…" : saving ? "Saving…" : "Add"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-bad sm:col-span-4">
          {error}
        </p>
      ) : null}
    </form>
  );
}
