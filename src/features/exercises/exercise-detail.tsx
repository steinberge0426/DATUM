/**
 * Reusable exercise detail: media (lazy-loaded), muscles, instructions, cues and
 * common mistakes. Used on the exercise page and inside workout mode.
 */
import { MUSCLE_LABELS } from "@/domain/summary";
import { EQUIPMENT_LABEL, LEVEL_LABEL } from "@/lib/format";
import { Chip } from "@/components/ui/primitives";
import { MuscleMap } from "./muscle-map";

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
  media: { id: string; kind: "video" | "gif" | "image"; url: string; posterUrl: string | null; alt: string | null }[];
};

const PATTERN_LABEL: Record<string, string> = {
  horizontal_push: "Horizontal push",
  vertical_push: "Vertical push",
  horizontal_pull: "Horizontal pull",
  vertical_pull: "Vertical pull",
  squat: "Squat",
  hinge: "Hinge",
  lunge: "Lunge",
  isolation_upper: "Upper isolation",
  isolation_lower: "Lower isolation",
  core: "Core",
  carry: "Carry",
  conditioning: "Conditioning",
};

const h = "text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink";

export function ExerciseDetail({ ex, compact = false }: { ex: ExerciseDetailData; compact?: boolean }) {
  const media = ex.media[0];
  return (
    <div className="space-y-7">
      {media ? (
        <div className="overflow-hidden rounded-soft border border-line bg-app">
          {media.kind === "video" ? (
            <video src={media.url} poster={media.posterUrl ?? undefined} controls muted playsInline loop preload="none" className="aspect-video w-full object-contain" aria-label={media.alt ?? `${ex.name} demonstration`} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media.url} alt={media.alt ?? `${ex.name} demonstration`} loading="lazy" decoding="async" className="aspect-video w-full object-contain" />
          )}
        </div>
      ) : (
        <MuscleMap primary={ex.primaryMuscles} secondary={ex.secondaryMuscles ?? []} />
      )}

      <div className="flex flex-wrap gap-2">
        <Chip>{EQUIPMENT_LABEL[ex.equipment] ?? ex.equipment}</Chip>
        <Chip>{LEVEL_LABEL[ex.difficulty] ?? ex.difficulty}</Chip>
        {ex.movementPattern ? <Chip>{PATTERN_LABEL[ex.movementPattern] ?? ex.movementPattern}</Chip> : null}
        {ex.isCustom ? <Chip tone="signal">Yours</Chip> : null}
      </div>

      {ex.description ? <p className="max-w-prose text-[15px] leading-relaxed text-ink-2">{ex.description}</p> : null}

      <section>
        <h3 className={h}>Muscles</h3>
        <dl className="mt-3.5 grid grid-cols-2 gap-4">
          <div>
            <dt className="text-label text-signal">Primary</dt>
            <dd className="mt-1.5 text-[16px] font-extrabold leading-snug text-ink">
              {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(", ")}
            </dd>
          </div>
          <div>
            <dt className="text-label text-ink-2">Secondary</dt>
            <dd className="mt-1.5 text-[16px] font-semibold leading-snug text-ink-2">
              {(ex.secondaryMuscles ?? []).length ? ex.secondaryMuscles!.map((m) => MUSCLE_LABELS[m] ?? m).join(", ") : <span className="text-ink-3">—</span>}
            </dd>
          </div>
        </dl>
      </section>

      {ex.instructions?.length ? (
        <section>
          <h3 className={h}>How to do it</h3>
          <ol className="mt-3.5 border-t border-line">
            {ex.instructions.map((step, i) => (
              <li key={i} className="grid grid-cols-[40px_minmax(0,1fr)] gap-2 border-b border-line py-3.5 text-[15px] leading-normal text-ink-2">
                <span className="font-condensed text-[22px] font-black leading-none text-ink-3 tnum">{String(i + 1).padStart(2, "0")}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <div className={compact ? "space-y-6" : "grid gap-5 sm:grid-cols-2"}>
        {ex.formCues?.length ? (
          <section>
            <h3 className={h}>Cues</h3>
            <ul className="mt-3 space-y-2.5">
              {ex.formCues.map((c, i) => (
                <li key={i} className="flex gap-2.5 text-[14px] leading-snug text-ink-2">
                  <span className="mt-[7px] size-1.5 shrink-0 rounded-soft bg-ok" aria-hidden />
                  {c}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {ex.commonMistakes?.length ? (
          <section>
            <h3 className={h}>Avoid</h3>
            <ul className="mt-3 space-y-2.5">
              {ex.commonMistakes.map((c, i) => (
                <li key={i} className="flex gap-2.5 text-[14px] leading-snug text-ink-2">
                  <span className="mt-[7px] size-1.5 shrink-0 rounded-soft bg-bad" aria-hidden />
                  {c}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      {ex.notes ? (
        <section>
          <h3 className={h}>Notes</h3>
          <p className="mt-3 rounded-soft border border-line bg-surface-2 p-3.5 text-sm leading-relaxed text-ink-2">{ex.notes}</p>
        </section>
      ) : null}
    </div>
  );
}
