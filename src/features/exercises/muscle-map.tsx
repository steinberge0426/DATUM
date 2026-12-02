/**
 * Abstract front/back muscle map. Primary muscles are filled with the signal colour,
 * secondary muscles with a hatched chalk fill, so the distinction survives without colour.
 */
type Region = { id: string; d: string };

// Shapes are deliberately geometric: a diagram, not an illustration.
const FRONT: Region[] = [
  { id: "front_delts", d: "M30 62 q-10 4 -12 18 l10 4 q2 -12 8 -16z M90 62 q10 4 12 18 l-10 4 q-2 -12 -8 -16z" },
  { id: "side_delts", d: "M18 80 q-2 6 0 10 l8 2 l2 -8z M102 80 q2 6 0 10 l-8 2 l-2 -8z" },
  { id: "chest", d: "M38 62 h20 v24 q-12 4 -22 -2 q-2 -14 2 -22z M62 62 h20 q4 8 2 22 q-10 6 -22 2z" },
  { id: "biceps", d: "M18 94 l9 2 l-2 26 l-9 -2z M102 94 l-9 2 l2 26 l9 -2z" },
  { id: "forearms", d: "M16 124 l9 2 l-3 30 l-8 -2z M104 124 l-9 2 l3 30 l8 -2z" },
  { id: "abs", d: "M50 90 h20 v40 q-10 6 -20 0z" },
  { id: "obliques", d: "M38 92 l10 0 l0 36 l-8 -4z M82 92 l-10 0 l0 36 l8 -4z" },
  { id: "adductors", d: "M54 138 l6 0 l0 34 l-8 -6z M66 138 l-6 0 l0 34 l8 -6z" },
  { id: "quads", d: "M38 136 l14 2 l2 38 l-4 18 l-12 -4 q-4 -28 0 -54z M82 136 l-14 2 l-2 38 l4 18 l12 -4 q4 -28 0 -54z" },
  { id: "calves", d: "M40 200 l10 0 l-1 34 l-8 0z M80 200 l-10 0 l1 34 l8 0z" },
];

const BACK: Region[] = [
  { id: "traps", d: "M48 48 h24 l10 14 h-44z" },
  { id: "rear_delts", d: "M30 62 q-10 4 -12 18 l10 4 q2 -12 8 -16z M90 62 q10 4 12 18 l-10 4 q-2 -12 -8 -16z" },
  { id: "back", d: "M44 64 h32 l-4 22 h-24z" },
  { id: "lats", d: "M36 66 l10 0 l2 40 l-10 -8 q-4 -14 -2 -32z M84 66 l-10 0 l-2 40 l10 -8 q4 -14 2 -32z" },
  { id: "triceps", d: "M18 92 l9 2 l-2 26 l-9 -2z M102 92 l-9 2 l2 26 l9 -2z" },
  { id: "forearms", d: "M16 124 l9 2 l-3 30 l-8 -2z M104 124 l-9 2 l3 30 l8 -2z" },
  { id: "lower_back", d: "M50 90 h20 v30 h-20z" },
  { id: "glutes", d: "M40 124 h18 v20 q-12 4 -20 -4z M80 124 h-18 v20 q12 4 20 -4z" },
  { id: "hamstrings", d: "M40 148 l14 0 l0 40 l-12 0 q-4 -20 -2 -40z M80 148 l-14 0 l0 40 l12 0 q4 -20 2 -40z" },
  { id: "calves", d: "M40 196 l12 0 l-2 38 l-8 0z M80 196 l-12 0 l2 38 l8 0z" },
];

const ALIASES: Record<string, string[]> = {
  shoulders: ["front_delts", "side_delts", "rear_delts"],
  back: ["back", "lats"],
  full_body: ["chest", "back", "quads", "glutes", "hamstrings", "abs", "front_delts"],
};

function expand(ms: string[]) {
  return new Set(ms.flatMap((m) => [m, ...(ALIASES[m] ?? [])]));
}

function Figure({ regions, primary, secondary, label }: { regions: Region[]; primary: Set<string>; secondary: Set<string>; label: string }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <svg viewBox="0 0 120 244" className="h-48 w-auto" role="img" aria-label={label}>
        <defs>
          <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="var(--surface-3)" />
            <rect width="1.6" height="4" fill="var(--color-chalk-dim)" />
          </pattern>
        </defs>
        {/* silhouette */}
        <circle cx="60" cy="30" r="14" fill="var(--surface-3)" />
        <rect x="34" y="46" width="52" height="96" rx="16" fill="var(--surface-2)" />
        {regions.map((r) => (
          <path
            key={r.id + r.d.slice(0, 8)}
            d={r.d}
            fill={primary.has(r.id) ? "var(--color-signal)" : secondary.has(r.id) ? "url(#hatch)" : "var(--surface-3)"}
            stroke="var(--bg)"
            strokeWidth="1"
          />
        ))}
      </svg>
      <figcaption className="text-label text-ink-3">{label}</figcaption>
    </figure>
  );
}

export function MuscleMap({ primary, secondary = [] }: { primary: string[]; secondary?: string[] }) {
  const p = expand(primary);
  const s = expand(secondary);
  return (
    <div className="flex items-start justify-center gap-8 rounded-soft border border-line bg-surface-2 py-5">
      <Figure regions={FRONT} primary={p} secondary={s} label="Front" />
      <Figure regions={BACK} primary={p} secondary={s} label="Back" />
    </div>
  );
}
