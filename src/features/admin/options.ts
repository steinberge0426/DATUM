/**
 * Runtime option lists for the admin area. The schema only exports these as types, so
 * client components and zod schemas share these arrays. Keep this file free of server imports.
 */
import type { Equipment, Experience, Goal, GroupType, MuscleGroup, SetType, Technique, TrackingType } from "@/server/db/schema";

export const GOALS = ["build_muscle", "get_stronger", "lose_fat", "general_fitness", "athletic"] as const satisfies readonly Goal[];
export const LEVELS = ["beginner", "intermediate", "advanced"] as const satisfies readonly Experience[];
export const LOCATIONS = ["commercial_gym", "home_gym", "minimal"] as const;
export const PROGRAM_STATUSES = ["draft", "published", "archived"] as const;

export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "cable",
  "machine",
  "smith_machine",
  "kettlebell",
  "bands",
  "pullup_bar",
  "bench",
  "bodyweight",
  "strongman",
] as const satisfies readonly Equipment[];

export const MUSCLES = [
  "chest",
  "back",
  "lats",
  "traps",
  "shoulders",
  "front_delts",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "lower_back",
  "glutes",
  "quads",
  "hamstrings",
  "adductors",
  "calves",
  "full_body",
  "cardio",
] as const satisfies readonly MuscleGroup[];

export const PATTERNS = [
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "squat",
  "hinge",
  "lunge",
  "isolation_upper",
  "isolation_lower",
  "core",
  "carry",
  "conditioning",
] as const;

export const BODY_REGIONS = ["upper", "lower", "core", "full"] as const;

export const TRACKING_TYPES = ["weight_reps", "bodyweight_reps", "reps", "duration", "distance", "calories"] as const satisfies readonly TrackingType[];

export const TECHNIQUES = [
  "none",
  "drop_set",
  "rest_pause",
  "myo_reps",
  "amrap",
  "failure",
  "tempo",
  "isometric",
  "cluster",
  "partials",
] as const satisfies readonly Technique[];

export const SET_TYPES = ["warmup", "working", "top", "backoff", "drop", "amrap", "failure", "myo", "rest_pause"] as const satisfies readonly SetType[];

export const GROUP_TYPES = ["straight", "superset", "giant_set", "circuit"] as const satisfies readonly GroupType[];

export const LOCATION_LABEL: Record<(typeof LOCATIONS)[number], string> = {
  commercial_gym: "Commercial gym",
  home_gym: "Home gym",
  minimal: "Minimal equipment",
};

export const STATUS_LABEL: Record<(typeof PROGRAM_STATUSES)[number], string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export const STATUS_TONE = { draft: "warn", published: "ok", archived: "neutral" } as const;

export const PATTERN_LABEL: Record<(typeof PATTERNS)[number], string> = {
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

export const REGION_LABEL: Record<(typeof BODY_REGIONS)[number], string> = {
  upper: "Upper body",
  lower: "Lower body",
  core: "Core",
  full: "Full body",
};

export const TRACKING_LABEL: Record<TrackingType, string> = {
  weight_reps: "Weight and reps",
  bodyweight_reps: "Bodyweight reps (optional load)",
  reps: "Reps only",
  duration: "Time",
  distance: "Distance",
  calories: "Calories",
};

export const GROUP_LABEL: Record<GroupType, string> = {
  straight: "Straight sets",
  superset: "Superset",
  giant_set: "Giant set",
  circuit: "Circuit",
};

export const WEEKDAYS = [
  { iso: 1, short: "Mon", long: "Monday" },
  { iso: 2, short: "Tue", long: "Tuesday" },
  { iso: 3, short: "Wed", long: "Wednesday" },
  { iso: 4, short: "Thu", long: "Thursday" },
  { iso: 5, short: "Fri", long: "Friday" },
  { iso: 6, short: "Sat", long: "Saturday" },
  { iso: 7, short: "Sun", long: "Sunday" },
] as const;

/** Technique config fields that matter for each technique. */
export const TECHNIQUE_FIELDS: Record<Technique, ("drops" | "dropPercent" | "miniSets" | "miniReps" | "intraRestSec" | "holdSec")[]> = {
  none: [],
  drop_set: ["drops", "dropPercent"],
  rest_pause: ["miniSets", "miniReps", "intraRestSec"],
  myo_reps: ["miniSets", "miniReps", "intraRestSec"],
  amrap: [],
  failure: [],
  tempo: [],
  isometric: ["holdSec"],
  cluster: ["miniSets", "miniReps", "intraRestSec"],
  partials: ["miniReps"],
};

export const TECHNIQUE_FIELD_LABEL: Record<(typeof TECHNIQUE_FIELDS)[Technique][number], { label: string; unit?: string; max: number }> = {
  drops: { label: "Drops", max: 6 },
  dropPercent: { label: "Load drop", unit: "%", max: 60 },
  miniSets: { label: "Mini-sets", max: 10 },
  miniReps: { label: "Mini-set reps", max: 30 },
  intraRestSec: { label: "Rest between", unit: "s", max: 120 },
  holdSec: { label: "Hold", unit: "s", max: 300 },
};

/** Which target columns a set row shows, by tracking type. */
export function setColumns(tracking: TrackingType) {
  const reps = tracking === "weight_reps" || tracking === "bodyweight_reps" || tracking === "reps";
  return {
    reps,
    effort: reps,
    percent: tracking === "weight_reps",
    duration: tracking === "duration" || tracking === "distance" || tracking === "calories",
    distance: tracking === "distance",
  };
}
