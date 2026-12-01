import { formatDateLabel, type ISODate } from "@/domain/dates";
import { formatWeightValue, weightUnit, type UnitSystem } from "@/domain/units";

export function repRange(min: number | null | undefined, max: number | null | undefined): string {
  if (min == null && max == null) return "—";
  if (min == null || max == null || min === max) return String(min ?? max);
  return `${min}–${max}`;
}

export function prescriptionLabel(p: { sets: number; repsMin: number; repsMax: number; durationSec?: number | null } | null | undefined): string {
  if (!p) return "";
  if (p.durationSec) return `${p.sets} × ${p.durationSec} s`;
  return `${p.sets} × ${repRange(p.repsMin, p.repsMax)}`;
}

export function restLabel(sec: number | null | undefined): string {
  if (!sec) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} s`;
  return s ? `${m}:${String(s).padStart(2, "0")}` : `${m} min`;
}

/** "225 × 8" (no unit) — the unit is shown once per column/heading. */
export function setLine(weightKg: number | null | undefined, reps: number | null | undefined, units: UnitSystem): string {
  if (reps == null) return "—";
  if (weightKg == null || weightKg === 0) return `${reps} reps`;
  return `${formatWeightValue(weightKg, units)} × ${reps}`;
}

export function setLineWithUnit(weightKg: number | null | undefined, reps: number | null | undefined, units: UnitSystem): string {
  const l = setLine(weightKg, reps, units);
  return weightKg ? `${l.split(" × ")[0]} ${weightUnit(units)} × ${reps}` : l;
}

export function relativeDay(date: ISODate, today: ISODate): string {
  const d = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d > 1 && d < 7) return formatDateLabel(date, { weekday: "long" });
  return formatDateLabel(date, { weekday: "short", month: "short", day: "numeric" });
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(ms);
}

export const TECHNIQUE_LABEL: Record<string, string> = {
  none: "",
  drop_set: "Drop set",
  rest_pause: "Rest-pause",
  myo_reps: "Myo-reps",
  amrap: "AMRAP",
  failure: "To failure",
  tempo: "Tempo",
  isometric: "Isometric hold",
  cluster: "Cluster",
  partials: "Partials",
};

export const SET_TYPE_LABEL: Record<string, string> = {
  warmup: "Warm-up",
  working: "Working",
  top: "Top set",
  backoff: "Back-off",
  drop: "Drop",
  amrap: "AMRAP",
  failure: "Failure",
  myo: "Myo",
  rest_pause: "Rest-pause",
};

export const SET_TYPE_SHORT: Record<string, string> = {
  warmup: "W",
  working: "",
  top: "T",
  backoff: "B",
  drop: "D",
  amrap: "A",
  failure: "F",
  myo: "M",
  rest_pause: "RP",
};

export const GOAL_LABEL: Record<string, string> = {
  build_muscle: "Build muscle",
  get_stronger: "Get stronger",
  lose_fat: "Lose fat",
  general_fitness: "General fitness",
  athletic: "Athletic performance",
};

export const LEVEL_LABEL: Record<string, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

export const EQUIPMENT_LABEL: Record<string, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbells",
  cable: "Cables",
  machine: "Machines",
  smith_machine: "Smith machine",
  kettlebell: "Kettlebells",
  bands: "Bands",
  pullup_bar: "Pull-up bar",
  bench: "Bench",
  bodyweight: "Bodyweight",
};

/** For mid-sentence use: "today" / "tomorrow" lower-case, weekdays and dates keep their capitals. */
export function relativeDayPhrase(date: ISODate, today: ISODate): string {
  const r = relativeDay(date, today);
  return ["Today", "Tomorrow", "Yesterday"].includes(r) ? r.toLowerCase() : r;
}
