/** Session-level calculations: volume, counts, muscle groups. Pure. */
import { estimateOneRm, type OneRmFormula } from "./one-rm";

export type SummarySet = {
  weightKg: number | null;
  reps: number | null;
  completed: boolean;
  setType?: string;
  durationSec?: number | null;
};

/** Volume load (kg × reps). Warm-ups excluded so the number reflects real work. */
export function setVolume(s: SummarySet): number {
  if (!s.completed || s.setType === "warmup") return 0;
  return (s.weightKg ?? 0) * (s.reps ?? 0);
}

export function sessionTotals(sets: SummarySet[]) {
  let volumeKg = 0;
  let workSets = 0;
  let reps = 0;
  for (const s of sets) {
    // Warm-ups are excluded from every total so sets, reps and volume describe the same work.
    if (!s.completed || s.setType === "warmup") continue;
    workSets++;
    reps += s.reps ?? 0;
    volumeKg += setVolume(s);
  }
  return { volumeKg, sets: workSets, reps };
}

export function setOneRm(s: SummarySet, formula: OneRmFormula): number | null {
  if (!s.completed || s.setType === "warmup") return null;
  return estimateOneRm(s.weightKg, s.reps, formula);
}

export const MUSCLE_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  lats: "Lats",
  traps: "Traps",
  shoulders: "Shoulders",
  front_delts: "Front delts",
  side_delts: "Side delts",
  rear_delts: "Rear delts",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  lower_back: "Lower back",
  glutes: "Glutes",
  quads: "Quads",
  hamstrings: "Hamstrings",
  adductors: "Adductors",
  calves: "Calves",
  full_body: "Full body",
  cardio: "Conditioning",
};

/** Collapse fine-grained muscles into the groups people talk about ("Chest / Shoulders"). */
export const MUSCLE_FAMILY: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  lats: "Back",
  traps: "Back",
  lower_back: "Back",
  shoulders: "Shoulders",
  front_delts: "Shoulders",
  side_delts: "Shoulders",
  rear_delts: "Shoulders",
  biceps: "Arms",
  triceps: "Arms",
  forearms: "Arms",
  abs: "Core",
  obliques: "Core",
  glutes: "Glutes",
  quads: "Legs",
  hamstrings: "Legs",
  adductors: "Legs",
  calves: "Legs",
  full_body: "Full body",
  cardio: "Conditioning",
};

/** Ordered list of muscle families weighted by how many sets targeted them. */
export function muscleFamilies(exercises: { primaryMuscles: string[]; sets: number }[], limit = 3): string[] {
  const score = new Map<string, number>();
  for (const ex of exercises) {
    for (const m of ex.primaryMuscles) {
      const fam = MUSCLE_FAMILY[m] ?? m;
      score.set(fam, (score.get(fam) ?? 0) + Math.max(1, ex.sets));
    }
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k]) => k);
}

/** Rough session length: work time per set + prescribed rest. */
export function estimateMinutes(blocks: { sets: number; restSec: number | null }[]): number {
  const sec = blocks.reduce((t, b) => t + b.sets * (40 + (b.restSec ?? 90)), 0);
  return Math.max(10, Math.round(sec / 60 / 5) * 5);
}
