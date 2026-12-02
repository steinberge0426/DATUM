"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, LoaderCircle, Trash2, Upload } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { addMediaAction, deleteMediaAction, moveMediaAction, setMediaPosterAction, updateMediaAltAction } from "@/app/(app)/admin/exercises/actions";
import { BlurInput, ConfirmSheet, uploadFile, useConfirm, useRunner } from "./ui";

type Media = { id: string; kind: "video" | "gif" | "image"; url: string; posterUrl: string | null; alt: string | null; position: number };

const KIND_LABEL = { video: "Video", gif: "GIF", image: "Image" } as const;

export function ExerciseMedia({ exerciseId, exerciseName, media }: { exerciseId: string; exerciseName: string; media: Media[] }) {
  const toast = useToast();
  const { run } = useRunner();
  const [uploading, setUploading] = useState(false);
  const [alt, setAlt] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const del = useConfirm();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    const up = await uploadFile(f, "exercise_media");
    setUploading(false);
    if (file.current) file.current.value = "";
    if (!up.ok) {
      toast.push({ title: "Upload failed", body: up.error, tone: "bad", durationMs: 7000 });
      return;
    }
    const r = await run(() => addMediaAction(exerciseId, up.id, alt.trim() || null), { success: "Media added" });
    if (r?.ok) setAlt("");
  };

  return (
    <section aria-labelledby="media-title">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="media-title" className="text-label text-ink-2">
          Media
        </h2>
        <span className="text-label text-ink-2 tnum">
          {media.length} {media.length === 1 ? "file" : "files"}
        </span>
      </div>
      <div className="px-5 py-4">
        <p className="text-[12px] text-ink-2">The first item is the one athletes see first and the thumbnail in lists. Videos can have a poster image.</p>

        {media.length ? (
          <ol className="mt-4 space-y-4">
            {media.map((m, i) => (
              <li key={m.id} className="border-b border-line pb-4 last:border-b-0 last:pb-0">
                <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 xl:grid-cols-[10rem_minmax(0,1fr)_auto]">
                  <div className="relative aspect-video w-full overflow-hidden rounded-soft border border-line bg-surface-3">
                    {m.kind === "video" ? (
                      <video src={m.url} poster={m.posterUrl ?? undefined} controls muted playsInline preload="metadata" className="size-full object-contain" aria-label={m.alt ?? `${exerciseName} video`} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.url} alt={m.alt ?? `${exerciseName} demonstration`} loading="lazy" className="size-full object-contain" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-label text-ink-2 tnum">{String(i + 1).padStart(2, "0")}</span>
                      <Chip>{KIND_LABEL[m.kind]}</Chip>
                      {i === 0 ? <Chip tone="signal">Shown first</Chip> : null}
                    </div>
                    <p className="mt-1.5 truncate text-[12px] text-ink-3">{m.posterUrl ? "Poster set" : m.kind === "video" ? "No poster" : KIND_LABEL[m.kind]}</p>
                  </div>
                  <div className="col-span-2 -ml-2 flex justify-end xl:col-span-1 xl:ml-0">
                    <IconButton size="sm" label="Move earlier" disabled={i === 0} onClick={() => run(() => moveMediaAction(m.id, -1))}>
                      <ArrowUp className="size-4" />
                    </IconButton>
                    <IconButton size="sm" label="Move later" disabled={i === media.length - 1} onClick={() => run(() => moveMediaAction(m.id, 1))}>
                      <ArrowDown className="size-4" />
                    </IconButton>
                    <IconButton size="sm" label="Delete media" className="text-bad hover:text-bad" onClick={() => del.ask(() => run(() => deleteMediaAction(m.id), { success: "Media deleted" }))}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </div>
                <div className="mt-3">
                  <label htmlFor={`alt-${m.id}`} className="text-label mb-1.5 block text-ink-2">
                    Alt text
                  </label>
                  <BlurInput id={`alt-${m.id}`} value={m.alt} onSave={(v) => run(() => updateMediaAltAction(m.id, v ? String(v) : null))} maxLength={200} placeholder="Describe what the media shows" />
                </div>
                {m.kind === "video" ? <PosterControl media={m} /> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 rounded-soft border border-dashed border-line-strong px-4 py-4 text-[13px] text-ink-2">No media yet. Without media, athletes see a muscle map.</p>
        )}

        <div className="mt-4">
          <label htmlFor="new-media-alt" className="text-label mb-1.5 block text-ink-2">
            Alt text for the next upload
          </label>
          <input id="new-media-alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={200} placeholder="e.g. Side view of the full movement" className={cn(inputClass, "h-10 bg-app px-3 text-[13px]")} />
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          <Button
            variant="ghost"
            size="md"
            disabled={uploading || media.length >= 12}
            icon={uploading ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
            onClick={() => file.current?.click()}
            className="mt-3 h-auto min-h-24 w-full flex-col gap-1.5 whitespace-normal border border-dashed border-line-strong text-[12px] tracking-[0.08em]"
          >
            {uploading ? "Uploading" : "Upload media"}
            <span className="block text-balance text-[12px] font-medium normal-case tracking-normal text-ink-2">Images and GIFs up to 8 MB, MP4 or WebM video up to 40 MB. At most 12 items.</span>
          </Button>
        </div>
      </div>

      <ConfirmSheet open={del.open} onClose={del.close} onConfirm={del.confirm} title="Delete this media?" body="The file is removed from the library and from every page that shows this exercise." confirmLabel="Delete media" />
    </section>
  );
}

function PosterControl({ media }: { media: Media }) {
  const toast = useToast();
  const { run } = useRunner();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const up = await uploadFile(f, "exercise_media");
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!up.ok) {
      toast.push({ title: "Upload failed", body: up.error, tone: "bad", durationMs: 7000 });
      return;
    }
    await run(() => setMediaPosterAction(media.id, up.id), { success: "Poster updated" });
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      <Button variant="ghost" size="sm" disabled={busy} icon={busy ? <LoaderCircle className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} onClick={() => input.current?.click()}>
        {media.posterUrl ? "Replace poster" : "Add poster image"}
      </Button>
      {media.posterUrl ? (
        <Button variant="quiet" size="sm" disabled={busy} onClick={() => run(() => setMediaPosterAction(media.id, null), { success: "Poster removed" })}>
          Remove poster
        </Button>
      ) : null}
    </div>
  );
}
