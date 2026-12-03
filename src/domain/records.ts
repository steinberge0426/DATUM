/**
 * Personal record detection. Pure: give it the previous bests and a session's sets,
 * it returns the records that session set. Warm-ups never count.
 */
import { estimateOneRm, type OneRmFormula } from "./one-rm";

export type RecordKind = "max_weight" | "max_reps" | "est_1rm" | "best_set_volume" | "session_volume";

export type Bests = Partial<Record<RecordKind, number>>;

export type RecordSet = {
  id: string;
  weightKg: number | null;
  reps: number | null;
  completed: boolean;
  setType?: string;
};

export type DetectedRecord = {
  kind: RecordKind;
  value: number;
  previousValue: number | null;
  setId: string | null;
  weightKg: number | null;
  reps: number | null;
};

export const RECORD_LABELS: Record<RecordKind, string> = {
  est_1rm: "Estimated 1-rep max",
  max_weight: "Heaviest weight",
  max_reps: "Most reps",
  best_set_volume: "Best set",
  session_volume: "Session volume",
};

/** Tiny improvements (rounding noise) are not records. */
const EPSILON = 0.01;

const EXCLUDED = new Set(["warmup"]);

export function detectRecords(
  sets: RecordSet[],
  previous: Bests,
  opts: { formula: OneRmFormula; trackingType: string },
): DetectedRecord[] {
  const valid = sets.filter((s) => s.completed && !EXCLUDED.has(s.setType ?? "") && (s.reps ?? 0) > 0);
  if (!valid.length) return [];

  const weighted = opts.trackingType === "weight_reps" || opts.trackingType === "bodyweight_reps";
  const out: DetectedRecord[] = [];

  const consider = (kind: RecordKind, value: number, s: RecordSet | null) => {
    const prev = previous[kind];
    if (prev == null) {
      // First ever exposure establishes a baseline; we only celebrate beating something.
      out.push({ kind, value, previousValue: null, setId: s?.id ?? null, weightKg: s?.weightKg ?? null, reps: s?.reps ?? null });
      return;
    }
    if (value > prev + EPSILON) {
      out.push({ kind, value, previousValue: prev, setId: s?.id ?? null, weightKg: s?.weightKg ?? null, reps: s?.reps ?? null });
    }
  };

  if (weighted) {
    const loaded = valid.filter((s) => (s.weightKg ?? 0) > 0);
    if (loaded.length) {
      const heaviest = maxBy(loaded, (s) => (s.weightKg ?? 0) * 1000 + (s.reps ?? 0));
      consider("max_weight", heaviest.weightKg ?? 0, heaviest);

      const e1rm = maxBy(loaded, (s) => estimateOneRm(s.weightKg, s.reps, opts.formula) ?? 0);
      consider("est_1rm", estimateOneRm(e1rm.weightKg, e1rm.reps, opts.formula) ?? 0, e1rm);

      const vol = maxBy(loaded, (s) => (s.weightKg ?? 0) * (s.reps ?? 0));
      consider("best_set_volume", (vol.weightKg ?? 0) * (vol.reps ?? 0), vol);

      const session = loaded.reduce((a, s) => a + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
      consider("session_volume", session, null);
    }
  }

  // "Most reps" only means something for rep-counted work; timed, distance and calorie
  // sets may still carry a rep count (1 per "set") that is not a record of anything.
  if (opts.trackingType === "reps" || opts.trackingType === "bodyweight_reps") {
    const most = maxBy(valid, (s) => s.reps ?? 0);
    consider("max_reps", most.reps ?? 0, most);
  }

  return out;
}

/** Priority when an exercise beats several bests at once — we headline one. */
const HEADLINE_ORDER: RecordKind[] = ["est_1rm", "max_weight", "max_reps", "best_set_volume"];

/**
 * Records worth celebrating: improvements over an existing best (not first baselines),
 * at most one per exercise so the summary reads "2 PRs", not "11 PRs".
 */
export function celebratable(records: DetectedRecord[]): DetectedRecord[] {
  const improved = records.filter((r) => r.previousValue != null && r.kind !== "session_volume" && r.kind !== "best_set_volume");
  for (const kind of HEADLINE_ORDER) {
    const hit = improved.find((r) => r.kind === kind);
    if (hit) return [hit];
  }
  return [];
}

function maxBy<T>(items: T[], score: (t: T) => number): T {
  let best = items[0];
  let bestScore = score(best);
  for (const it of items.slice(1)) {
    const sc = score(it);
    if (sc > bestScore) {
      best = it;
      bestScore = sc;
    }
  }
  return best;
}
