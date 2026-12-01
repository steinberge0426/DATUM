/* Program templates. Each program is expanded week-by-week by `expandProgram`. */
import type { Equipment, Experience, Goal, GroupType, SetType, Technique, TechniqueConfig } from "../../src/server/db/schema";

export type Role = "main" | "secondary" | "accessory" | "core" | "conditioning";

export type ItemTemplate = {
  slug: string;
  role: Role;
  group?: string; // superset key
  groupType?: GroupType;
  technique?: Technique;
  techniqueConfig?: TechniqueConfig;
  tempo?: string;
  notes?: string;
  /** Override: fixed prescription instead of the role's phase scheme */
  fixed?: { sets: number; reps: [number, number]; rir?: number; rest?: number; durationSec?: number; setType?: SetType };
  /** Override: explicit per-set prescription for a week (percentage waves, AMRAP finishers). */
  custom?: (week: number) => { rest: number; warmups?: number; sets: { type: SetType; reps: [number, number]; rir?: number; pct?: number }[] };
};

export type DayTemplate = { name: string; focus: string; notes?: string; items: ItemTemplate[] };

export type Phase = { name: string; weeks: number[]; deload?: boolean };

export type ProgramTemplate = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  goal: Goal;
  difficulty: Experience;
  durationWeeks: number;
  defaultWeekdays: number[];
  equipment: Equipment[];
  location: "commercial_gym" | "home_gym" | "minimal";
  accent: string;
  status: "published" | "draft";
  /** Day templates in week order; length = days per week. */
  days: DayTemplate[];
  /** Optional per-week rotation (e.g. A/B/A then B/A/B). Must return days.length days. */
  daysForWeek?: (week: number) => DayTemplate[];
  scheme: (role: Role, week: number) => { sets: number; reps: [number, number]; rir: number; rest: number; warmups?: number; top?: boolean };
  weekName: (week: number) => { name: string; notes?: string; deload?: boolean };
};

/* ---------- Schemes ---------- */

const foundationScheme: ProgramTemplate["scheme"] = (role, w) => {
  const deload = w === 4 || w === 8;
  const block = w <= 4 ? 1 : w <= 8 ? 2 : 3;
  if (role === "main") {
    if (deload) return { sets: 2, reps: [6, 6], rir: 4, rest: 150, warmups: 1 };
    if (w === 12) return { sets: 1, reps: [3, 3], rir: 1, rest: 240, warmups: 3, top: true };
    if (block === 1) return { sets: 3, reps: [8, 8], rir: w === 1 ? 3 : 2, rest: 150, warmups: 2 };
    if (block === 2) return { sets: 4, reps: [6, 8], rir: w === 5 ? 2 : 1, rest: 180, warmups: 2 };
    return { sets: 4, reps: [4, 6], rir: w === 9 ? 2 : 1, rest: 210, warmups: 3, top: true };
  }
  if (role === "secondary") {
    if (deload || w === 12) return { sets: 2, reps: [8, 10], rir: 4, rest: 120 };
    return { sets: 3, reps: block === 3 ? [6, 8] : [8, 10], rir: w % 4 === 1 ? 3 : 2, rest: 120 };
  }
  if (role === "core") return { sets: deload ? 2 : 3, reps: [10, 15], rir: 2, rest: 60 };
  if (role === "conditioning") return { sets: 1, reps: [1, 1], rir: 2, rest: 60 };
  if (deload || w === 12) return { sets: 2, reps: [10, 12], rir: 4, rest: 90 };
  return { sets: 3, reps: [10, 15], rir: w % 4 === 1 ? 2 : 1, rest: 90 };
};

const hypertrophyScheme: ProgramTemplate["scheme"] = (role, w) => {
  const deload = w === 8;
  if (deload) return { sets: 2, reps: role === "main" ? [6, 8] : [10, 12], rir: 4, rest: 90 };
  const ramp = w <= 2 ? 0 : w <= 5 ? 1 : 2;
  if (role === "main") return { sets: 3 + (ramp > 0 ? 1 : 0), reps: [6, 10], rir: 3 - ramp, rest: 150, warmups: 2 };
  if (role === "secondary") return { sets: 3, reps: [8, 12], rir: 3 - ramp, rest: 120 };
  if (role === "core") return { sets: 3, reps: [10, 15], rir: 2, rest: 60 };
  return { sets: 3 + (ramp === 2 ? 1 : 0), reps: [12, 15], rir: Math.max(0, 2 - ramp), rest: 90 };
};

const beginnerScheme: ProgramTemplate["scheme"] = (role, w) => {
  const reps: [number, number] = role === "main" ? [8, 12] : [10, 15];
  return { sets: w <= 2 ? 2 : 3, reps, rir: w <= 2 ? 3 : 2, rest: role === "main" ? 120 : 90, warmups: role === "main" ? 1 : 0 };
};

const peakScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "main") {
    if (w === 5) return { sets: 2, reps: [5, 5], rir: 4, rest: 180, warmups: 2 };
    if (w === 10) return { sets: 1, reps: [1, 2], rir: 1, rest: 300, warmups: 4, top: true };
    const r: [number, number] = w <= 4 ? [5, 5] : w <= 7 ? [3, 3] : [2, 2];
    return { sets: w <= 4 ? 5 : 4, reps: r, rir: w % 5 === 1 || w === 6 ? 2 : 1, rest: 240, warmups: 3, top: w > 4 };
  }
  if (role === "secondary") return { sets: 3, reps: [6, 8], rir: 2, rest: 150 };
  return { sets: 2, reps: [10, 12], rir: 2, rest: 90 };
};

const leanScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "main") return { sets: 3, reps: [6, 10], rir: 2, rest: 120, warmups: 1 };
  if (role === "conditioning") return { sets: w <= 4 ? 4 : 6, reps: [1, 1], rir: 2, rest: 60 };
  return { sets: 3, reps: [10, 15], rir: w >= 5 ? 1 : 2, rest: 45 };
};

const athleticScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "main") return { sets: 4, reps: w <= 4 ? [5, 6] : [3, 5], rir: 2, rest: 180, warmups: 2 };
  if (role === "secondary") return { sets: 3, reps: [6, 8], rir: 2, rest: 120 };
  if (role === "conditioning") return { sets: 5, reps: [1, 1], rir: 2, rest: 60 };
  return { sets: 3, reps: [8, 12], rir: 2, rest: 90 };
};

/* ---------- Programs ---------- */

export const PROGRAMS: ProgramTemplate[] = [
  {
    slug: "foundation-strength",
    name: "Foundation Strength",
    tagline: "Twelve weeks to a stronger squat, bench and deadlift.",
    description:
      "An upper/lower split that builds base strength in three blocks. Weeks 1–3 accumulate volume at moderate loads, weeks 5–7 add sets and intensity, and weeks 9–11 move to heavier top sets with back-off work. Weeks 4 and 8 are deloads, and week 12 lets you express the strength you built. Every session tells you exactly what to lift, based on what you did last time.",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#E8C547",
    status: "published",
    scheme: foundationScheme,
    weekName: (w) =>
      w === 4 || w === 8
        ? { name: "Deload", notes: "Lighter week. Move well, recover, and keep the habit.", deload: true }
        : w === 12
          ? { name: "Express", notes: "Work up to a heavy triple on the main lifts. Leave one rep in the tank." }
          : w <= 3
            ? { name: "Build", notes: "Moderate loads, crisp reps. Get the patterns right." }
            : w <= 7
              ? { name: "Load", notes: "More sets, heavier weights. Effort climbs each week." }
              : { name: "Intensify", notes: "Heavier top sets with back-off volume." },
    days: [
      {
        name: "Upper A — Bench",
        focus: "Horizontal press and row",
        items: [
          { slug: "barbell-bench-press", role: "main", notes: "Pause the first rep of each set on the chest." },
          { slug: "barbell-row", role: "secondary" },
          { slug: "incline-dumbbell-press", role: "accessory", group: "A", groupType: "superset" },
          { slug: "cable-fly", role: "accessory", group: "A", groupType: "superset" },
          { slug: "lateral-raise", role: "accessory", technique: "drop_set", techniqueConfig: { drops: 2, dropPercent: 25 }, notes: "Last set: two drops of about 25%." },
          { slug: "triceps-pushdown", role: "accessory", group: "B", groupType: "superset" },
          { slug: "hammer-curl", role: "accessory", group: "B", groupType: "superset" },
        ],
      },
      {
        name: "Lower A — Squat",
        focus: "Squat and hinge",
        items: [
          { slug: "back-squat", role: "main" },
          { slug: "romanian-deadlift", role: "secondary", tempo: "3-0-1-0" },
          { slug: "leg-press", role: "accessory" },
          { slug: "leg-curl", role: "accessory" },
          { slug: "standing-calf-raise", role: "accessory", tempo: "2-2-1-0" },
          { slug: "plank", role: "core", fixed: { sets: 3, reps: [1, 1], rir: 2, rest: 60, durationSec: 45 }, technique: "isometric", techniqueConfig: { holdSec: 45 } },
        ],
      },
      {
        name: "Upper B — Press",
        focus: "Vertical press and pull",
        items: [
          { slug: "overhead-press", role: "main" },
          { slug: "pull-up", role: "secondary", notes: "Add load once you clear the top of the range." },
          { slug: "incline-barbell-bench-press", role: "secondary" },
          { slug: "seated-cable-row", role: "accessory" },
          { slug: "face-pull", role: "accessory", group: "A", groupType: "superset" },
          { slug: "incline-dumbbell-curl", role: "accessory", group: "A", groupType: "superset" },
        ],
      },
      {
        name: "Lower B — Deadlift",
        focus: "Hinge and single-leg",
        items: [
          { slug: "deadlift", role: "main" },
          { slug: "bulgarian-split-squat", role: "secondary" },
          { slug: "hip-thrust", role: "accessory" },
          { slug: "leg-extension", role: "accessory", technique: "myo_reps", techniqueConfig: { miniSets: 3, miniReps: 4, intraRestSec: 15 }, notes: "Final set: myo-reps. Activation set, then 3 × 4 with 15 s rest." },
          { slug: "hanging-leg-raise", role: "core" },
        ],
      },
    ],
  },
  {
    slug: "hypertrophy-split",
    name: "Volume Split",
    tagline: "Five days of high-quality volume for muscle growth.",
    description:
      "Push, pull, legs, then an upper and lower day. Volume ramps over seven weeks with effort climbing toward failure on isolation work, followed by a deload. Built for lifters who have a year or more of consistent training.",
    goal: "build_muscle",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 3, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#7FA7D9",
    status: "published",
    scheme: hypertrophyScheme,
    weekName: (w) => (w === 8 ? { name: "Deload", deload: true } : { name: w <= 2 ? "Introduction" : w <= 5 ? "Accumulation" : "Overreach" }),
    days: [
      { name: "Push", focus: "Chest, shoulders, triceps", items: [
        { slug: "incline-barbell-bench-press", role: "main" }, { slug: "machine-chest-press", role: "secondary" },
        { slug: "seated-dumbbell-press", role: "secondary" }, { slug: "cable-lateral-raise", role: "accessory", technique: "myo_reps", techniqueConfig: { miniSets: 3, miniReps: 5, intraRestSec: 10 } },
        { slug: "overhead-triceps-extension", role: "accessory", group: "A", groupType: "superset" }, { slug: "triceps-pushdown", role: "accessory", group: "A", groupType: "superset" },
      ] },
      { name: "Pull", focus: "Back, rear delts, biceps", items: [
        { slug: "lat-pulldown", role: "main" }, { slug: "chest-supported-row", role: "secondary" }, { slug: "dumbbell-row", role: "secondary" },
        { slug: "reverse-pec-deck", role: "accessory" }, { slug: "incline-dumbbell-curl", role: "accessory", group: "A", groupType: "superset" }, { slug: "hammer-curl", role: "accessory", group: "A", groupType: "superset" },
      ] },
      { name: "Legs", focus: "Quads, hamstrings, calves", items: [
        { slug: "hack-squat", role: "main" }, { slug: "romanian-deadlift", role: "secondary" }, { slug: "leg-extension", role: "accessory", technique: "drop_set", techniqueConfig: { drops: 1, dropPercent: 30 } },
        { slug: "lying-leg-curl", role: "accessory" }, { slug: "seated-calf-raise", role: "accessory" }, { slug: "cable-crunch", role: "core" },
      ] },
      { name: "Upper", focus: "Strength-biased upper", items: [
        { slug: "barbell-bench-press", role: "main" }, { slug: "pull-up", role: "secondary" }, { slug: "incline-dumbbell-press", role: "accessory", group: "A", groupType: "superset" },
        { slug: "seated-cable-row", role: "accessory", group: "A", groupType: "superset" }, { slug: "lateral-raise", role: "accessory" }, { slug: "barbell-curl", role: "accessory" },
      ] },
      { name: "Lower", focus: "Strength-biased lower", items: [
        { slug: "back-squat", role: "main" }, { slug: "hip-thrust", role: "secondary" }, { slug: "bulgarian-split-squat", role: "accessory" },
        { slug: "leg-curl", role: "accessory" }, { slug: "standing-calf-raise", role: "accessory" }, { slug: "hanging-leg-raise", role: "core" },
      ] },
    ],
  },
  {
    slug: "dumbbell-foundations",
    name: "Dumbbell Foundations",
    tagline: "Three full-body sessions a week with dumbbells and a bench.",
    description:
      "A six-week introduction to structured training for home or hotel gyms. Every session covers a squat, hinge, push, pull and core movement. Reps stay moderate so you can learn the movements and build the habit.",
    goal: "general_fitness",
    difficulty: "beginner",
    durationWeeks: 6,
    defaultWeekdays: [1, 3, 5],
    equipment: ["dumbbell", "bench", "bodyweight"],
    location: "home_gym",
    accent: "#9BC5A5",
    status: "published",
    scheme: beginnerScheme,
    weekName: (w) => ({ name: w <= 2 ? "Learn" : "Build" }),
    days: [
      { name: "Full Body A", focus: "Squat and press", items: [
        { slug: "goblet-squat", role: "main" }, { slug: "dumbbell-bench-press", role: "main" }, { slug: "dumbbell-row", role: "secondary" },
        { slug: "dumbbell-romanian-deadlift", role: "accessory" }, { slug: "plank", role: "core", fixed: { sets: 2, reps: [1, 1], rest: 45, durationSec: 30 } },
      ] },
      { name: "Full Body B", focus: "Hinge and pull", items: [
        { slug: "dumbbell-romanian-deadlift", role: "main" }, { slug: "seated-dumbbell-press", role: "main" }, { slug: "dumbbell-row", role: "secondary" },
        { slug: "walking-lunge", role: "accessory" }, { slug: "push-up", role: "core" },
      ] },
      { name: "Full Body C", focus: "Single-leg and arms", items: [
        { slug: "bulgarian-split-squat", role: "main" }, { slug: "dumbbell-floor-press", role: "main" }, { slug: "dumbbell-row", role: "secondary" },
        { slug: "hammer-curl", role: "accessory", group: "A", groupType: "superset" }, { slug: "lateral-raise", role: "accessory", group: "A", groupType: "superset" },
        { slug: "farmers-carry", role: "core", fixed: { sets: 3, reps: [1, 1], rest: 60 } },
      ] },
    ],
  },
  {
    slug: "strength-peak",
    name: "Peak",
    tagline: "Ten weeks of heavy singles, doubles and triples.",
    description:
      "A three-day block for experienced lifters peaking the squat, bench and deadlift. Volume falls as intensity climbs, finishing with heavy singles in week 10. Expect long rests and short sessions.",
    goal: "get_stronger",
    difficulty: "advanced",
    durationWeeks: 10,
    defaultWeekdays: [1, 3, 5],
    equipment: ["barbell", "bench", "machine", "cable"],
    location: "commercial_gym",
    accent: "#D98F6C",
    status: "published",
    scheme: peakScheme,
    weekName: (w) => (w === 5 ? { name: "Deload", deload: true } : w === 10 ? { name: "Test" } : { name: w <= 4 ? "Volume" : "Intensity" }),
    days: [
      { name: "Squat", focus: "Competition squat", items: [{ slug: "back-squat", role: "main" }, { slug: "front-squat", role: "secondary" }, { slug: "leg-curl", role: "accessory" }, { slug: "cable-crunch", role: "core" }] },
      { name: "Bench", focus: "Competition bench", items: [{ slug: "barbell-bench-press", role: "main" }, { slug: "incline-barbell-bench-press", role: "secondary" }, { slug: "chest-supported-row", role: "accessory" }, { slug: "triceps-pushdown", role: "accessory" }] },
      { name: "Deadlift", focus: "Competition deadlift", items: [{ slug: "deadlift", role: "main" }, { slug: "romanian-deadlift", role: "secondary" }, { slug: "lat-pulldown", role: "accessory" }, { slug: "hanging-leg-raise", role: "core" }] },
    ],
  },
  {
    slug: "lean-engine",
    name: "Lean Engine",
    tagline: "Keep your strength while you lose fat.",
    description:
      "Four sessions a week that pair compound lifts with short conditioning finishers. Rest is kept tight on accessory work so sessions fit into 45 minutes; that trades a little muscle-building stimulus for time, while the main lifts keep full rests to protect strength. Pair it with a modest calorie deficit and about 2 g of protein per kg of bodyweight.",
    goal: "lose_fat",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "kettlebell"],
    location: "commercial_gym",
    accent: "#C9A0DC",
    status: "published",
    scheme: leanScheme,
    weekName: (w) => ({ name: w <= 4 ? "Phase 1" : "Phase 2" }),
    days: [
      { name: "Upper Strength", focus: "Press and pull", items: [
        { slug: "barbell-bench-press", role: "main" }, { slug: "barbell-row", role: "main" },
        { slug: "seated-dumbbell-press", role: "accessory", group: "A", groupType: "giant_set" }, { slug: "lat-pulldown", role: "accessory", group: "A", groupType: "giant_set" }, { slug: "triceps-pushdown", role: "accessory", group: "A", groupType: "giant_set" },
        { slug: "rowing-machine", role: "conditioning", notes: "Intervals: 30 s hard, 60 s easy." },
      ] },
      { name: "Lower Strength", focus: "Squat and hinge", items: [
        { slug: "back-squat", role: "main" }, { slug: "romanian-deadlift", role: "main" }, { slug: "walking-lunge", role: "accessory" }, { slug: "leg-curl", role: "accessory" }, { slug: "assault-bike", role: "conditioning" },
      ] },
      { name: "Full Body Circuit", focus: "Density", items: [
        { slug: "goblet-squat", role: "accessory", group: "A", groupType: "circuit" }, { slug: "push-up", role: "accessory", group: "A", groupType: "circuit" },
        { slug: "dumbbell-row", role: "accessory", group: "A", groupType: "circuit" }, { slug: "kettlebell-swing", role: "accessory", group: "A", groupType: "circuit" }, { slug: "plank", role: "core", fixed: { sets: 3, reps: [1, 1], rest: 45, durationSec: 40 } },
      ] },
      { name: "Upper Pump", focus: "Hypertrophy", items: [
        { slug: "incline-dumbbell-press", role: "main" }, { slug: "chest-supported-row", role: "main" }, { slug: "lateral-raise", role: "accessory" }, { slug: "face-pull", role: "accessory" },
        { slug: "barbell-curl", role: "accessory", group: "A", groupType: "superset" }, { slug: "skull-crusher", role: "accessory", group: "A", groupType: "superset" },
      ] },
    ],
  },
  {
    slug: "athletic-base",
    name: "Athletic Base",
    tagline: "Power, strength and conditioning for sport.",
    description:
      "Jumps and explosive hinges first, then heavy compound lifts, finished with conditioning intervals. Designed as an off-season base for field and court athletes.",
    goal: "athletic",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "kettlebell", "machine", "pullup_bar"],
    location: "commercial_gym",
    accent: "#8FD3C8",
    status: "published",
    scheme: athleticScheme,
    weekName: (w) => ({ name: w <= 4 ? "Base" : "Power" }),
    days: [
      { name: "Lower Power", focus: "Jump and squat", items: [{ slug: "box-jump", role: "accessory", fixed: { sets: 4, reps: [3, 3], rest: 90 } }, { slug: "front-squat", role: "main" }, { slug: "bulgarian-split-squat", role: "secondary" }, { slug: "pallof-press", role: "core" }] },
      { name: "Upper Power", focus: "Press and pull", items: [{ slug: "barbell-bench-press", role: "main" }, { slug: "pull-up", role: "secondary" }, { slug: "dumbbell-row", role: "accessory" }, { slug: "farmers-carry", role: "core", fixed: { sets: 3, reps: [1, 1], rest: 60 } }] },
      { name: "Hinge & Conditioning", focus: "Posterior chain", items: [{ slug: "kettlebell-swing", role: "accessory" }, { slug: "trap-bar-deadlift", role: "main" }, { slug: "hip-thrust", role: "secondary" }, { slug: "assault-bike", role: "conditioning" }] },
      { name: "Upper Volume", focus: "Shoulders and back", items: [{ slug: "overhead-press", role: "main" }, { slug: "seated-cable-row", role: "secondary" }, { slug: "face-pull", role: "accessory" }, { slug: "hanging-leg-raise", role: "core" }] },
    ],
  },
  {
    slug: "summer-block-draft",
    name: "Summer Block",
    tagline: "Draft program — visible only in the admin area.",
    description: "Work in progress. Use the program builder to finish and publish it.",
    goal: "build_muscle",
    difficulty: "beginner",
    durationWeeks: 4,
    defaultWeekdays: [1, 3, 5],
    equipment: ["dumbbell", "machine", "cable"],
    location: "commercial_gym",
    accent: "#B8B8B8",
    status: "draft",
    scheme: beginnerScheme,
    weekName: () => ({ name: "Week" }),
    days: [
      { name: "Upper", focus: "Upper body", items: [{ slug: "machine-chest-press", role: "main" }, { slug: "lat-pulldown", role: "main" }] },
      { name: "Lower", focus: "Lower body", items: [{ slug: "leg-press", role: "main" }, { slug: "leg-curl", role: "accessory" }] },
      { name: "Full", focus: "Full body", items: [{ slug: "goblet-squat", role: "main" }, { slug: "dumbbell-row", role: "main" }] },
    ],
  },
];

/* ---------- Programs added from the split/frequency research (docs/EVIDENCE.md) ---------- */

const noviceScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "main") return { sets: 3, reps: [5, 5], rir: w <= 8 ? 2 : 1, rest: 180, warmups: 2 };
  if (role === "secondary") return { sets: 2, reps: [8, 10], rir: 2, rest: 120 };
  if (role === "core") return { sets: 2, reps: [10, 15], rir: 2, rest: 60 };
  return { sets: 2, reps: [10, 12], rir: 2, rest: 90 };
};

const NOVICE_A: DayTemplate = {
  name: "Day A — Squat & Bench",
  focus: "Squat, horizontal press and pull",
  items: [
    { slug: "back-squat", role: "main", notes: "Add weight every session while every rep stays clean." },
    { slug: "barbell-bench-press", role: "main" },
    { slug: "barbell-row", role: "main" },
    { slug: "plank", role: "core", fixed: { sets: 2, reps: [1, 1], rest: 60, durationSec: 40 }, technique: "isometric", techniqueConfig: { holdSec: 40 } },
  ],
};
const NOVICE_B: DayTemplate = {
  name: "Day B — Squat & Press",
  focus: "Squat, overhead press and hinge",
  items: [
    { slug: "back-squat", role: "main" },
    { slug: "overhead-press", role: "main" },
    { slug: "deadlift", role: "main", custom: (w) => ({ rest: 180, warmups: 3, sets: [{ type: "working", reps: [5, 5], rir: w <= 8 ? 2 : 1 }] }), notes: "One hard set of five after warm-ups." },
    { slug: "lat-pulldown", role: "secondary" },
  ],
};

/** Effective % of estimated 1RM: wave percentages applied to a 90% training max. */
const wave = (pcts: number[]) => pcts.map((p) => Math.round(p * 0.9 * 10) / 10);
const waveSets = (w: number) => {
  const c = ((w - 1) % 4) + 1;
  const amrapOrWorking = (i: number): SetType => (i === 2 ? "amrap" : "working");
  if (c === 1) return { rest: 180, warmups: 2, sets: wave([65, 75, 85]).map((pct, i) => ({ type: amrapOrWorking(i), reps: [5, 5] as [number, number], rir: i === 2 ? 1 : 3, pct })) };
  if (c === 2) return { rest: 180, warmups: 2, sets: wave([70, 80, 90]).map((pct, i) => ({ type: amrapOrWorking(i), reps: [3, 3] as [number, number], rir: i === 2 ? 1 : 3, pct })) };
  if (c === 3) {
    const reps: [number, number][] = [[5, 5], [3, 3], [1, 1]];
    return { rest: 210, warmups: 3, sets: wave([75, 85, 95]).map((pct, i) => ({ type: amrapOrWorking(i), reps: reps[i], rir: i === 2 ? 1 : 2, pct })) };
  }
  return { rest: 120, warmups: 1, sets: wave([40, 50, 60]).map((pct) => ({ type: "working" as SetType, reps: [5, 5] as [number, number], rir: 5, pct })) };
};
const waveScheme: ProgramTemplate["scheme"] = (role, w) => {
  const deload = w % 4 === 0;
  if (role === "secondary") return { sets: deload ? 2 : 4, reps: [8, 10], rir: deload ? 4 : 2, rest: 120 };
  if (role === "core") return { sets: 3, reps: [10, 15], rir: 2, rest: 60 };
  return { sets: deload ? 2 : 3, reps: [10, 15], rir: deload ? 4 : 1, rest: 90 };
};

const AMRAP_NOTE = "Last set: as many clean reps as possible, stopping one short of failure.";

export const RESEARCH_PROGRAMS: ProgramTemplate[] = [
  {
    slug: "first-barbell",
    name: "First Barbell",
    tagline: "Three full-body sessions a week. Add weight every time you earn it.",
    description:
      "A linear-progression program for your first months under the bar. Two alternating sessions, A and B, built on the squat, bench press, overhead press, deadlift and row, mostly three sets of five. When every rep of every set is clean, the next session adds weight automatically. When it stops going up, DATUM holds the load or backs off for you. Full-body training three times a week gives each lift plenty of practice, and research shows split choice matters little once weekly volume is matched, so this format is chosen for skill practice and simplicity.",
    goal: "get_stronger",
    difficulty: "beginner",
    durationWeeks: 12,
    defaultWeekdays: [1, 3, 5],
    equipment: ["barbell", "bench", "cable"],
    location: "commercial_gym",
    accent: "#E3A25B",
    status: "published",
    scheme: noviceScheme,
    weekName: (w) => ({ name: w <= 4 ? "Learn the lifts" : w <= 8 ? "Build" : "Grind", notes: w === 1 ? "Start lighter than you think. The first weeks are for groove, not grit." : undefined }),
    days: [NOVICE_A, NOVICE_B, NOVICE_A],
    daysForWeek: (w) => (w % 2 === 1 ? [NOVICE_A, NOVICE_B, NOVICE_A] : [NOVICE_B, NOVICE_A, NOVICE_B]),
  },
  {
    slug: "wave-strength",
    name: "Wave Strength",
    tagline: "Four-week waves of heavy fives, threes and singles.",
    description:
      "Twelve weeks in three waves. Each wave climbs from sets of five to threes, then to a heavy single, followed by a deload week. Loads are percentages of your estimated max, and the last set of each main lift is an AMRAP: as many good reps as you can, stopping a rep short of failure. A strong AMRAP raises your estimated max, so the next wave starts heavier. One main lift per day, then assistance work. Suits intermediate lifters who have outgrown adding weight every session.",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#8DB3E2",
    status: "published",
    scheme: waveScheme,
    weekName: (w) => {
      const c = ((w - 1) % 4) + 1;
      const n = Math.ceil(w / 4);
      return c === 4
        ? { name: `Wave ${n} deload`, notes: "Light week. Leave the gym feeling better than you arrived.", deload: true }
        : { name: `Wave ${n}: ${["fives", "threes", "five-three-one"][c - 1]}` };
    },
    days: [
      {
        name: "Squat",
        focus: "Squat wave",
        items: [
          { slug: "back-squat", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "romanian-deadlift", role: "secondary" },
          { slug: "leg-curl", role: "accessory" },
          { slug: "hanging-leg-raise", role: "core" },
        ],
      },
      {
        name: "Bench",
        focus: "Bench wave",
        items: [
          { slug: "barbell-bench-press", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "dumbbell-row", role: "secondary" },
          { slug: "dip", role: "accessory" },
          { slug: "face-pull", role: "accessory" },
        ],
      },
      {
        name: "Deadlift",
        focus: "Deadlift wave",
        items: [
          { slug: "deadlift", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "bulgarian-split-squat", role: "secondary" },
          { slug: "hip-thrust", role: "accessory" },
          { slug: "cable-crunch", role: "core" },
        ],
      },
      {
        name: "Press",
        focus: "Overhead press wave",
        items: [
          { slug: "overhead-press", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "pull-up", role: "secondary" },
          { slug: "incline-dumbbell-press", role: "accessory" },
          { slug: "hammer-curl", role: "accessory" },
        ],
      },
    ],
  },
  {
    slug: "classic-split",
    name: "Classic Split",
    tagline: "One focus per day, five days a week.",
    description:
      "A body-part split: chest, back, legs, shoulders and arms each get their own day. Each muscle is trained once a week with 12–16 hard sets, in line with the volume research. With weekly sets matched, once-a-week splits build muscle about as well as higher-frequency plans, so pick this one if you like long, focused sessions. Rest is 90 seconds or more between sets, which better preserves the volume that drives growth.",
    goal: "build_muscle",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 3, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#D55181",
    status: "published",
    scheme: hypertrophyScheme,
    weekName: (w) => (w === 8 ? { name: "Deload", deload: true } : { name: w <= 2 ? "Introduction" : w <= 5 ? "Accumulation" : "Overreach" }),
    days: [
      {
        name: "Chest",
        focus: "Chest and front delts",
        items: [
          { slug: "barbell-bench-press", role: "main" },
          { slug: "incline-dumbbell-press", role: "secondary" },
          { slug: "machine-chest-press", role: "secondary" },
          { slug: "cable-fly", role: "accessory", technique: "myo_reps", techniqueConfig: { miniSets: 3, miniReps: 4, intraRestSec: 15 } },
        ],
      },
      {
        name: "Back",
        focus: "Lats and upper back",
        items: [
          { slug: "barbell-row", role: "main" },
          { slug: "lat-pulldown", role: "secondary" },
          { slug: "chest-supported-row", role: "secondary" },
          { slug: "dumbbell-row", role: "accessory" },
          { slug: "face-pull", role: "accessory" },
        ],
      },
      {
        name: "Legs",
        focus: "Quads, hamstrings and calves",
        items: [
          { slug: "back-squat", role: "main" },
          { slug: "romanian-deadlift", role: "secondary" },
          { slug: "leg-press", role: "accessory" },
          { slug: "leg-curl", role: "accessory" },
          { slug: "leg-extension", role: "accessory" },
          { slug: "standing-calf-raise", role: "accessory" },
        ],
      },
      {
        name: "Shoulders",
        focus: "Delts",
        items: [
          { slug: "overhead-press", role: "main" },
          { slug: "seated-dumbbell-press", role: "secondary" },
          { slug: "lateral-raise", role: "accessory", technique: "drop_set", techniqueConfig: { drops: 2, dropPercent: 25 } },
          { slug: "cable-lateral-raise", role: "accessory" },
          { slug: "reverse-pec-deck", role: "accessory" },
        ],
      },
      {
        name: "Arms",
        focus: "Biceps and triceps",
        items: [
          { slug: "barbell-curl", role: "accessory", group: "A", groupType: "superset" },
          { slug: "skull-crusher", role: "accessory", group: "A", groupType: "superset" },
          { slug: "incline-dumbbell-curl", role: "accessory", group: "B", groupType: "superset" },
          { slug: "overhead-triceps-extension", role: "accessory", group: "B", groupType: "superset" },
          { slug: "hammer-curl", role: "accessory", group: "C", groupType: "superset" },
          { slug: "triceps-pushdown", role: "accessory", group: "C", groupType: "superset" },
        ],
      },
    ],
  },
];

/** Starting loads (kg, for the demo user's first exposure). */
export const DEMO_START_KG: Record<string, number> = {
  "barbell-bench-press": 92.5,
  "barbell-row": 80,
  "incline-dumbbell-press": 30,
  "cable-fly": 15,
  "lateral-raise": 10,
  "triceps-pushdown": 27.5,
  "hammer-curl": 16,
  "back-squat": 120,
  "romanian-deadlift": 100,
  "leg-press": 200,
  "leg-curl": 50,
  "standing-calf-raise": 80,
  "overhead-press": 55,
  "pull-up": 0,
  "incline-barbell-bench-press": 75,
  "seated-cable-row": 70,
  "face-pull": 22.5,
  "incline-dumbbell-curl": 12,
  deadlift: 150,
  "bulgarian-split-squat": 24,
  "hip-thrust": 120,
  "leg-extension": 60,
};
