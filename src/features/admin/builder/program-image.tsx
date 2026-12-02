"use client";

import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { setProgramImageAction } from "@/app/(app)/admin/programs/actions";
import { uploadFile, useRunner } from "../ui";

export function ProgramImage({ programId, imageUrl, accent, name }: { programId: string; imageUrl: string | null; accent: string | null; name: string }) {
  const toast = useToast();
  const { run, pending } = useRunner();
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    const up = await uploadFile(file, "program_image");
    setUploading(false);
    if (input.current) input.current.value = "";
    if (!up.ok) {
      toast.push({ title: "Upload failed", body: up.error, tone: "bad", durationMs: 7000 });
      return;
    }
    await run(() => setProgramImageAction(programId, up.id), { success: "Cover image updated" });
  };

  const busy = uploading || pending;
  return (
    <section aria-labelledby="cover-title" className="mb-6 border-b border-line pb-6">
      <h2 id="cover-title" className="text-label mb-3 text-ink-2">
        Cover image
      </h2>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          className="relative aspect-[16/9] w-full max-w-[16rem] overflow-hidden rounded-soft border border-line bg-surface-3"
          style={!imageUrl && accent ? { backgroundColor: accent } : undefined}
        >
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt={`${name} cover`} className="size-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center px-4 text-center text-[12px] font-bold text-ink-2 mix-blend-luminosity">
              {accent ? "No image: the accent colour is used" : "No image"}
            </span>
          )}
          {busy ? (
            <span className="absolute inset-0 grid place-items-center bg-black/50">
              <LoaderCircle className="size-6 animate-spin text-chalk" aria-label="Uploading" />
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            id="cover-file"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button variant="secondary" size="sm" className="h-10 px-4 text-[12px]" icon={<ImagePlus className="size-4" />} disabled={busy} onClick={() => input.current?.click()}>
            {imageUrl ? "Replace image" : "Upload image"}
          </Button>
          {imageUrl ? (
            <Button variant="ghost" size="sm" className="h-10 px-4 text-[12px]" icon={<Trash2 className="size-4" />} disabled={busy} onClick={() => run(() => setProgramImageAction(programId, null), { success: "Cover image removed" })}>
              Remove
            </Button>
          ) : null}
          <p className="w-full text-[12px] text-ink-3">JPEG, PNG, WebP or GIF up to 8 MB. Wide images (16:9) crop best.</p>
        </div>
      </div>
    </section>
  );
}
