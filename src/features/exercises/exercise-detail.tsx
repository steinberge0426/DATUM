/**
 * Reusable exercise detail the way the Exercise board reads it: what it works (the sentence and
 * the body figure with its key), how to do it as numbered soft rows, then the cues in one quiet
 * paragraph. Used on the exercise page (h2 titles) and inside workout mode's info sheet (h3).
 */
import type { MuscleGroup } from "@/server/db/schema";
import { SectionHeading } from "@/components/ui/primitives";
import { RowList } from "@/components/ui/rows";
import { MuscleFigurePair } from "./muscle-figure";

export type ExerciseDetailData = {
  name: string;
  description: string | null;
  instructions: string[] | null;
  formCues: string[] | null;
  commonMistakes: string[] | null;
  primaryMuscles: string[];
  secondaryMuscles: string[] | null;
  equipment: string;
  difficulty: string;
  movementPattern: string | null;
  trackingType: string;
  notes?: string | null;
  isCustom?: boolean;
  media: {
    id: string;
    kind: "video" | "gif" | "image";
    url: string;
    posterUrl: string | null;
    alt: string | null;
  }[];
};

/** "Bend the bar apart. Touch the same spot every rep." — short lines joined into one paragraph. */
export function sentences(lines: readonly string[] | null | undefined): string {
  return (lines ?? [])
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/[.!?]$/.test(l) ? l : `${l}.`))
    .join(" ");
}

export function ExerciseDetail({ ex, compact = false, headingLevel = "h3" }: { ex: ExerciseDetailData; compact?: boolean; headingLevel?: "h2" | "h3" }) {
  const media = ex.media[0];
  const Sub = headingLevel === "h2" ? "h3" : "h3";
  const cues = sentences(ex.formCues);
  const mistakes = sentences(ex.commonMistakes);
  return (
    <div>
      <section aria-label="What it works">
        <SectionHeading as={headingLevel} title="What it works" />
        {ex.description ? <p className="mt-3.5 text-[14px] leading-[1.45] text-iron-200">{ex.description}</p> : null}
        {media ? (
          <div className="mt-3.5 overflow-hidden rounded-soft border border-line bg-app">
            {media.kind === "video" ? (
              <video src={media.url} poster={media.posterUrl ?? undefined} controls muted playsInline loop preload="none" className="aspect-video w-full object-contain" aria-label={media.alt ?? `${ex.name} demonstration`} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={media.url} alt={media.alt ?? `${ex.name} demonstration`} loading="lazy" decoding="async" className="aspect-video w-full object-contain" />
            )}
          </div>
        ) : null}
        <div className="mt-3.5 rounded-soft border border-line bg-surface py-3.5">
          <MuscleFigurePair primary={ex.primaryMuscles as MuscleGroup[]} secondary={(ex.secondaryMuscles ?? []) as MuscleGroup[]} size={compact ? 96 : 110} grouped captions />
        </div>
      </section>

      {ex.instructions?.length ? (
        <section className="mt-[26px]" aria-label="How to do it">
          <SectionHeading as={headingLevel} title="How to do it" />
          <RowList as="ol" className="mt-2.5">
            {ex.instructions.map((step, i) => (
              <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] items-baseline gap-2 rounded-soft border border-line bg-surface px-3.5 py-[11px]">
                <span className="text-[18px] font-black font-condensed text-ink-2 tnum">{i + 1}</span>
                <span className="text-[14px] leading-[1.4] text-ink">{step}</span>
              </li>
            ))}
          </RowList>
        </section>
      ) : null}

      {cues ? (
        <section className="mt-[26px]" aria-label="Cues">
          <SectionHeading as={Sub} title="Cues" />
          <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">{cues}</p>
        </section>
      ) : null}
      {mistakes ? (
        <section className="mt-[26px]" aria-label="Avoid">
          <SectionHeading as={Sub} title="Avoid" />
          <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">{mistakes}</p>
        </section>
      ) : null}
      {ex.notes ? (
        <section className="mt-[26px]" aria-label="Notes">
          <SectionHeading as={Sub} title="Notes" />
          <p className="mt-3 rounded-soft border border-line bg-surface-2 px-3.5 py-3 text-[13px] leading-[1.5] text-ink-2">{ex.notes}</p>
        </section>
      ) : null}
    </div>
  );
}
