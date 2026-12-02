/**
 * Program templates kept for the progression tests only. "Peak" pins the deload / top-set /
 * back-off behaviour and "Dumbbell Foundations" the 14-day double-progression routine; both left
 * the public catalogue when it moved to programs modelled on what professionals run, but the
 * tests' expectations are written against these exact structures.
 */
import type { ProgramTemplate } from "../../scripts/seed-data/programs";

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

const beginnerScheme: ProgramTemplate["scheme"] = (role, w) => {
  const reps: [number, number] = role === "main" ? [8, 12] : [10, 15];
  return { sets: w <= 2 ? 2 : 3, reps, rir: w <= 2 ? 3 : 2, rest: role === "main" ? 120 : 90, warmups: role === "main" ? 1 : 0 };
};

export const QA_TEMPLATES: ProgramTemplate[] = [
  {
    slug: "strength-peak",
    name: "Peak",
    tagline: "Ten weeks of heavy singles, doubles and triples.",
    description: "A three-day block peaking the squat, bench and deadlift. Volume falls as intensity climbs, finishing with heavy singles in week 10.",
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
    slug: "dumbbell-foundations",
    name: "Dumbbell Foundations",
    tagline: "Three full-body sessions a week with dumbbells and a bench.",
    description: "A six-week introduction to structured training for home or hotel gyms. Every session covers a squat, hinge, push, pull and core movement.",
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
];
