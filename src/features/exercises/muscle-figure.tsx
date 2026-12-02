/**
 * Anatomical muscle figure. Polygons come from react-body-highlighter (MIT, (c) 2020 GV79) via
 * src/features/exercises/body-map-data.ts; see /licenses/react-body-highlighter.txt.
 *
 * Primary muscles are filled with the signal colour and glow; secondary muscles get a 45-degree
 * hatch so the distinction survives without colour. Server-safe: the only hook is `useId`, used to
 * keep two figures' pattern ids from colliding on one page.
 */
import { useId, type ReactElement } from "react";
import type { MuscleGroup } from "@/server/db/schema";
import { MUSCLE_LABELS } from "@/domain/summary";
import { BACK, FRONT, VIEW_BOX } from "./body-map-data";

export type FigureView = "front" | "back";

const BASE_FILL = "#1F1F1F";
const STROKE = "#0A0A0A";
const PRIMARY_FILL = "#3D7EFF";
const HATCH_STRIPE = "#6A6A6A";
const LEGEND_TEXT = "#9A9A9A";
const GLOW = {
  filter: "drop-shadow(0 0 4px rgb(61 126 255 / var(--glow-a)))",
} as const;

/**
 * App muscle group -> polygon keys in FRONT / BACK. Lossy where the source has no shape:
 * - lats: no lats polygon; shown as upper-back (same as "back").
 * - side_delts: no lateral-deltoid polygon; shown as front + back deltoids (same as "shoulders").
 * - adductors: only a posterior inner-thigh polygon exists (keyed "adductor"); the anterior
 *   "abductors" polygons sit on the hip and are left unused.
 * - cardio: nothing to highlight.
 * Keys present in the data but never mapped: head, neck, knees, abductors (silhouette only).
 */
export const MUSCLE_POLYGONS: Record<MuscleGroup, string[]> = {
  chest: ["chest"],
  back: ["upper-back"],
  lats: ["upper-back"],
  traps: ["trapezius"],
  shoulders: ["front-deltoids", "back-deltoids"],
  front_delts: ["front-deltoids"],
  side_delts: ["front-deltoids", "back-deltoids"],
  rear_delts: ["back-deltoids"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearm"],
  abs: ["abs"],
  obliques: ["obliques"],
  lower_back: ["lower-back"],
  glutes: ["gluteal"],
  quads: ["quadriceps"],
  hamstrings: ["hamstring"],
  adductors: ["adductor"],
  calves: ["calves", "left-soleus", "right-soleus"],
  full_body: ["chest", "upper-back", "quadriceps", "gluteal", "hamstring", "abs"],
  cardio: [],
};

/** Polygon keys a list of groups lights up. Unknown groups (stale data) resolve to nothing. */
export function polygonKeys(groups: readonly MuscleGroup[]): Set<string> {
  return new Set(groups.flatMap((g) => MUSCLE_POLYGONS[g] ?? []));
}

/** Front when any primary group has an anterior polygon, else back. */
export function pickView(primary: readonly MuscleGroup[]): FigureView {
  for (const key of polygonKeys(primary)) if (key in FRONT) return "front";
  return "back";
}

function names(groups: readonly MuscleGroup[]): string {
  return [...new Set(groups)].map((g) => MUSCLE_LABELS[g] ?? g).join(", ");
}

/** "Front view: primary Chest, Triceps; secondary Front delts." */
export function describeFigure(view: FigureView, primary: readonly MuscleGroup[], secondary: readonly MuscleGroup[] = []): string {
  const side = view === "front" ? "Front" : "Back";
  const parts: string[] = [];
  if (primary.length) parts.push(`primary ${names(primary)}`);
  if (secondary.length) parts.push(`secondary ${names(secondary)}`);
  return parts.length ? `${side} view: ${parts.join("; ")}.` : `${side} view: no muscles highlighted.`;
}

/** `useId` yields ":r1:" style tokens; SVG ids must stay within [A-Za-z0-9_-] to be referenced by url(#). */
function useSvgId(prefix: string): string {
  const raw = useId();
  return `${prefix}-${raw.replace(/[^A-Za-z0-9_-]/g, "")}`;
}

function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="3" height="3" fill={BASE_FILL} />
      <rect width="1" height="3" fill={HATCH_STRIPE} />
    </pattern>
  );
}

export type MuscleFigureProps = {
  primary: readonly MuscleGroup[];
  secondary?: readonly MuscleGroup[];
  view: FigureView;
  /** Rendered width in px; the figure is twice as tall. */
  size?: number;
  className?: string;
  /** Accessible description; defaults to a plain-words summary of the highlighted muscles. */
  label?: string;
  /** Hide from assistive tech when a parent carries the description (the front/back pair as one image). */
  decorative?: boolean;
};

export function MuscleFigure({ primary, secondary = [], view, size = 120, className, label, decorative = false }: MuscleFigureProps) {
  const hatchId = useSvgId("muscle-hatch");
  const data = view === "front" ? FRONT : BACK;
  const primaryKeys = polygonKeys(primary);
  const secondaryKeys = polygonKeys(secondary);

  // Base first, then secondary, then primary, so highlighted shapes (and the primary glow) sit on top.
  const base: ReactElement[] = [];
  const hatched: ReactElement[] = [];
  const lit: ReactElement[] = [];
  for (const [key, polygons] of Object.entries(data)) {
    const tier = primaryKeys.has(key) ? lit : secondaryKeys.has(key) ? hatched : base;
    polygons.forEach((points, i) => {
      tier.push(
        <polygon key={`${key}-${i}`} points={points} fill={tier === lit ? PRIMARY_FILL : tier === hatched ? `url(#${hatchId})` : BASE_FILL} stroke={STROKE} strokeWidth={0.6} strokeLinejoin="round" style={tier === lit ? GLOW : undefined} />,
      );
    });
  }

  return (
    <svg
      viewBox={VIEW_BOX}
      width={size}
      height={size * 2}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : (label ?? describeFigure(view, primary, secondary))}
      className={className}
      style={{ overflow: "visible" }}
    >
      <defs>
        <Hatch id={hatchId} />
      </defs>
      {base}
      {hatched}
      {lit}
    </svg>
  );
}

function Legend() {
  const hatchId = useSvgId("legend-hatch");
  return (
    <div className="flex items-center justify-center gap-4 text-[11px] font-medium" style={{ color: LEGEND_TEXT }}>
      <span className="inline-flex items-center gap-1.5">
        <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden>
          <rect width="10" height="10" fill={PRIMARY_FILL} />
        </svg>
        Primary
      </span>
      <span className="inline-flex items-center gap-1.5">
        <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden>
          <defs>
            <Hatch id={hatchId} />
          </defs>
          <rect width="10" height="10" fill={`url(#${hatchId})`} stroke={STROKE} strokeWidth={0.6} />
        </svg>
        Secondary
      </span>
    </div>
  );
}

export type MuscleFigurePairProps = {
  primary: readonly MuscleGroup[];
  secondary?: readonly MuscleGroup[];
  /** Width of each figure in px. */
  size?: number;
  className?: string;
  /** One `role="img"` for the pair ("Muscle diagram, front and back. Primary: …") with the figures decorative. */
  grouped?: boolean;
  /** FRONT / BACK under each figure. */
  captions?: boolean;
};

/** "Muscle diagram, front and back. Primary: Chest. Secondary: Front delts, Triceps." */
export function describePair(primary: readonly MuscleGroup[], secondary: readonly MuscleGroup[] = []): string {
  const parts = ["Muscle diagram, front and back."];
  if (primary.length) parts.push(`Primary: ${names(primary)}.`);
  if (secondary.length) parts.push(`Secondary: ${names(secondary)}.`);
  if (!primary.length && !secondary.length) parts.push("No muscles highlighted.");
  return parts.join(" ");
}

/** Front and back figures side by side with one shared legend. */
export function MuscleFigurePair({ primary, secondary = [], size = 120, className, grouped = false, captions = false }: MuscleFigurePairProps) {
  const views: FigureView[] = ["front", "back"];
  return (
    <div className={className}>
      <div className="flex items-start justify-center gap-9" role={grouped ? "img" : undefined} aria-label={grouped ? describePair(primary, secondary) : undefined}>
        {views.map((view) => (
          <div key={view}>
            <MuscleFigure view={view} primary={primary} secondary={secondary} size={size} decorative={grouped} className="block" />
            {captions ? (
              <span aria-hidden className="mt-2 block text-center text-label" style={{ color: LEGEND_TEXT }}>
                {view}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-3" aria-hidden={grouped ? true : undefined}>
        <Legend />
      </div>
    </div>
  );
}
