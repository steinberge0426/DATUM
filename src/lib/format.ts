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
  strongman: "Strongman gear",
};

/** For mid-sentence use: "today" / "tomorrow" lower-case, weekdays and dates keep their capitals. */
export function relativeDayPhrase(date: ISODate, today: ISODate): string {
  const r = relativeDay(date, today);
  return ["Today", "Tomorrow", "Yesterday"].includes(r) ? r.toLowerCase() : r;
}

/* ---------- Plain words (the plasma-glow boards: no coach shorthand on screen) ---------- */

/** "280 lb × 8 reps" / "8 reps" / "45 sec hold". The unit is spelled, lower case. */
export function setLineWords(weightKg: number | null | undefined, reps: number | null | undefined, units: UnitSystem, durationSec?: number | null): string {
  if (durationSec) return `${durationSec} sec hold`;
  if (reps == null) return "—";
  const repWord = reps === 1 ? "rep" : "reps";
  if (weightKg == null || weightKg === 0) return `${reps} ${repWord}`;
  return `${formatWeightValue(weightKg, units)} ${weightUnit(units)} × ${reps} ${repWord}`;
}

/** "4 sets of 6–8 reps" / "3 holds of 45 sec" / "1 set of 5 reps". */
export function prescriptionWords(p: { sets: number; repsMin: number; repsMax: number; durationSec?: number | null } | null | undefined): string {
  if (!p) return "";
  if (p.durationSec) return `${p.sets} ${p.sets === 1 ? "hold" : "holds"} of ${p.durationSec} sec`;
  const range = repRange(p.repsMin, p.repsMax);
  const single = p.repsMin === p.repsMax && p.repsMin === 1;
  return `${p.sets} ${p.sets === 1 ? "set" : "sets"} of ${range} ${single ? "rep" : "reps"}`;
}

/** "3 min" / "90 sec" / "2 min 30 sec" / "none". For the REST column and the prescription line. */
export function restWords(sec: number | null | undefined): string {
  if (!sec) return "none";
  if (sec < 120 && sec % 60 !== 0) return `${sec} sec`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
}

/** "leave 1 rep in the tank" / "leave 2 reps in the tank" / "effort 8 of 10" / "go to failure". */
export function effortWords(value: number | null | undefined, scale: "rir" | "rpe" = "rir"): string {
  if (value == null) return "";
  if (scale === "rpe") return value >= 10 ? "go to failure" : `effort ${value} of 10`;
  if (value <= 0) return "go to failure";
  return `leave ${value} ${value === 1 ? "rep" : "reps"} in the tank`;
}

/** Block names a beginner reads: the seed's Deload and Express become Easy and Test on screen. */
export function phaseWord(name: string | null | undefined, isDeload?: boolean | null): string {
  if (isDeload) return "Easy";
  const n = (name ?? "").trim();
  if (!n) return "";
  if (/deload/i.test(n)) return "Easy";
  if (/^express$/i.test(n)) return "Test";
  return n;
}

/** "21 of 48 workouts done". */
export function workoutsDone(done: number, total: number): string {
  return `${done} of ${total} ${total === 1 ? "workout" : "workouts"} done`;
}

/**
 * The week's line: sessions against the plan's days. A repeated or extra session is said as
 * "plus 1 extra" rather than "6 of 5 workouts done" (S-39).
 */
export function weekWorkoutsDone(done: number, planned: number): string {
  if (done <= planned) return workoutsDone(done, planned);
  return `${workoutsDone(planned, planned)}, plus ${done - planned} extra`;
}

/** "Week 6 of 12, day 2." / "Week 6 of 12." */
export function weekPhrase(week: number, totalWeeks: number, day?: number | null): string {
  return day ? `Week ${week} of ${totalWeeks}, day ${day}.` : `Week ${week} of ${totalWeeks}.`;
}

/** "Tempo: lower for 3 seconds, hold for 1, then drive up." from a tempo string like "3-1-1-0". */
export function tempoWords(raw: string | null | undefined): string {
  if (!raw) return "";
  const s = raw.trim().toUpperCase();
  const parts = /^[0-9X]{3,4}$/.test(s) ? s.split("") : s.split(/\s*[/\-:·.,\s]\s*/).filter(Boolean);
  if (parts.length < 3) return "";
  const [down, hold, up, top = "0"] = parts;
  const sec = (v: string) => (v === "X" ? null : Number(v));
  const d = sec(down);
  const h = sec(hold);
  const u = sec(up);
  const t = sec(top);
  const bits: string[] = [];
  bits.push(d == null ? "lower fast" : `lower for ${d} ${d === 1 ? "second" : "seconds"}`);
  if (h) bits.push(`hold for ${h}`);
  bits.push(u == null || u === 0 ? "then drive up" : u === 1 ? "then lift in 1" : `then lift in ${u}`);
  if (t) bits.push(`hold ${t} at the top`);
  return `Tempo: ${bits.join(", ")}.`;
}

/** Techniques with three plain words after the term, so a beginner knows what to do. */
export const TECHNIQUE_PLAIN: Record<string, string> = {
  none: "",
  drop_set: "drop set: lighten and keep going",
  rest_pause: "rest-pause: short rest, then more reps",
  myo_reps: "myo-reps, short rests and go again",
  amrap: "as many reps as you can",
  failure: "to failure",
  tempo: "tempo",
  isometric: "hold steady",
  cluster: "cluster: small groups of reps with short rests",
  partials: "partial reps: the short range only",
};

/**
 * A day name as display lines: "Upper A — Bench" stacks as two lines, but when one half already
 * says the other ("Squat — Back Squat", "Press — Overhead Press") only the longer half is shown,
 * so a headline never reads "SQUAT BACK SQUAT".
 */
export function nameLines(name: string): string[] {
  const parts = name.split(" — ").map((p) => p.trim()).filter(Boolean);
  if (parts.length !== 2) return parts.length ? parts : [name];
  const [a, b] = parts;
  const words = (s: string) => s.toLowerCase().split(/\s+/);
  const within = (short: string, long: string) => {
    const s = words(short);
    const l = words(long);
    return s.every((w) => l.includes(w));
  };
  if (within(a, b)) return [b];
  if (within(b, a)) return [a];
  return parts;
}
