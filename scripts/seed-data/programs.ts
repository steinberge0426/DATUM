/*
 * Program templates. Each program is expanded week-by-week by the seed (scripts/seed.ts) and by the
 * integration tests (tests/integration/qa-seed.ts).
 *
 * The catalogue is modelled on what professional lifters and their coaches publish or are documented
 * to run: Starting Strength and the Texas Method (Rippetoe / Pendlay), Jim Wendler's 5/3/1 Boring But
 * Big, Boris Sheiko's numbered routines, the Westside Barbell conjugate template, the push/pull/legs
 * split as IFBB pros run it, the one-body-part-a-day Olympia split with Hany Rambod's FST-7 finisher,
 * Dorian Yates's Blood and Guts, and the four-day strongman week (strength days plus an events day).
 * The five- and six-day programs (11–14) follow coaches with verifiable credentials: Layne Norton's
 * PHAT, Eric Helms's Pyramid intermediate program, Mike Israetel's volume landmarks and Bret Contreras's
 * glute split, with their sets and reps as published. Two (15–16) are the programs of open-access
 * studies, used as written under their CC BY licences: Evangelista et al. 2021 and Johnsen & van den
 * Tillaar 2021. Sources are listed in docs/EVIDENCE.md under "Program catalogue".
 *
 * Copy rule (design brief): plain words on screen. Names, taglines, week notes and day names avoid
 * coach shorthand; percentages live in the set rows, where the app says "x% of your estimated max".
 */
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
  /** Override: fixed prescription instead of the role's phase scheme. `distanceM` for carries. */
  fixed?: { sets: number; reps: [number, number]; rir?: number; rest?: number; durationSec?: number; distanceM?: number; setType?: SetType };
  /** Override: explicit per-set prescription for a week (percentage ramps, top singles, one set to failure). */
  custom?: (week: number) => CustomSets;
};

export type CustomSet = { type: SetType; reps: [number, number]; rir?: number; pct?: number };
export type CustomSets = { rest: number; warmups?: number; sets: CustomSet[] };

export type DayTemplate = { name: string; focus: string; notes?: string; items: ItemTemplate[] };

export type Phase = { name: string; weeks: number[]; deload?: boolean };

export type ProgramTemplate = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  /** Shown as "Based on …" with a note that DATUM is not affiliated with the people named. */
  basedOn?: string;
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

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const R = (a: number, b = a): [number, number] => [a, b];

/** n identical sets. */
const times = (n: number, set: CustomSet): CustomSet[] => Array.from({ length: n }, () => ({ ...set }));

/** Percentage ramps: `[pct, reps, sets]` rows, the first `warm` rows as warm-ups. */
const ramp = (rows: [number, number, number][], warm = 2, rir = 2): CustomSet[] =>
  rows.flatMap(([pct, reps, sets], i) => times(sets, { type: i < warm ? "warmup" : "working", reps: R(reps), pct, rir: i < warm ? 4 : rir }));

/**
 * Jim Wendler's percentages are of a "training max": 90% of your best, raised by a small step after
 * every cycle (5 lb on the presses, 10 lb on squat and deadlift) whatever the last set did. The app's
 * percentages are of your estimated max, so the training weight is 90% in cycle 1, 92.25% in cycle 2
 * and 94.5% in cycle 3 (about 2.5% a cycle); a strong last set that raises the estimated max adds to that.
 */
const trainingMax = (w: number) => 0.9 * (1 + 0.025 * (Math.ceil(w / 4) - 1));
const tm = (pcts: number[], w: number) => pcts.map((p) => Math.round(p * trainingMax(w) * 10) / 10);

/** Easy-week names shared by the whole catalogue; the UI reads is_deload as "Easy". */
const EASY = (notes = "Lighter week. Move well, recover and keep the habit.") => ({ name: "Easy", notes, deload: true });

const SUPER = (group: string): Pick<ItemTemplate, "group" | "groupType"> => ({ group, groupType: "superset" });

/* ------------------------------------------------------------------ */
/* 1. First Barbell — novice linear progression (Starting Strength)     */
/* ------------------------------------------------------------------ */

const noviceScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "main") return { sets: 3, reps: R(5), rir: w <= 8 ? 2 : 1, rest: 180, warmups: 2 };
  if (role === "secondary") return { sets: 2, reps: R(8, 10), rir: 2, rest: 120 };
  if (role === "core") return { sets: 2, reps: R(10, 15), rir: 2, rest: 60 };
  return { sets: 2, reps: R(10, 12), rir: 2, rest: 90 };
};

const NOVICE_A: DayTemplate = {
  name: "Day A — Squat & Bench",
  focus: "Squat, horizontal press and pull",
  items: [
    { slug: "back-squat", role: "main", notes: "Add weight every workout while every rep stays clean." },
    { slug: "barbell-bench-press", role: "main" },
    { slug: "barbell-row", role: "main" },
    { slug: "plank", role: "core", fixed: { sets: 2, reps: R(1), rest: 60, durationSec: 40 }, technique: "isometric", techniqueConfig: { holdSec: 40 } },
  ],
};
const NOVICE_B: DayTemplate = {
  name: "Day B — Squat & Press",
  focus: "Squat, overhead press and hinge",
  items: [
    { slug: "back-squat", role: "main" },
    { slug: "overhead-press", role: "main" },
    { slug: "deadlift", role: "main", custom: (w) => ({ rest: 180, warmups: 3, sets: [{ type: "working", reps: R(5), rir: w <= 8 ? 2 : 1 }] }), notes: "One hard set of five after warm-ups." },
    { slug: "lat-pulldown", role: "secondary" },
  ],
};

/* ------------------------------------------------------------------ */
/* 2. Texas Method — volume Monday, light Wednesday, heavy Friday        */
/* ------------------------------------------------------------------ */

const texasScheme: ProgramTemplate["scheme"] = (role, w) => {
  const easy = w === 6;
  if (role === "secondary") return { sets: easy ? 2 : 3, reps: R(6, 10), rir: easy ? 4 : 2, rest: 120 };
  if (role === "core") return { sets: 3, reps: R(10, 15), rir: 2, rest: 60 };
  return { sets: easy ? 3 : 5, reps: R(10), rir: easy ? 4 : 2, rest: 90 };
};

/** Monday: five sets of five at about 90% of Friday's best five, which is close to 78% of your estimated max. */
const volumeSets = (w: number): CustomSets => ({ rest: 180, warmups: 3, sets: w === 6 ? times(3, { type: "working", reps: R(5), pct: 65, rir: 4 }) : times(5, { type: "working", reps: R(5), pct: 78, rir: 2 }) });
/** Wednesday: two sets of five at about 80% of Monday's weight. */
const lightSquatSets = (w: number): CustomSets => ({ rest: 150, warmups: 2, sets: times(2, { type: "working", reps: R(5), pct: w === 6 ? 55 : 62, rir: 4 }) });
const lightPressSets = (w: number): CustomSets => ({ rest: 120, warmups: 2, sets: times(3, { type: "working", reps: R(5), pct: w === 6 ? 60 : 70, rir: 3 }) });
/**
 * Friday: one set of five heavier than last Friday. The estimated max of a set of five is about 117% of
 * its load (Epley), so 88% of it is 2.7% above last Friday's five: one plate step a week in the usual
 * squat and press range, and the same weight again when Friday was missed (no new max, no new step).
 * 90% would ask for a five at a load the model says is a triple, and compound 5% a week.
 */
const heavyFive = (w: number): CustomSets => ({ rest: 300, warmups: 4, sets: [{ type: "top", reps: R(5), rir: w === 6 ? 3 : w === 12 ? 0 : 1, pct: w === 6 ? 75 : 88 }] });
const texasDeadlift = (w: number): CustomSets => ({ rest: 240, warmups: 3, sets: [{ type: "top", reps: R(5), rir: w === 6 ? 3 : 1 }] });

const texasDays = (press: "barbell-bench-press" | "overhead-press"): DayTemplate[] => {
  const other = press === "barbell-bench-press" ? "overhead-press" : "barbell-bench-press";
  const pressName = press === "barbell-bench-press" ? "Bench" : "Press";
  const otherName = press === "barbell-bench-press" ? "Press" : "Bench";
  return [
    {
      name: `Volume — Squat & ${pressName}`,
      focus: "Five sets of five, then one heavy pull",
      items: [
        { slug: "back-squat", role: "main", custom: volumeSets, notes: "Five sets of five. Save something for Friday." },
        { slug: press, role: "main", custom: volumeSets },
        { slug: "deadlift", role: "main", custom: texasDeadlift, notes: "One heavy set of five after warm-ups." },
      ],
    },
    {
      name: `Light — Squat & ${otherName}`,
      focus: "Light squats, the other press, pull-ups",
      items: [
        { slug: "back-squat", role: "main", custom: lightSquatSets, notes: "About four fifths of Monday's weight. Crisp and fast." },
        { slug: other, role: "main", custom: lightPressSets },
        { slug: "chin-up", role: "secondary" },
        { slug: "back-extension", role: "accessory" },
      ],
    },
    {
      name: `Heavy — Squat & ${pressName}`,
      focus: "One heavy set of five, then power cleans",
      items: [
        { slug: "back-squat", role: "main", custom: heavyFive, notes: "One set of five heavier than last Friday." },
        { slug: press, role: "main", custom: heavyFive },
        { slug: "power-clean", role: "secondary", fixed: { sets: 5, reps: R(3), rir: 2, rest: 150 } },
      ],
    },
  ];
};
const TEXAS_BENCH_WEEK = texasDays("barbell-bench-press");
const TEXAS_PRESS_WEEK = texasDays("overhead-press");

/* ------------------------------------------------------------------ */
/* 3. 5/3/1 Boring But Big — four-week cycles, 5 × 10 after the main work */
/* ------------------------------------------------------------------ */

/** Week-in-cycle 1–3: 5/5/5+, 3/3/3+, 5/3/1+; the last set is as many clean reps as you can. Week 4 is light. */
const waveSets = (w: number): CustomSets => {
  const c = ((w - 1) % 4) + 1;
  const last = (i: number): SetType => (i === 2 ? "amrap" : "working");
  if (w === 12) {
    // Cycle 3 ends with a test of the training weight: 5, 5, 3, then as many as you can at 100% of it.
    const pcts = tm([70, 80, 90, 100], w);
    const reps = [R(5), R(5), R(3), R(3, 5)];
    return { rest: 240, warmups: 2, sets: pcts.map((pct, i) => ({ type: i === 3 ? "amrap" : "working", reps: reps[i], rir: i === 3 ? 1 : 3, pct })) };
  }
  if (c === 1) return { rest: 180, warmups: 2, sets: tm([65, 75, 85], w).map((pct, i) => ({ type: last(i), reps: R(5), rir: i === 2 ? 1 : 3, pct })) };
  if (c === 2) return { rest: 180, warmups: 2, sets: tm([70, 80, 90], w).map((pct, i) => ({ type: last(i), reps: R(3), rir: i === 2 ? 1 : 3, pct })) };
  if (c === 3) {
    const reps = [R(5), R(3), R(1)];
    return { rest: 210, warmups: 3, sets: tm([75, 85, 95], w).map((pct, i) => ({ type: last(i), reps: reps[i], rir: i === 2 ? 1 : 2, pct })) };
  }
  return { rest: 120, warmups: 1, sets: tm([40, 50, 60], w).map((pct) => ({ type: "working" as SetType, reps: R(5), rir: 5, pct })) };
};
/** Boring But Big: five sets of ten at 50% of the training weight (45% of your estimated max in cycle 1); three sets in an easy week. */
const bbbSets = (w: number): CustomSets => ({ rest: 90, sets: times(w % 4 === 0 ? 3 : 5, { type: "working", reps: R(10), rir: w % 4 === 0 ? 4 : 2, pct: tm([50], w)[0] }) });
const fiveThreeOneScheme: ProgramTemplate["scheme"] = (role, w) => {
  const easy = w % 4 === 0;
  if (role === "core") return { sets: easy ? 3 : 5, reps: R(10, 15), rir: 2, rest: 60 };
  return { sets: easy ? 3 : 5, reps: R(10), rir: easy ? 4 : 2, rest: 90 };
};
const AMRAP_NOTE = "Last set: as many clean reps as you can, stopping one short of failure.";

/* ------------------------------------------------------------------ */
/* 4. Sheiko Block — bench every day, squat twice, deadlift once         */
/* ------------------------------------------------------------------ */

/** Week-by-week percentage tables in the style of routines #29–#31: ramps at 70–80%, later 80–90%, no sets to failure. */
const sheiko = {
  squatA: (w: number): CustomSets => {
    const table: Record<number, [number, number, number][]> = {
      1: [[50, 5, 1], [60, 5, 1], [70, 5, 5]],
      2: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [80, 2, 5]],
      3: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [85, 2, 4]],
      4: [[50, 5, 1], [60, 5, 1], [70, 4, 5]],
      5: [[50, 5, 1], [60, 5, 1], [70, 5, 2], [75, 4, 5]],
      6: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [80, 3, 5]],
      7: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [85, 2, 5]],
      8: [[50, 5, 1], [60, 5, 1], [70, 4, 4], [75, 3, 2]],
      9: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 3], [90, 1, 2]],
      10: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 2], [90, 1, 3]],
      11: [[55, 4, 1], [65, 3, 1], [75, 2, 1], [85, 1, 2], [92, 1, 2]],
      12: [[50, 4, 1], [60, 3, 1], [70, 2, 1], [80, 1, 1], [90, 1, 1]],
    };
    return { rest: 180, sets: w === 12 ? [...ramp(table[12], 2, 2), { type: "top", reps: R(1), rir: 0 }] : ramp(table[w], 2) };
  },
  squatB: (w: number): CustomSets => {
    const table: Record<number, [number, number, number][]> = {
      1: [[50, 5, 1], [60, 4, 2], [70, 3, 2], [75, 3, 5]],
      2: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [75, 3, 5]],
      3: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [80, 3, 4]],
      4: [[50, 5, 1], [60, 4, 1], [70, 3, 5]],
      5: [[50, 5, 1], [60, 4, 2], [70, 3, 2], [75, 3, 6]],
      6: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [80, 2, 6]],
      7: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [80, 3, 5]],
      8: [[50, 5, 1], [60, 4, 1], [70, 4, 5]],
      9: [[55, 4, 1], [65, 3, 1], [75, 3, 2], [85, 2, 4]],
      10: [[55, 4, 1], [65, 3, 1], [75, 3, 2], [85, 2, 4]],
      11: [[55, 4, 1], [65, 3, 1], [75, 2, 2], [80, 2, 4]],
      12: [[50, 4, 1], [60, 3, 1], [70, 3, 3]],
    };
    return { rest: 180, sets: ramp(table[w], 2) };
  },
  benchA: (w: number): CustomSets => {
    const table: Record<number, [number, number, number][]> = {
      1: [[50, 5, 1], [60, 5, 1], [70, 4, 2], [75, 3, 5]],
      2: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [80, 3, 5]],
      3: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [85, 2, 4]],
      4: [[50, 5, 1], [60, 5, 1], [70, 4, 5]],
      5: [[50, 6, 1], [60, 5, 1], [70, 4, 2], [75, 4, 5]],
      6: [[50, 5, 1], [60, 4, 1], [70, 3, 2], [80, 3, 5]],
      7: [[55, 5, 1], [65, 4, 1], [75, 3, 2], [85, 2, 5]],
      8: [[50, 5, 1], [60, 5, 1], [70, 4, 4], [75, 3, 2]],
      9: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 3], [90, 1, 2]],
      10: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 2], [90, 1, 3]],
      11: [[55, 4, 1], [65, 3, 1], [75, 2, 1], [85, 1, 2], [92, 1, 2]],
      12: [[50, 4, 1], [60, 3, 1], [70, 2, 1], [80, 1, 1], [90, 1, 1]],
    };
    return { rest: 150, sets: w === 12 ? [...ramp(table[12], 2, 2), { type: "top", reps: R(1), rir: 0 }] : ramp(table[w], 2) };
  },
  /** Friday's bench pyramid: up to a heavy triple or double and back down. */
  benchB: (w: number): CustomSets => {
    const table: Record<number, [number, number, number][]> = {
      1: [[50, 5, 1], [60, 5, 1], [70, 4, 1], [75, 3, 2], [80, 2, 2], [75, 3, 2], [70, 4, 2]],
      2: [[50, 5, 1], [60, 5, 1], [70, 4, 1], [75, 3, 2], [82, 2, 2], [75, 3, 2], [70, 4, 1]],
      3: [[50, 5, 1], [60, 5, 1], [70, 4, 1], [80, 3, 2], [85, 2, 2], [75, 4, 2]],
      4: [[50, 5, 1], [60, 5, 1], [70, 4, 2], [75, 3, 3], [70, 4, 1]],
      5: [[50, 6, 1], [60, 5, 1], [70, 4, 1], [75, 3, 3], [80, 2, 2], [70, 4, 3]],
      6: [[50, 5, 1], [60, 5, 1], [70, 4, 1], [80, 3, 2], [85, 2, 2], [75, 4, 3]],
      7: [[50, 5, 1], [60, 5, 1], [70, 4, 1], [80, 3, 2], [87, 2, 2], [75, 4, 2]],
      8: [[50, 5, 1], [60, 5, 1], [70, 4, 2], [75, 3, 3], [70, 4, 1]],
      9: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 2], [90, 1, 2], [80, 3, 2]],
      10: [[55, 4, 1], [65, 3, 1], [75, 3, 1], [85, 2, 2], [92, 1, 2], [80, 3, 2]],
      11: [[55, 4, 1], [65, 3, 1], [75, 2, 1], [85, 1, 2], [90, 1, 2], [80, 2, 2]],
      12: [[50, 5, 1], [60, 4, 1], [70, 3, 3]],
    };
    return { rest: 150, sets: ramp(table[w], 2) };
  },
  deadlift: (w: number): CustomSets => {
    const table: Record<number, [number, number, number][]> = {
      1: [[50, 4, 1], [60, 4, 1], [70, 3, 2], [75, 3, 4]],
      2: [[50, 4, 1], [60, 4, 1], [70, 3, 2], [80, 2, 4]],
      3: [[55, 4, 1], [65, 3, 1], [75, 3, 2], [85, 2, 3]],
      4: [[50, 4, 1], [60, 4, 1], [70, 3, 4]],
      5: [[50, 4, 1], [60, 4, 1], [70, 3, 2], [75, 3, 5]],
      6: [[50, 4, 1], [60, 4, 1], [70, 3, 2], [80, 2, 5]],
      7: [[55, 4, 1], [65, 3, 1], [75, 3, 2], [85, 2, 4]],
      8: [[50, 4, 1], [60, 4, 1], [70, 3, 4]],
      9: [[55, 3, 1], [65, 3, 1], [75, 2, 1], [85, 2, 3], [90, 1, 1]],
      10: [[55, 3, 1], [65, 3, 1], [75, 2, 1], [85, 1, 2], [90, 1, 2]],
      11: [[55, 3, 1], [65, 3, 1], [75, 2, 1], [85, 1, 1], [92, 1, 2]],
      12: [[50, 3, 1], [60, 3, 1], [70, 2, 1], [80, 1, 1], [90, 1, 1]],
    };
    return { rest: 240, sets: w === 12 ? [...ramp(table[12], 2, 2), { type: "top", reps: R(1), rir: 0 }] : ramp(table[w], 2) };
  },
  /** Pulls to the knee and from blocks: the second pull of Wednesday. */
  rackPull: (w: number): CustomSets => ({ rest: 180, sets: ramp(w >= 9 ? [[60, 3, 1], [75, 3, 1], [85, 3, 3]] : [[55, 4, 1], [70, 4, 1], [80, 4, 4]], 2) }),
};
const sheikoScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (role === "secondary") return { sets: 5, reps: w >= 9 ? R(6, 8) : R(8, 10), rir: 2, rest: 90 };
  if (role === "core") return { sets: 3, reps: R(10, 15), rir: 2, rest: 60 };
  return { sets: w === 12 ? 3 : 5, reps: R(5, 8), rir: 2, rest: 90 };
};

/* ------------------------------------------------------------------ */
/* 5. Conjugate — two heavy days, two speed days (Westside Barbell)      */
/* ------------------------------------------------------------------ */

/** Work up to one heavy single. The last set is yours: the app shows about 90% of your estimated max, add to it when it moves well. */
const topSingle = (): CustomSets => ({
  rest: 240,
  sets: [
    { type: "warmup", reps: R(3), pct: 60, rir: 4 },
    { type: "warmup", reps: R(2), pct: 70, rir: 4 },
    { type: "working", reps: R(1), pct: 80, rir: 3 },
    { type: "working", reps: R(1), pct: 88, rir: 2 },
    { type: "top", reps: R(1), rir: 0 },
  ],
});
/** Speed squats: 12 × 2, 10 × 2, 8 × 2 at 50 / 55 / 60% over a three-week wave, 60 seconds between sets. */
const speedSquat = (w: number): CustomSets => {
  const c = (w - 1) % 3;
  return { rest: 60, warmups: 2, sets: times([12, 10, 8][c], { type: "working", reps: R(2), pct: [50, 55, 60][c], rir: 4 }) };
};
const speedDeadlift = (w: number): CustomSets => {
  const c = (w - 1) % 3;
  return { rest: 60, warmups: 1, sets: times([6, 5, 4][c], { type: "working", reps: R(2), pct: [50, 55, 60][c], rir: 4 }) };
};
/** Speed bench: 9 × 3 at 50%, every week of the wave. Change the grip each set of three. */
const speedBench = (): CustomSets => ({ rest: 60, warmups: 2, sets: times(9, { type: "working", reps: R(3), pct: 50, rir: 4 }) });
const conjugateScheme: ProgramTemplate["scheme"] = (role) => {
  if (role === "secondary") return { sets: 4, reps: R(5, 8), rir: 2, rest: 120 };
  if (role === "core") return { sets: 4, reps: R(15, 20), rir: 2, rest: 60 };
  return { sets: 4, reps: R(10, 12), rir: 2, rest: 90 };
};
const ME_LOWER = ["box-squat", "deadlift", "good-morning"] as const;
const ME_UPPER = ["barbell-bench-press", "close-grip-bench-press", "barbell-floor-press"] as const;
const conjugateDays = (w: number): DayTemplate[] => {
  const i = (w - 1) % 3;
  return [
    {
      name: "Heavy Lower — One top lift",
      focus: "Work up to one heavy rep, then the hamstrings and back",
      items: [
        { slug: ME_LOWER[i], role: "main", custom: topSingle, notes: "Work up to the heaviest single you can for the day. The last set is yours to add to." },
        { slug: "romanian-deadlift", role: "secondary" },
        { slug: "glute-ham-raise", role: "accessory", fixed: { sets: 3, reps: R(8, 12), rir: 2, rest: 90 } },
        { slug: "reverse-hyper", role: "core" },
        { slug: "hanging-leg-raise", role: "core", fixed: { sets: 3, reps: R(10, 15), rir: 2, rest: 60 } },
      ],
    },
    {
      name: "Heavy Upper — One top press",
      focus: "Work up to one heavy rep, then triceps and upper back",
      items: [
        { slug: ME_UPPER[i], role: "main", custom: topSingle, notes: "Work up to the heaviest single you can for the day. The last set is yours to add to." },
        { slug: "incline-dumbbell-press", role: "accessory", fixed: { sets: 3, reps: R(10, 12), rir: 2, rest: 90 } },
        { slug: "skull-crusher", role: "accessory" },
        { slug: "chest-supported-row", role: "accessory" },
        { slug: "face-pull", role: "accessory", fixed: { sets: 3, reps: R(12, 15), rir: 2, rest: 60 }, ...SUPER("A") },
        { slug: "hammer-curl", role: "accessory", fixed: { sets: 3, reps: R(12, 15), rir: 2, rest: 60 }, ...SUPER("A") },
      ],
    },
    {
      name: "Speed Lower — Fast box squats",
      focus: "Many fast doubles, then legs and back",
      items: [
        { slug: "box-squat", role: "main", custom: speedSquat, notes: "Every rep as fast as you can move it. Sit back onto the box, pause, explode." },
        { slug: "deadlift", role: "main", custom: speedDeadlift, notes: "Fast doubles from the floor. Reset each rep." },
        { slug: "leg-press", role: "accessory" },
        { slug: "kettlebell-swing", role: "accessory", fixed: { sets: 3, reps: R(15), rir: 2, rest: 60 } },
        { slug: "reverse-hyper", role: "core" },
        { slug: "cable-crunch", role: "core" },
      ],
    },
    {
      name: "Speed Upper — Fast bench",
      focus: "Nine fast triples, then back, shoulders and arms",
      items: [
        { slug: "barbell-bench-press", role: "main", custom: speedBench, notes: "Nine sets of three, fast. Change your grip every three sets." },
        { slug: "dip", role: "secondary" },
        { slug: "dumbbell-row", role: "accessory" },
        { slug: "lat-pulldown", role: "accessory" },
        { slug: "lateral-raise", role: "accessory", fixed: { sets: 3, reps: R(12, 15), rir: 2, rest: 60 }, ...SUPER("A") },
        { slug: "triceps-pushdown", role: "accessory", fixed: { sets: 4, reps: R(12, 15), rir: 1, rest: 60 }, ...SUPER("A") },
        { slug: "barbell-curl", role: "accessory", fixed: { sets: 3, reps: R(12, 15), rir: 2, rest: 60 } },
      ],
    },
  ];
};

/* ------------------------------------------------------------------ */
/* 6. Push Pull Legs — six days, two versions of each                   */
/* ------------------------------------------------------------------ */

const pplScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (w === 8) return { sets: 2, reps: role === "main" ? R(6, 8) : R(10, 12), rir: 4, rest: 90 };
  const ramp = w <= 2 ? 0 : w <= 5 ? 1 : 2;
  if (role === "main") return { sets: 3 + (ramp > 0 ? 1 : 0), reps: R(6, 10), rir: 3 - ramp, rest: 150, warmups: 2 };
  if (role === "secondary") return { sets: 3, reps: R(8, 12), rir: 3 - ramp, rest: 120 };
  if (role === "core") return { sets: 3, reps: R(10, 15), rir: 2, rest: 60 };
  return { sets: 3 + (ramp === 2 ? 1 : 0), reps: R(12, 15), rir: Math.max(0, 2 - ramp), rest: 90 };
};

/* ------------------------------------------------------------------ */
/* 7. Olympia Split — one body part a day with a seven-set finisher     */
/* ------------------------------------------------------------------ */

const olympiaScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (w === 8) return { sets: 2, reps: R(10, 12), rir: 4, rest: 90 };
  const late = w >= 5;
  if (role === "main") return { sets: 4, reps: R(8, 10), rir: late ? 1 : 2, rest: 120, warmups: 2 };
  if (role === "secondary") return { sets: 3, reps: R(10, 12), rir: late ? 1 : 2, rest: 90 };
  if (role === "core") return { sets: 3, reps: R(12, 20), rir: 1, rest: 60 };
  return { sets: 3, reps: R(12, 15), rir: late ? 1 : 2, rest: 75 };
};
/** FST-7: the last exercise for a muscle is seven sets of 8–12 with 30–45 seconds between them; three sets in the easy week. */
const fst7 = (w: number): CustomSets => ({ rest: 40, sets: times(w === 8 ? 3 : 7, { type: "working", reps: R(8, 12), rir: w === 8 ? 3 : 1 }) });
const FST7_NOTE = "Seven sets with only 40 seconds between them. Lighten the load if you drop under 8 reps.";

/* ------------------------------------------------------------------ */
/* 8. Blood and Guts — warm up, then one set to failure                 */
/* ------------------------------------------------------------------ */

/** Dorian Yates: two or three warm-up sets, then one all-out set. Weeks 1–3 stop a rep short while you learn the pace. */
const oneSet =
  (reps: [number, number], first = false) =>
  (w: number): CustomSets => {
    if (w === 8) return { rest: 120, warmups: first ? 2 : 1, sets: times(2, { type: "working", reps, rir: 3 }) };
    return { rest: 180, warmups: first ? 2 : 1, sets: [{ type: w <= 3 ? "working" : "failure", reps, rir: w <= 3 ? 1 : 0 }] };
  };
const bgScheme: ProgramTemplate["scheme"] = () => ({ sets: 1, reps: R(8, 12), rir: 0, rest: 150 });
const BG = (slug: string, reps: [number, number], first = false): ItemTemplate => ({ slug, role: "main", custom: oneSet(reps, first), technique: "failure" });

/* ------------------------------------------------------------------ */
/* 9. Strongman Base — three strength days and an events day            */
/* ------------------------------------------------------------------ */

const strongmanScheme: ProgramTemplate["scheme"] = (role, w) => {
  const easy = w === 4 || w === 8;
  const block = w <= 4 ? 1 : w <= 8 ? 2 : 3;
  if (role === "main") {
    if (easy) return { sets: 3, reps: R(5), rir: 4, rest: 150, warmups: 2 };
    if (w === 12) return { sets: 1, reps: R(2, 3), rir: 1, rest: 240, warmups: 3, top: true };
    if (block === 1) return { sets: 5, reps: R(5), rir: w === 1 ? 3 : 2, rest: 180, warmups: 2 };
    if (block === 2) return { sets: 4, reps: R(4), rir: w === 5 ? 2 : 1, rest: 180, warmups: 3 };
    return { sets: 4, reps: R(3), rir: w === 9 ? 2 : 1, rest: 210, warmups: 3, top: true };
  }
  if (role === "secondary") {
    if (easy || w === 12) return { sets: 2, reps: R(6, 8), rir: 4, rest: 120 };
    return { sets: 3, reps: block === 3 ? R(4, 6) : R(6, 8), rir: 2, rest: 150 };
  }
  if (role === "core") return { sets: easy ? 2 : 3, reps: R(10, 15), rir: 2, rest: 60 };
  if (role === "conditioning") return { sets: 1, reps: R(1), rir: 2, rest: 60 };
  if (easy || w === 12) return { sets: 2, reps: R(10, 12), rir: 4, rest: 90 };
  return { sets: 3, reps: R(10, 15), rir: 2, rest: 90 };
};
/** Stone over bar: three sets of eight, then of six, then four heavy triples, rotating week to week. */
const stoneSets = (w: number): CustomSets => {
  const c = (w - 1) % 3;
  if (w === 4 || w === 8) return { rest: 120, sets: times(3, { type: "working", reps: R(5), rir: 4 }) };
  return { rest: 150, sets: times([3, 3, 4][c], { type: "working", reps: [R(8), R(6), R(3)][c], rir: 2 }) };
};
/** Log press: four triples that climb a little every week. */
const logSets = (w: number): CustomSets => ({ rest: 180, warmups: 2, sets: times(4, { type: "working", reps: R(3), rir: w === 4 || w === 8 ? 4 : w >= 9 ? 1 : 2 }) });

/* ------------------------------------------------------------------ */
/* 10. Contest Cut — heavy lifts and a finisher while you diet          */
/* ------------------------------------------------------------------ */

const cutScheme: ProgramTemplate["scheme"] = (role, w) => {
  if (w === 8) return { sets: 2, reps: role === "main" ? R(6, 8) : R(10, 12), rir: 4, rest: 90 };
  if (role === "main") return { sets: 3, reps: R(6, 8), rir: 2, rest: 150, warmups: 2 };
  if (role === "secondary") return { sets: 3, reps: R(8, 12), rir: 2, rest: 120 };
  if (role === "conditioning") return { sets: w <= 4 ? 4 : 6, reps: R(1), rir: 2, rest: 60 };
  if (role === "core") return { sets: 3, reps: R(12, 15), rir: 1, rest: 60 };
  return { sets: 3, reps: R(12, 15), rir: w >= 5 ? 1 : 2, rest: 60 };
};

/* ------------------------------------------------------------------ */
/* 11. Power and Size — Layne Norton's PHAT                              */
/* ------------------------------------------------------------------ */

/** The Epley load (% of the estimated max) for a set of `reps` taken to failure. */
const epleyPct = (reps: number) => 100 / (1 + reps / 30);
/**
 * PHAT's deload is 60–70% of the usual weights. The usual weight for a rep range is about the Epley
 * load for its middle plus one rep in reserve, so the deload asks 65% of that.
 */
const phatDeloadPct = (reps: [number, number]) => Math.round(0.65 * epleyPct((reps[0] + reps[1]) / 2 + 1) * 2) / 2;
const PHAT_DELOAD = 12;
/**
 * One PHAT exercise as written: `sets` × `reps`. No set goes to failure in weeks 1–3 (Norton: none for
 * the first two to four weeks); after that the size days take the last set of each exercise to
 * failure and stop the others a rep or two short. Power days never go to failure. The deload keeps
 * the sets and reps at 60–70% of the usual weights.
 */
const phat =
  (sets: number, reps: [number, number], o: { rest: number; warmups?: number; failure?: boolean; bodyweight?: boolean }) =>
  (w: number): CustomSets => {
    if (w === PHAT_DELOAD) return { rest: Math.min(o.rest, 120), warmups: o.warmups ? 1 : 0, sets: times(sets, { type: "working", reps, rir: 4, ...(o.bodyweight ? {} : { pct: phatDeloadPct(reps) }) }) };
    const early = w <= 3;
    return {
      rest: o.rest,
      warmups: o.warmups,
      sets: Array.from({ length: sets }, (_, i): CustomSet => {
        const last = i === sets - 1;
        if (o.failure && last) return early ? { type: "working", reps, rir: 1 } : { type: "failure", reps, rir: 0 };
        return { type: "working", reps, rir: early ? 2 : 1 };
      }),
    };
  };
/** Speed work: six fast triples at 65–70% of the week's heavy 3–5 rep weight, which is about 60% of the estimated max. */
const phatSpeed = (w: number): CustomSets => ({ rest: 90, warmups: 2, sets: times(6, { type: "working", reps: R(3), pct: w === PHAT_DELOAD ? 40 : 60, rir: 4 }) });
const PHAT_SPEED_NOTE = "Six fast sets of three. Every rep as quick as you can move it; if the bar slows down, it is too heavy.";
/** The heavy lifts change every three weeks (Norton: every two to three); the speed sets follow them. */
const phatBlock = (w: number) => Math.floor((w - 1) / 3) % 2;
const phatDays = (w: number): DayTemplate[] => {
  const squat = phatBlock(w) === 0 ? "back-squat" : "front-squat";
  const press = phatBlock(w) === 0 ? "dumbbell-bench-press" : "barbell-bench-press";
  const heavy = (reps: [number, number] = R(3, 5)) => phat(3, reps, { rest: 300, warmups: 3 });
  const assist = (sets: number, reps: [number, number] = R(6, 10), bodyweight = false) => phat(sets, reps, { rest: 180, bodyweight });
  const size = (sets: number, reps: [number, number], bodyweight = false) => phat(sets, reps, { rest: 90, failure: true, bodyweight });
  return [
    { name: "Upper — Heavy", focus: "Heavy rows and presses, then pull-ups, dips and arms", items: [
      { slug: "barbell-row", role: "main", custom: heavy(), notes: "Rest as long as you need between heavy sets, up to five or six minutes." },
      { slug: "pull-up", role: "secondary", custom: assist(2, R(6, 10), true), notes: "Add weight once you can do ten." },
      { slug: "chin-up", role: "secondary", custom: assist(2, R(6, 10), true) },
      { slug: press, role: "main", custom: heavy() },
      { slug: "dip", role: "secondary", custom: assist(2, R(6, 10), true), notes: "Add weight once you can do ten." },
      { slug: "seated-dumbbell-press", role: "secondary", custom: assist(3) },
      { slug: "barbell-curl", role: "accessory", custom: assist(3) },
      { slug: "skull-crusher", role: "accessory", custom: assist(3) },
    ] },
    { name: "Lower — Heavy", focus: "Heavy squats, then machines, stiff-leg deadlifts and calves", items: [
      { slug: squat, role: "main", custom: heavy() },
      { slug: "hack-squat", role: "secondary", custom: assist(2) },
      { slug: "leg-extension", role: "accessory", custom: assist(2) },
      { slug: "stiff-leg-deadlift", role: "secondary", custom: phat(3, R(5, 8), { rest: 180, warmups: 2 }) },
      { slug: "lying-leg-curl", role: "accessory", custom: assist(2) },
      { slug: "standing-calf-raise", role: "accessory", custom: assist(3) },
      { slug: "seated-calf-raise", role: "accessory", custom: assist(2) },
    ] },
    { name: "Back & Shoulders — Volume", focus: "Fast rows, then back and shoulders for higher reps", items: [
      { slug: "barbell-row", role: "main", custom: phatSpeed, notes: PHAT_SPEED_NOTE },
      { slug: "chin-up", role: "secondary", custom: size(3, R(8, 12), true) },
      { slug: "seated-cable-row", role: "secondary", custom: size(3, R(8, 12)) },
      { slug: "dumbbell-row", role: "accessory", custom: size(2, R(12, 15)), notes: "Chest braced on an incline bench." },
      { slug: "lat-pulldown", role: "accessory", custom: size(2, R(15, 20)), notes: "Close grip." },
      { slug: "seated-dumbbell-press", role: "secondary", custom: size(3, R(8, 12)) },
      { slug: "upright-row", role: "accessory", custom: size(2, R(12, 15)) },
      { slug: "lateral-raise", role: "accessory", custom: size(3, R(12, 20)) },
    ] },
    { name: "Legs — Volume", focus: "Fast squats, then legs for higher reps", items: [
      { slug: squat, role: "main", custom: phatSpeed, notes: PHAT_SPEED_NOTE },
      { slug: "hack-squat", role: "secondary", custom: size(3, R(8, 12)) },
      { slug: "leg-press", role: "secondary", custom: size(2, R(12, 15)) },
      { slug: "leg-extension", role: "accessory", custom: size(3, R(15, 20)) },
      { slug: "romanian-deadlift", role: "secondary", custom: size(3, R(8, 12)) },
      { slug: "lying-leg-curl", role: "accessory", custom: size(2, R(12, 15)) },
      { slug: "leg-curl", role: "accessory", custom: size(2, R(15, 20)) },
      { slug: "donkey-calf-raise", role: "accessory", custom: size(4, R(10, 15)) },
      { slug: "seated-calf-raise", role: "accessory", custom: size(3, R(15, 20)) },
    ] },
    { name: "Chest & Arms — Volume", focus: "Fast presses, then chest, biceps and triceps for higher reps", items: [
      { slug: press, role: "main", custom: phatSpeed, notes: PHAT_SPEED_NOTE },
      { slug: "incline-dumbbell-press", role: "secondary", custom: size(3, R(8, 12)) },
      { slug: "machine-chest-press", role: "secondary", custom: size(3, R(12, 15)) },
      { slug: "cable-fly", role: "accessory", custom: size(2, R(15, 20)), notes: "Incline bench between the cables." },
      { slug: "preacher-curl", role: "accessory", custom: size(3, R(8, 12)) },
      { slug: "concentration-curl", role: "accessory", custom: size(2, R(12, 15)) },
      { slug: "spider-curl", role: "accessory", custom: size(2, R(15, 20)) },
      { slug: "overhead-triceps-extension", role: "accessory", custom: size(3, R(8, 12)) },
      { slug: "triceps-pushdown", role: "accessory", custom: size(2, R(12, 15)), notes: "Rope." },
      { slug: "triceps-kickback", role: "accessory", custom: size(2, R(15, 20)) },
    ] },
  ];
};
/** Every PHAT item carries its own sets; the scheme is only a fallback the seed never reaches. */
const customOnlyScheme: ProgramTemplate["scheme"] = () => ({ sets: 3, reps: R(8, 12), rir: 2, rest: 90 });

/* ------------------------------------------------------------------ */
/* 12. Upper Lower Push Pull — Eric Helms's intermediate bodybuilding   */
/* ------------------------------------------------------------------ */

const PYRAMID_DELOAD = 10;
/**
 * Muscle and Strength Pyramid style: the first set stops two reps short of failure and sets the
 * weight, the other sets keep that weight (about one rep short as fatigue builds). The weight goes up
 * once the first set reaches the top of the range. The deload week cuts the sets by about 40% and
 * keeps the weights and effort.
 */
const pyramid =
  (sets: number, reps: [number, number], rest: number, warmups = 0) =>
  (w: number): CustomSets => {
    const n = w === PYRAMID_DELOAD ? Math.max(1, Math.round(sets * 0.6)) : sets;
    return { rest, warmups, sets: Array.from({ length: n }, (_, i): CustomSet => ({ type: "working", reps, rir: i === 0 ? 2 : 1 })) };
  };
const PYRAMID_NOTE = "Same weight on every set. Add weight once the first set reaches the top of the range two reps short of failure.";

/* ------------------------------------------------------------------ */
/* 13. Six-Day Volume Ramp — Mike Israetel's volume landmarks (RP)      */
/* ------------------------------------------------------------------ */

type RpMuscle = "chest" | "back" | "biceps" | "triceps" | "quads" | "hamstrings" | "calves" | "sideDelts" | "rearDelts";
/**
 * Weekly sets per muscle from Renaissance Periodization's per-muscle tables (intermediate lifters):
 * [maintenance, starting volume, highest volume]. Week 1 starts at the top of the minimum effective
 * volume, week 5 reaches the top of the most productive range (the edge of the maximum you can
 * recover from), and the deload drops to maintenance. Back uses the 10 → 20 of RP's own example.
 */
const RP_SETS: Record<RpMuscle, [number, number, number]> = {
  chest: [4, 6, 16],
  back: [6, 10, 20],
  biceps: [8, 10, 20],
  triceps: [4, 6, 16],
  quads: [4, 6, 14],
  hamstrings: [2, 4, 8],
  calves: [4, 6, 16],
  sideDelts: [6, 8, 24],
  rearDelts: [4, 4, 12],
};
/** Week of the six-week block: five weeks that add sets, then a deload. */
const rpWeek = (w: number) => ((w - 1) % 6) + 1;
export const rpWeeklySets = (m: RpMuscle, w: number) => {
  const k = rpWeek(w);
  const [mv, mev, mav] = RP_SETS[m];
  return k === 6 ? mv : Math.round(mev + ((mav - mev) * (k - 1)) / 4);
};
/** Effort by week of the block: three reps in reserve, down to none in week 5 (one for squats and bench). */
const RP_RIR = [3, 2, 2, 1, 0];
/**
 * One exercise of one session: its share of the muscle's weekly sets over the three sessions that
 * train it (extra sets go to the earlier sessions). Back has two exercises a session and splits its
 * share between them. Every exercise keeps at least one set.
 */
const rp =
  (m: RpMuscle, session: number, reps: [number, number], o: { rest: number; warmups?: number; half?: 0 | 1; floorRir?: number }) =>
  (w: number): CustomSets => {
    const weekly = rpWeeklySets(m, w);
    let n = Math.floor(weekly / 3) + (session < weekly % 3 ? 1 : 0);
    if (o.half != null) n = o.half === 0 ? Math.ceil(n / 2) : Math.floor(n / 2);
    n = Math.max(1, n);
    const k = rpWeek(w);
    if (k === 6) return { rest: Math.min(o.rest, 120), warmups: o.warmups ? 1 : 0, sets: times(n, { type: "working", reps, rir: 5 }) };
    return { rest: o.rest, warmups: o.warmups, sets: times(n, { type: "working", reps, rir: Math.max(o.floorRir ?? 0, RP_RIR[k - 1]) }) };
  };
const RP_ITEM = (slug: string, role: Role, ...a: Parameters<typeof rp>): ItemTemplate => ({ slug, role, custom: rp(...a) });
const rpUpper = (s: number, chest: string, vertical: string, row: string, curl: string, triceps: string, chestReps: [number, number]): DayTemplate => ({
  name: `Upper ${"ABC"[s]} — Chest, back and arms`,
  focus: "Chest, back, biceps and triceps",
  items: [
    RP_ITEM(chest, s === 0 ? "main" : "secondary", "chest", s, chestReps, { rest: s === 0 ? 150 : 120, warmups: s === 0 ? 2 : 1, floorRir: chest === "barbell-bench-press" ? 1 : 0 }),
    RP_ITEM(vertical, "secondary", "back", s, R(8, 12), { rest: 120, half: 0 }),
    RP_ITEM(row, "secondary", "back", s, R(10, 15), { rest: 120, half: 1 }),
    RP_ITEM(curl, "accessory", "biceps", s, R(10, 15), { rest: 90 }),
    RP_ITEM(triceps, "accessory", "triceps", s, R(10, 15), { rest: 90 }),
  ],
});
const rpLower = (s: number, quad: string, ham: string, calf: string, side: string, rear: string, quadReps: [number, number]): DayTemplate => ({
  name: `Lower ${"ABC"[s]} — Legs and shoulders`,
  focus: "Quads, hamstrings, calves, side and rear delts",
  items: [
    RP_ITEM(quad, s === 0 ? "main" : "secondary", "quads", s, quadReps, { rest: s === 0 ? 180 : 150, warmups: s === 0 ? 2 : 1, floorRir: quad === "back-squat" ? 1 : 0 }),
    RP_ITEM(ham, s === 0 ? "secondary" : "accessory", "hamstrings", s, s === 0 ? R(6, 10) : R(10, 15), { rest: s === 0 ? 150 : 90 }),
    RP_ITEM(calf, "accessory", "calves", s, R(10, 20), { rest: 90 }),
    RP_ITEM(side, "accessory", "sideDelts", s, s === 2 ? R(20, 30) : R(12, 20), { rest: 60 }),
    RP_ITEM(rear, "accessory", "rearDelts", s, R(15, 20), { rest: 60 }),
  ],
});
const RP_DAYS: DayTemplate[] = [
  rpUpper(0, "barbell-bench-press", "lat-pulldown", "seated-cable-row", "barbell-curl", "overhead-triceps-extension", R(6, 10)),
  rpLower(0, "back-squat", "romanian-deadlift", "standing-calf-raise", "lateral-raise", "reverse-pec-deck", R(6, 10)),
  rpUpper(1, "incline-dumbbell-press", "pull-up", "chest-supported-row", "incline-dumbbell-curl", "skull-crusher", R(8, 12)),
  rpLower(1, "hack-squat", "lying-leg-curl", "seated-calf-raise", "cable-lateral-raise", "face-pull", R(8, 12)),
  rpUpper(2, "machine-chest-press", "lat-pulldown", "dumbbell-row", "preacher-curl", "triceps-pushdown", R(10, 15)),
  rpLower(2, "leg-press", "leg-curl", "standing-calf-raise", "lateral-raise", "reverse-pec-deck", R(10, 15)),
];

/* ------------------------------------------------------------------ */
/* 14. Glute Focus — Bret Contreras's five-day split                    */
/* ------------------------------------------------------------------ */

/** The article gives sets and reps only; effort follows the catalogue: two reps short in weeks 1–3, one in weeks 4–7, week 8 easy. */
const glute =
  (sets: number, reps: [number, number], rest: number, warmups = 0, type: SetType = "working") =>
  (w: number): CustomSets => {
    if (w === 8) return { rest: Math.min(rest, 90), warmups: warmups ? 1 : 0, sets: times(Math.max(1, sets - 1), { type: "working", reps, rir: 4 }) };
    return { rest, warmups, sets: times(sets, { type, reps, rir: w <= 3 ? 2 : 1 }) };
  };

/* ------------------------------------------------------------------ */
/* 15. Beginner Split — Evangelista et al. 2021 (CC BY 4.0)             */
/* ------------------------------------------------------------------ */

/** Every set is 8–12 to the last rep you can do (the study's lifters rated each set 9.5–10 of 10), 60 s rest, one warm-up set. */
const evangelistaScheme: ProgramTemplate["scheme"] = () => ({ sets: 4, reps: R(8, 12), rir: 0, rest: 60, warmups: 1 });
const eightSets = (): CustomSets => ({ rest: 60, warmups: 1, sets: times(8, { type: "working", reps: R(8, 12), rir: 0 }) });
const EVANGELISTA_A: DayTemplate = {
  name: "Day A — Chest, shoulders, triceps",
  focus: "Pressing, triceps and front delts",
  items: [
    { slug: "barbell-bench-press", role: "main" },
    { slug: "incline-barbell-bench-press", role: "secondary" },
    { slug: "triceps-pushdown", role: "accessory" },
    { slug: "triceps-kickback", role: "accessory" },
    { slug: "machine-shoulder-press", role: "secondary" },
    { slug: "front-raise", role: "accessory" },
  ],
};
const EVANGELISTA_B: DayTemplate = {
  name: "Day B — Back, biceps, legs",
  focus: "Rows, pulldowns, curls, squats and leg curls",
  items: [
    { slug: "seated-cable-row", role: "secondary" },
    { slug: "lat-pulldown", role: "secondary" },
    { slug: "barbell-curl", role: "accessory" },
    { slug: "hammer-curl", role: "accessory" },
    { slug: "back-squat", role: "main", custom: eightSets, notes: "Eight sets: the study gave legs all their week's work on this day." },
    { slug: "leg-curl", role: "accessory", custom: eightSets },
  ],
};

/* ------------------------------------------------------------------ */
/* 16. Upper Lower Strength — Johnsen & van den Tillaar 2021 (CC BY 4.0) */
/* ------------------------------------------------------------------ */

/** The study's weekly ranges for the main lifts: [fewest reps, most reps, lowest %, highest %], weeks 1–8. */
const JOHNSEN: Record<"squat" | "bench", [number, number, number, number][]> = {
  squat: [[5, 7, 70, 75], [3, 7, 72.5, 80], [3, 6, 75, 80], [2, 5, 77.5, 87.5], [3, 5, 75, 82.5], [3, 5, 75, 85], [2, 4, 77.5, 87.5], [2, 5, 77.5, 90]],
  bench: [[7, 10, 65, 70], [6, 10, 67, 72.5], [6, 10, 70, 75], [4, 8, 72.5, 80], [3, 5, 72.5, 82.5], [3, 5, 77.5, 85], [2, 5, 77.5, 87.5], [2, 4, 80, 90]],
};
/**
 * The study gives each week a rep range and a load range, not set-by-set loads. DATUM spreads them as
 * an ascending ramp: the first set at the lowest load for the most reps, the last at the highest load
 * for the fewest, evenly in between.
 */
export const johnsenSets =
  (lift: "squat" | "bench", n: number) =>
  (w: number): CustomSets => {
    const [lo, hi, pLo, pHi] = JOHNSEN[lift][w - 1];
    return {
      rest: 180,
      warmups: 2,
      sets: Array.from({ length: n }, (_, i): CustomSet => {
        const t = n === 1 ? 1 : i / (n - 1);
        return { type: "working", reps: R(Math.round(hi - (hi - lo) * t)), pct: Math.round((pLo + (pHi - pLo) * t) * 2) / 2, rir: 2 };
      }),
    };
  };
/** Supplementary lifts: 8–12 reps two short of failure; the study raised the weight 2–10% on the next set when more reps were possible. */
const johnsenScheme: ProgramTemplate["scheme"] = () => ({ sets: 3, reps: R(8, 12), rir: 2, rest: 90 });
const JOHNSEN_NOTE = "The weight climbs each set while the reps come down.";

/* ------------------------------------------------------------------ */
/* The catalogue                                                        */
/* ------------------------------------------------------------------ */

export const PROGRAMS: ProgramTemplate[] = [
  {
    slug: "first-barbell",
    name: "First Barbell",
    basedOn: "the novice program in Mark Rippetoe's Starting Strength",
    tagline: "Three full-body workouts a week. Add weight every time you earn it.",
    description:
      "Modelled on the novice program Mark Rippetoe's Starting Strength made standard: two alternating workouts, A and B, built on the squat, bench press, overhead press, deadlift and row, mostly three sets of five. When every rep of every set is clean, the next workout adds weight automatically. When it stops going up, DATUM holds the load or backs off for you. Full-body training three times a week gives each lift plenty of practice, which is what a first year under the bar needs most.",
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
    slug: "texas-method",
    name: "Texas Method",
    basedOn: "the Texas Method by Glenn Pendlay and Mark Rippetoe",
    tagline: "A hard Monday, an easy Wednesday and a new best every Friday.",
    description:
      "The intermediate program Glenn Pendlay and Mark Rippetoe built for lifters who can no longer add weight every workout. Monday is volume: five sets of five on the squat and a press, a notch below Friday's best, plus one heavy set of deadlifts. Wednesday is light: two easy sets of squats, the other press, pull-ups and back work. Friday is the test: one set of five heavier than last week on the squat and the press, then power cleans. Bench and overhead press swap roles each week. Every sixth week is easy, and week 12 is for new bests.",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 12,
    defaultWeekdays: [1, 3, 5],
    equipment: ["barbell", "bench", "pullup_bar", "machine"],
    location: "commercial_gym",
    accent: "#E8C547",
    status: "published",
    scheme: texasScheme,
    weekName: (w) =>
      w === 6
        ? EASY("Easy week: lighter sets everywhere. Come back hungry.")
        : w === 12
          ? { name: "Test", notes: "Go for a new five-rep best on every lift on Friday. Monday stays moderate." }
          : { name: "Build", notes: w === 1 ? "Monday's fives should feel like work, not a maximum. Friday is where you push." : undefined },
    days: TEXAS_BENCH_WEEK,
    daysForWeek: (w) => (w % 2 === 1 ? TEXAS_BENCH_WEEK : TEXAS_PRESS_WEEK),
  },
  {
    slug: "five-three-one",
    name: "Waves and Volume",
    basedOn: "Jim Wendler's 5/3/1 and its Boring But Big template",
    tagline: "Three waves of fives, threes and heavy singles, then five sets of ten.",
    description:
      "Jim Wendler's 5/3/1 with his Boring But Big template. One main lift a day: press, deadlift, bench, squat. Three working sets a week at rising percentages of a conservative training weight (90% of your best), and the last set is as many clean reps as you can. A strong last set raises your estimated max, so the next cycle loads up on its own. After the main work, five sets of ten of the opposite lift at half the training weight, then one pull and some core. Every fourth week is easy. Week 12 tests the training weight.",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "bench", "cable", "dumbbell", "pullup_bar"],
    location: "commercial_gym",
    accent: "#8DB3E2",
    status: "published",
    scheme: fiveThreeOneScheme,
    weekName: (w) => {
      const c = ((w - 1) % 4) + 1;
      const n = Math.ceil(w / 4);
      if (w === 12) return { name: "Test", notes: "Five, five, three, then as many reps as you can at 100% of your training weight. Three or more means the weight was right." };
      if (c === 4) return EASY("Light week: three easy sets of five, and the five sets of ten become three.");
      const notes = ["Fives: three sets of five at 65, 75 and 85% of your training weight. The last set, as many as you can.", "Threes: three sets of three at 70, 80 and 90%. The last set, as many as you can.", "Five, three, one: 75, 85 and 95%. The last single, as many as you can."][c - 1];
      return { name: `Cycle ${n}`, notes };
    },
    days: [
      {
        name: "Press — Overhead press",
        focus: "Overhead press wave, then bench volume and lats",
        items: [
          { slug: "overhead-press", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "barbell-bench-press", role: "secondary", custom: bbbSets, notes: "Five sets of ten at half your training weight. Boring, but big." },
          { slug: "lat-pulldown", role: "accessory" },
          { slug: "face-pull", role: "accessory" },
        ],
      },
      {
        name: "Deadlift — Pull",
        focus: "Deadlift wave, then squat volume and core",
        items: [
          { slug: "deadlift", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "back-squat", role: "secondary", custom: bbbSets, notes: "Five sets of ten at half your training weight. No belt." },
          { slug: "hanging-leg-raise", role: "core" },
        ],
      },
      {
        name: "Bench — Bench press",
        focus: "Bench wave, then press volume and rows",
        items: [
          { slug: "barbell-bench-press", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "overhead-press", role: "secondary", custom: bbbSets, notes: "Five sets of ten at half your training weight." },
          { slug: "dumbbell-row", role: "accessory" },
          { slug: "hammer-curl", role: "accessory" },
        ],
      },
      {
        name: "Squat — Back squat",
        focus: "Squat wave, then deadlift volume and core",
        items: [
          { slug: "back-squat", role: "main", technique: "amrap", custom: waveSets, notes: AMRAP_NOTE },
          { slug: "deadlift", role: "secondary", custom: bbbSets, notes: "Five sets of ten at half your training weight. Straps are fine." },
          { slug: "cable-crunch", role: "core" },
        ],
      },
    ],
  },
  {
    slug: "sheiko-block",
    name: "Russian Volume Block",
    basedOn: "Boris Sheiko's numbered routines",
    tagline: "Lots of moderate sets, three days a week, and the lifts every week.",
    description:
      "Modelled on Boris Sheiko's numbered routines (#29 to #32) for powerlifters. Bench press every training day, squats twice a week and deadlifts once, nearly all of it at 70 to 85% of your estimated max for sets of two to five. No set goes to failure. Weeks 1 to 4 prepare, 5 to 8 carry the most volume, 9 to 11 bring the weights up to 90% and cut the sets, and week 12 works up to a heavy single on each lift. Rest is short for the ramps and long for the heavy sets.",
    goal: "get_stronger",
    difficulty: "advanced",
    durationWeeks: 12,
    defaultWeekdays: [1, 3, 5],
    equipment: ["barbell", "bench", "dumbbell", "pullup_bar"],
    location: "commercial_gym",
    accent: "#D98F6C",
    status: "published",
    scheme: sheikoScheme,
    weekName: (w) =>
      w <= 4
        ? { name: "Prepare", notes: w === 1 ? "Moderate weights, many sets. Every rep looks the same." : undefined }
        : w <= 8
          ? { name: "Build", notes: w === 5 ? "The most sets of the program. Keep the ramps brisk, rest longer before the heavy sets." : undefined }
          : w <= 11
            ? { name: "Intensify", notes: w === 9 ? "Fewer sets, heavier weights: doubles and singles up to 90%." : undefined }
            : { name: "Test", notes: "Work up to one heavy single on each lift. Leave the last rep in you." },
    days: [
      {
        name: "Bench & Squat A — Volume",
        focus: "Bench ramps, squat ramps, dumbbell pressing and good mornings",
        items: [
          { slug: "barbell-bench-press", role: "main", custom: sheiko.benchA, notes: "Pause every rep on the chest for a count." },
          { slug: "back-squat", role: "main", custom: sheiko.squatA },
          { slug: "dumbbell-bench-press", role: "secondary" },
          { slug: "good-morning", role: "accessory", fixed: { sets: 5, reps: R(5), rir: 3, rest: 90 } },
        ],
      },
      {
        name: "Deadlift — Pulls",
        focus: "Deadlift ramps, rack pulls, pressing and legs",
        items: [
          { slug: "deadlift", role: "main", custom: sheiko.deadlift, notes: "Pause the first rep of each set at the knee." },
          { slug: "dumbbell-bench-press", role: "secondary" },
          { slug: "rack-pull", role: "main", custom: sheiko.rackPull },
          { slug: "skull-crusher", role: "accessory", fixed: { sets: 5, reps: R(8), rir: 2, rest: 90 } },
          { slug: "walking-lunge", role: "accessory", fixed: { sets: 5, reps: R(5), rir: 3, rest: 90 } },
          { slug: "hanging-leg-raise", role: "core" },
        ],
      },
      {
        name: "Bench & Squat B — Heavy",
        focus: "A bench pyramid, heavier squat ramps, dumbbell pressing",
        items: [
          { slug: "barbell-bench-press", role: "main", custom: sheiko.benchB, notes: "Up to a heavy double or triple, then back down." },
          { slug: "dumbbell-bench-press", role: "secondary" },
          { slug: "back-squat", role: "main", custom: sheiko.squatB },
          { slug: "good-morning", role: "accessory", fixed: { sets: 5, reps: R(5), rir: 3, rest: 90 } },
        ],
      },
    ],
  },
  {
    slug: "conjugate",
    name: "Conjugate",
    basedOn: "Louie Simmons's conjugate method at Westside Barbell",
    tagline: "Two heavy days, two fast days, a new top lift every week.",
    description:
      "The Westside Barbell template Louie Simmons made famous. Monday and Wednesday are heavy: work up to one heavy single on a lift that changes every week (box squat, deadlift, good morning; bench press, close-grip bench and floor press), then four or five hard accessory exercises for the muscles that fail first. Friday and Saturday are fast: many short sets of box squats and bench presses at half to 60% of your estimated max, every rep as quick as you can move it, in three-week waves. There are no easy weeks. The rotation keeps the heavy days fresh and the waves reset the speed work.",
    goal: "get_stronger",
    difficulty: "advanced",
    durationWeeks: 12,
    defaultWeekdays: [1, 3, 5, 6],
    equipment: ["barbell", "bench", "machine", "cable", "dumbbell", "kettlebell", "pullup_bar"],
    location: "commercial_gym",
    accent: "#C9A0DC",
    status: "published",
    scheme: conjugateScheme,
    weekName: (w) => {
      const n = Math.ceil(w / 3);
      const c = (w - 1) % 3;
      const notes = ["Heavy days: box squat and bench press. Speed squats 12 × 2 at 50%.", "Heavy days: deadlift and close-grip bench. Speed squats 10 × 2 at 55%.", "Heavy days: good morning and floor press. Speed squats 8 × 2 at 60%."][c];
      return { name: `Wave ${n}`, notes };
    },
    days: conjugateDays(1),
    daysForWeek: conjugateDays,
  },
  {
    slug: "push-pull-legs",
    name: "Push Pull Legs",
    basedOn: "the push, pull, legs split Hunter Labrada describes",
    tagline: "Six days a week, every muscle twice, two versions of every day.",
    description:
      "A split many IFBB pros run in the off-season: push, pull, legs, repeat, with each day in two versions so the week covers every angle. Hunter Labrada describes his as push A, pull A, legs A, a day off, then push B, pull B, legs B. Compound lifts open each day for 6–10 reps, machines and cables finish it for 12–15, and effort climbs from three reps in reserve to one across seven weeks. Week 8 is easy. For lifters with a year or more of steady training who can recover from six days.",
    goal: "build_muscle",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 3, 4, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#7FA7D9",
    status: "published",
    scheme: pplScheme,
    weekName: (w) => (w === 8 ? EASY() : { name: w <= 4 ? "Build" : "Load", notes: w === 3 ? "One more set on the big lifts, one rep closer to failure everywhere." : w === 6 ? "One rep closer to failure again: the big lifts stop one short, the small ones go to the last clean rep." : undefined }),
    days: [
      { name: "Push A — Chest first", focus: "Chest, shoulders, triceps", items: [
        { slug: "barbell-bench-press", role: "main", notes: "Pause the first rep of each set on the chest." }, { slug: "incline-dumbbell-press", role: "secondary" },
        { slug: "seated-dumbbell-press", role: "secondary" }, { slug: "cable-lateral-raise", role: "accessory", technique: "myo_reps", techniqueConfig: { miniSets: 3, miniReps: 5, intraRestSec: 10 } },
        { slug: "overhead-triceps-extension", role: "accessory", ...SUPER("A") }, { slug: "triceps-pushdown", role: "accessory", ...SUPER("A") },
      ] },
      { name: "Pull A — Rows first", focus: "Back thickness, rear delts, biceps", items: [
        { slug: "barbell-row", role: "main" }, { slug: "lat-pulldown", role: "secondary" }, { slug: "chest-supported-row", role: "secondary" },
        { slug: "face-pull", role: "accessory" }, { slug: "barbell-curl", role: "accessory", ...SUPER("A") }, { slug: "hammer-curl", role: "accessory", ...SUPER("A") },
      ] },
      { name: "Legs A — Squat first", focus: "Quads, hamstrings, calves", items: [
        { slug: "back-squat", role: "main" }, { slug: "romanian-deadlift", role: "secondary", tempo: "3-0-1-0" }, { slug: "leg-press", role: "accessory" },
        { slug: "leg-extension", role: "accessory", technique: "drop_set", techniqueConfig: { drops: 1, dropPercent: 30 } }, { slug: "standing-calf-raise", role: "accessory" }, { slug: "hanging-leg-raise", role: "core" },
      ] },
      { name: "Push B — Shoulders first", focus: "Shoulders, upper chest, triceps", items: [
        { slug: "overhead-press", role: "main" }, { slug: "incline-barbell-bench-press", role: "secondary" }, { slug: "machine-chest-press", role: "secondary" },
        { slug: "cable-fly", role: "accessory" }, { slug: "lateral-raise", role: "accessory", technique: "drop_set", techniqueConfig: { drops: 2, dropPercent: 25 } }, { slug: "skull-crusher", role: "accessory" },
      ] },
      { name: "Pull B — Pull-ups first", focus: "Lats, upper back, biceps", items: [
        { slug: "pull-up", role: "main", notes: "Add load once you clear the top of the range." }, { slug: "seated-cable-row", role: "secondary" }, { slug: "dumbbell-row", role: "secondary" },
        { slug: "reverse-pec-deck", role: "accessory" }, { slug: "incline-dumbbell-curl", role: "accessory", ...SUPER("A") }, { slug: "preacher-curl", role: "accessory", ...SUPER("A") },
      ] },
      { name: "Legs B — Hamstrings first", focus: "Hamstrings, glutes, quads, calves", items: [
        { slug: "lying-leg-curl", role: "secondary" }, { slug: "hack-squat", role: "main" }, { slug: "bulgarian-split-squat", role: "accessory" },
        { slug: "hip-thrust", role: "secondary" }, { slug: "seated-calf-raise", role: "accessory" }, { slug: "cable-crunch", role: "core" },
      ] },
    ],
  },
  {
    slug: "olympia-split",
    name: "Body Part Split",
    basedOn: "Jay Cutler's split and Hany Rambod's FST-7",
    tagline: "One body part a day, finished with seven sets and short rests.",
    description:
      "Jay Cutler's one-muscle-a-day split: chest, arms, back, a day off, shoulders, legs, a day off. Heavy compound work first for 8–10 reps, then machines and cables, and every day ends the way Hany Rambod's FST-7 (built for Phil Heath) does: seven sets of 8–12 on one isolation exercise with only 40 seconds between sets, to pump the muscle full. Effort climbs over seven weeks and week 8 is easy. For experienced lifters who recover well and like long, focused workouts.",
    goal: "build_muscle",
    difficulty: "advanced",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 3, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#D55181",
    status: "published",
    scheme: olympiaScheme,
    weekName: (w) => (w === 8 ? EASY("Easy week: two sets per exercise, three on the finisher.") : { name: w <= 4 ? "Build" : "Load", notes: w === 5 ? "Every set now ends one rep short of failure." : undefined }),
    days: [
      { name: "Chest", focus: "Chest, then the seven-set finisher", items: [
        { slug: "incline-barbell-bench-press", role: "main" }, { slug: "dumbbell-bench-press", role: "secondary" }, { slug: "machine-chest-press", role: "secondary" },
        { slug: "pec-deck", role: "accessory", custom: fst7, notes: FST7_NOTE },
      ] },
      { name: "Arms", focus: "Triceps and biceps, two finishers", items: [
        { slug: "close-grip-bench-press", role: "main" }, { slug: "skull-crusher", role: "secondary" }, { slug: "triceps-pushdown", role: "accessory", custom: fst7, notes: FST7_NOTE },
        { slug: "barbell-curl", role: "secondary" }, { slug: "incline-dumbbell-curl", role: "secondary" }, { slug: "preacher-curl", role: "accessory", custom: fst7, notes: FST7_NOTE },
      ] },
      { name: "Back", focus: "Lats and upper back, then the finisher", items: [
        { slug: "barbell-row", role: "main" }, { slug: "lat-pulldown", role: "secondary" }, { slug: "chest-supported-row", role: "secondary" }, { slug: "dumbbell-row", role: "accessory" },
        { slug: "seated-cable-row", role: "accessory", custom: fst7, notes: FST7_NOTE },
      ] },
      { name: "Shoulders", focus: "Delts and traps, then the finisher", items: [
        { slug: "seated-dumbbell-press", role: "main" }, { slug: "machine-shoulder-press", role: "secondary" }, { slug: "reverse-pec-deck", role: "accessory" }, { slug: "barbell-shrug", role: "accessory" },
        { slug: "cable-lateral-raise", role: "accessory", custom: fst7, notes: FST7_NOTE },
      ] },
      { name: "Legs", focus: "Quads, hamstrings and calves, then the finisher", items: [
        { slug: "back-squat", role: "main" }, { slug: "leg-press", role: "secondary" }, { slug: "hack-squat", role: "secondary" }, { slug: "lying-leg-curl", role: "accessory" },
        { slug: "standing-calf-raise", role: "accessory" }, { slug: "leg-extension", role: "accessory", custom: fst7, notes: FST7_NOTE },
      ] },
    ],
  },
  {
    slug: "blood-and-guts",
    name: "One Hard Set",
    basedOn: "Dorian Yates's one-set training",
    tagline: "Warm up, then one all-out set. Four days a week.",
    description:
      "Dorian Yates's way: each muscle once a week, every exercise warmed up over one or two lighter sets and then taken through one working set to failure, with a spotter for a forced rep or two when you have one. Few sets, heavy loads, long rests and slow lowering. Chest and biceps on Monday, back on Tuesday, shoulders and triceps on Thursday, legs on Friday. Weeks 1 to 3 stop one rep short while you learn the pace, weeks 4 to 7 go all out, and week 8 is easy. For experienced lifters who can push a set to true failure safely.",
    goal: "build_muscle",
    difficulty: "advanced",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#E5736B",
    status: "published",
    scheme: bgScheme,
    weekName: (w) => (w === 8 ? EASY("Easy week: two moderate sets per exercise, nothing to failure.") : w <= 3 ? { name: "Build", notes: w === 1 ? "Warm up, then one hard set that stops a rep short. Learn how far you can go." : undefined } : { name: "All out", notes: w === 4 ? "From here the working set goes to failure. Slow on the way down, every rep." : undefined }),
    days: [
      { name: "Chest & Biceps", focus: "One set to failure per exercise", items: [
        BG("incline-barbell-bench-press", R(6, 8), true), BG("machine-chest-press", R(6, 10)), BG("incline-dumbbell-fly", R(8, 10)), BG("cable-fly", R(10, 12)),
        BG("incline-dumbbell-curl", R(8, 10), true), BG("barbell-curl", R(6, 10)), BG("preacher-curl", R(6, 10)), BG("cable-crunch", R(15, 20)),
      ] },
      { name: "Back", focus: "One set to failure per exercise", items: [
        BG("lat-pulldown", R(10, 12), true), BG("barbell-row", R(8, 10)), BG("dumbbell-row", R(10, 12)), BG("seated-cable-row", R(10, 12)),
        BG("reverse-pec-deck", R(10, 12)), BG("back-extension", R(10, 12)), BG("deadlift", R(8, 10), true),
      ] },
      { name: "Shoulders & Triceps", focus: "One set to failure per exercise", items: [
        BG("machine-shoulder-press", R(8, 12), true), BG("lateral-raise", R(8, 12)), BG("cable-lateral-raise", R(10, 12)), BG("barbell-shrug", R(10, 12)),
        BG("triceps-pushdown", R(8, 12), true), BG("skull-crusher", R(8, 12)), BG("hanging-leg-raise", R(15, 20)),
      ] },
      { name: "Legs", focus: "One set to failure per exercise", items: [
        BG("leg-extension", R(10, 15), true), BG("leg-press", R(10, 12)), BG("hack-squat", R(10, 12)), BG("lying-leg-curl", R(10, 12), true),
        BG("romanian-deadlift", R(8, 10)), BG("standing-calf-raise", R(8, 10), true), BG("seated-calf-raise", R(8, 10)),
      ] },
    ],
  },
  {
    slug: "strongman-base",
    name: "Strongman Base",
    basedOn: "strongman programming as coaches like Matt Mills write it",
    tagline: "Squat, press and pull days, then a day of carrying, loading and pressing the log.",
    description:
      "The four-day week strongman coaches like Matt Mills write for competitors who train in a normal gym most of the week: a squat day, an overhead day, a deadlift and back day, and an events day with the log, the yoke, farmer's handles, a sandbag and stones. Events rotate between moderate, heavy and fast weeks so the yoke is never heavy two weeks running. Strength work runs in three blocks with easy weeks at 4 and 8, and week 12 tests the lifts. You need a gym with strongman gear for the events day.",
    goal: "athletic",
    difficulty: "intermediate",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 4, 6],
    equipment: ["barbell", "strongman", "bench", "dumbbell", "machine", "pullup_bar", "cable"],
    location: "commercial_gym",
    accent: "#8FD3C8",
    status: "published",
    scheme: strongmanScheme,
    weekName: (w) =>
      w === 4 || w === 8
        ? EASY("Easy week: lighter sets, moderate events, nothing heavy.")
        : w === 12
          ? { name: "Test", notes: "Work up to a heavy double or triple on the main lifts. Events moderate." }
          : w <= 3
            ? { name: "Build", notes: w === 1 ? "Fives on the main lifts. Learn the events light: stones to a low platform, short carries." : undefined }
            : w <= 7
              ? { name: "Load", notes: w === 5 ? "Fours on the main lifts, heavier events." : undefined }
              : { name: "Peak", notes: w === 9 ? "Heavy top sets with back-off work. Pick up the pace on the carries." : undefined },
    days: [
      { name: "Squat — Legs", focus: "Front squat, paused back squat, single-leg work", items: [
        { slug: "front-squat", role: "main" }, { slug: "back-squat", role: "secondary", tempo: "2-2-X-0", notes: "Pause two seconds in the bottom of every rep." },
        { slug: "bulgarian-split-squat", role: "accessory" }, { slug: "leg-curl", role: "accessory" },
        { slug: "plank", role: "core", fixed: { sets: 3, reps: R(1), rir: 2, rest: 60, durationSec: 60 }, technique: "isometric", techniqueConfig: { holdSec: 60 } },
      ] },
      { name: "Press — Overhead", focus: "Strict press, pull-ups, shoulders and arms", items: [
        { slug: "overhead-press", role: "main" }, { slug: "pull-up", role: "secondary" }, { slug: "seated-dumbbell-press", role: "accessory" },
        { slug: "face-pull", role: "accessory", ...SUPER("A") }, { slug: "barbell-curl", role: "accessory", ...SUPER("A") }, { slug: "triceps-pushdown", role: "accessory" },
      ] },
      { name: "Pull — Deadlift & Back", focus: "Deadlift, deficit pulls, rows and back extensions", items: [
        { slug: "deadlift", role: "main" }, { slug: "deficit-deadlift", role: "secondary" }, { slug: "barbell-row", role: "accessory" },
        { slug: "lat-pulldown", role: "accessory" }, { slug: "back-extension", role: "core" },
      ] },
      { name: "Events — Carry & Load", focus: "Log, yoke, farmer's carry, sandbag, stones", items: [
        { slug: "log-press", role: "main", custom: logSets, notes: "Clean the log once, then press every rep from the chest." },
        { slug: "yoke-walk", role: "accessory", fixed: { sets: 3, reps: R(1), rir: 2, rest: 150, distanceM: 15 }, notes: "Short, quick steps. Heavy one week, fast the next." },
        { slug: "farmers-carry", role: "accessory", fixed: { sets: 3, reps: R(1), rir: 2, rest: 120, distanceM: 20 } },
        { slug: "atlas-stone", role: "secondary", custom: stoneSets, notes: "Over a bar or onto a platform. Lap it, then drive the hips through." },
        { slug: "sandbag-carry", role: "accessory", fixed: { sets: 2, reps: R(1), rir: 2, rest: 120, distanceM: 30 } },
      ] },
    ],
  },
  {
    slug: "contest-cut",
    name: "Contest Cut",
    tagline: "Keep the lifts heavy while you diet. Finish with ten minutes of hard breathing.",
    description:
      "How bodybuilders train through a cut: the same heavy compound lifts and honest sets as the off-season, a little less of the small stuff, and a short conditioning finisher instead of long cardio. Upper and lower days twice a week. The main lifts keep full rests to protect strength; accessory rests are short so a workout fits in an hour. Pair it with a modest calorie deficit and about 2 g of protein per kg of bodyweight. Week 8 is easy.",
    goal: "lose_fat",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#9BC5A5",
    status: "published",
    scheme: cutScheme,
    weekName: (w) => (w === 8 ? EASY() : { name: w <= 4 ? "Build" : "Load", notes: w === 5 ? "Six intervals on the finisher now, and the small lifts one rep closer to failure." : undefined }),
    days: [
      { name: "Upper A — Chest & Back", focus: "Bench, rows, then a rowing finisher", items: [
        { slug: "barbell-bench-press", role: "main" }, { slug: "chest-supported-row", role: "secondary" }, { slug: "incline-dumbbell-press", role: "secondary" },
        { slug: "lat-pulldown", role: "accessory" }, { slug: "lateral-raise", role: "accessory", ...SUPER("A") }, { slug: "triceps-pushdown", role: "accessory", ...SUPER("A") },
        { slug: "rowing-machine", role: "conditioning", notes: "Intervals: 30 seconds hard, 60 seconds easy." },
      ] },
      { name: "Lower A — Squat", focus: "Squat and hinge, then bike intervals", items: [
        { slug: "back-squat", role: "main" }, { slug: "romanian-deadlift", role: "secondary" }, { slug: "leg-press", role: "accessory" },
        { slug: "leg-curl", role: "accessory" }, { slug: "standing-calf-raise", role: "accessory" }, { slug: "assault-bike", role: "conditioning", notes: "Intervals: 30 seconds hard, 60 seconds easy." },
      ] },
      { name: "Upper B — Shoulders & Arms", focus: "Press, pull-ups, arms, then a rowing finisher", items: [
        { slug: "overhead-press", role: "main" }, { slug: "pull-up", role: "secondary" }, { slug: "machine-chest-press", role: "accessory" },
        { slug: "face-pull", role: "accessory" }, { slug: "barbell-curl", role: "accessory", ...SUPER("A") }, { slug: "skull-crusher", role: "accessory", ...SUPER("A") },
        { slug: "rowing-machine", role: "conditioning", notes: "Intervals: 30 seconds hard, 60 seconds easy." },
      ] },
      { name: "Lower B — Deadlift", focus: "Deadlift and single-leg work, then bike intervals", items: [
        { slug: "deadlift", role: "main" }, { slug: "hack-squat", role: "secondary" }, { slug: "bulgarian-split-squat", role: "accessory" },
        { slug: "lying-leg-curl", role: "accessory" }, { slug: "cable-crunch", role: "core" }, { slug: "assault-bike", role: "conditioning", notes: "Intervals: 30 seconds hard, 60 seconds easy." },
      ] },
    ],
  },
  {
    slug: "power-and-size",
    name: "Power and Size",
    basedOn: "Layne Norton's PHAT",
    tagline: "Two heavy days and three high-rep days. Every muscle twice a week.",
    description:
      "Modelled on Layne Norton's PHAT (Power Hypertrophy Adaptive Training), as he publishes it. Monday and Tuesday are heavy: rows, a press and squats for sets of three to five with long rests, then assistance work for six to ten. Thursday to Saturday train back and shoulders, legs, then chest and arms for eight to twenty reps with short rests, each opening with six fast triples on that week's heavy lift. The volume is his: about twenty sets a week for back and legs. No set goes to failure in the first three weeks; after that the last set of each exercise on the high-rep days does. The heavy lifts change every three weeks, and week 12 is a deload at about two thirds of your usual weights.",
    goal: "build_muscle",
    difficulty: "advanced",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 4, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#E07A5F",
    status: "published",
    scheme: customOnlyScheme,
    weekName: (w) => {
      if (w === PHAT_DELOAD) return EASY("Deload: the same sets and reps at about two thirds of your usual weights.");
      if (w === 1) return { name: "Adapt", notes: "Nothing to failure for three weeks. If you're very sore, leave out the last exercise of each day until it eases." };
      if (w <= 3) return { name: "Adapt" };
      const block = phatBlock(w) === 0 ? "back squats and dumbbell bench press" : "front squats and barbell bench press";
      if (w === 4) return { name: "Build", notes: `New heavy lifts for three weeks: ${block}. The last set of each high-rep exercise now goes to failure.` };
      return { name: "Build", notes: (w - 1) % 3 === 0 ? `New heavy lifts for three weeks: ${block}.` : undefined };
    },
    days: phatDays(1),
    daysForWeek: phatDays,
  },
  {
    slug: "upper-lower-push-pull",
    name: "Upper Lower Push Pull",
    basedOn: "Eric Helms's Muscle and Strength Pyramid: Training",
    tagline: "Strength first in the week, then a lower, a push and a pull day.",
    description:
      "Modelled on the intermediate bodybuilding program in Eric Helms's Muscle and Strength Pyramid: Training. Monday and Tuesday are lower and upper strength days, with squats, deadlifts, bench press and rows for sets of three to six. Thursday to Saturday are a lower day, a push day and a pull day for six to fifteen reps. The first set of each exercise stops two reps short of failure and sets the weight for the rest, and the weight goes up once that first set reaches the top of its range. That puts most muscles at ten to twenty hard sets a week. Week 10 is a deload: fewer sets, the same weights.",
    goal: "build_muscle",
    difficulty: "intermediate",
    durationWeeks: 10,
    defaultWeekdays: [1, 2, 4, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#81B29A",
    status: "published",
    scheme: customOnlyScheme,
    weekName: (w) =>
      w === PYRAMID_DELOAD
        ? EASY("Deload: about 40% fewer sets, same weights and effort. Recover, then start the next block.")
        : { name: "Build", notes: w === 1 ? "Pick weights you can lift for the middle of each range with two reps to spare on the first set." : undefined },
    days: [
      { name: "Lower — Strength", focus: "Squat, deadlift, split squats, leg curls, calves", items: [
        { slug: "back-squat", role: "main", custom: pyramid(4, R(3, 5), 180, 3), notes: PYRAMID_NOTE },
        { slug: "deadlift", role: "main", custom: pyramid(4, R(3, 5), 180, 2) },
        { slug: "bulgarian-split-squat", role: "secondary", custom: pyramid(3, R(6, 8), 120) },
        { slug: "leg-curl", role: "accessory", custom: pyramid(3, R(6, 8), 120) },
        { slug: "standing-calf-raise", role: "accessory", custom: pyramid(5, R(6, 8), 90) },
      ] },
      { name: "Upper — Strength", focus: "Bench, rows, overhead press, pull-ups, arms", items: [
        { slug: "barbell-bench-press", role: "main", custom: pyramid(4, R(3, 5), 180, 3), notes: PYRAMID_NOTE },
        { slug: "barbell-row", role: "main", custom: pyramid(4, R(4, 6), 180, 2) },
        { slug: "overhead-press", role: "secondary", custom: pyramid(3, R(5, 7), 150, 1) },
        { slug: "pull-up", role: "secondary", custom: pyramid(3, R(6, 8), 150), notes: "Use a band or add weight to stay in the range." },
        { slug: "skull-crusher", role: "accessory", custom: pyramid(3, R(8, 12), 90) },
        { slug: "barbell-curl", role: "accessory", custom: pyramid(3, R(8, 12), 90) },
      ] },
      { name: "Lower — Volume", focus: "Hip thrusts, leg press, leg extensions and curls, calves", items: [
        { slug: "hip-thrust", role: "main", custom: pyramid(3, R(6, 8), 150, 2), notes: PYRAMID_NOTE },
        { slug: "leg-press", role: "secondary", custom: pyramid(3, R(6, 8), 150, 1) },
        { slug: "leg-extension", role: "accessory", custom: pyramid(3, R(8, 12), 90) },
        { slug: "lying-leg-curl", role: "accessory", custom: pyramid(3, R(8, 12), 90) },
        { slug: "seated-calf-raise", role: "accessory", custom: pyramid(5, R(12, 15), 90) },
      ] },
      { name: "Push", focus: "Shoulder press, dumbbell bench, dips, flyes", items: [
        { slug: "seated-dumbbell-press", role: "main", custom: pyramid(3, R(6, 8), 150, 2), notes: PYRAMID_NOTE },
        { slug: "dumbbell-bench-press", role: "secondary", custom: pyramid(3, R(6, 8), 150, 1) },
        { slug: "dip", role: "secondary", custom: pyramid(3, R(8, 12), 120) },
        { slug: "cable-fly", role: "accessory", custom: pyramid(3, R(12, 15), 90) },
      ] },
      { name: "Pull", focus: "Rows, pulldowns, back extensions, face pulls", items: [
        { slug: "dumbbell-row", role: "main", custom: pyramid(3, R(6, 8), 150), notes: PYRAMID_NOTE },
        { slug: "lat-pulldown", role: "secondary", custom: pyramid(3, R(6, 8), 150) },
        { slug: "back-extension", role: "accessory", custom: pyramid(3, R(8, 12), 90), notes: "Hold a plate once bodyweight is easy." },
        { slug: "face-pull", role: "accessory", custom: pyramid(2, R(12, 15), 90) },
      ] },
    ],
  },
  {
    slug: "volume-ramp",
    name: "Six-Day Volume Ramp",
    basedOn: "Mike Israetel's volume landmarks (Renaissance Periodization)",
    tagline: "Every muscle three times a week, a few more sets each week, then a deload.",
    description:
      "Modelled on the volume landmarks Mike Israetel teaches at Renaissance Periodization. Each muscle starts at the least work that still makes it grow, gains sets every week for five weeks up to about the most it can recover from, then drops to maintenance for a deload week. The weekly sets per muscle come from RP's own tables: chest climbs from 6 to 16, back from 10 to 20, side delts from 8 to 24. Effort rises with the sets, from three reps in reserve in week 1 to the last clean rep in week 5. Upper and lower days alternate Monday to Saturday, so every muscle trains three times a week in short sessions. Two six-week blocks.",
    goal: "build_muscle",
    difficulty: "advanced",
    durationWeeks: 12,
    defaultWeekdays: [1, 2, 3, 4, 5, 6],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#9C89B8",
    status: "published",
    scheme: customOnlyScheme,
    weekName: (w) => {
      const k = rpWeek(w);
      if (k === 6) return EASY("Deload: maintenance sets, nothing hard. The next block starts back at the low sets.");
      const notes = [
        "Few sets, three reps in reserve. It should feel too easy; that is the point.",
        "A few more sets for every muscle, two reps in reserve.",
        "More sets again, still two in reserve.",
        "More sets, one rep in reserve.",
        "The most sets of the block, to the last clean rep. Squats and bench stop one short.",
      ][k - 1];
      return { name: `Block ${Math.ceil(w / 6)}`, notes };
    },
    days: RP_DAYS,
  },
  {
    slug: "glute-focus",
    name: "Glute Focus",
    basedOn: "Bret Contreras's five-day glute split",
    tagline: "Glutes three times a week, the upper body twice.",
    description:
      "Modelled on the five-day split Bret Contreras sets out for lifters who want the glutes to grow most. Monday is all glutes: hip thrusts, kickbacks, back extensions and two kinds of hip abduction. Wednesday is quads and glutes with squats, leg press and lunges, Friday hamstrings and glutes with deadlifts and curls. Tuesday trains chest, shoulders and triceps and Thursday back, rear delts and biceps. Sets and reps are his. Note that every muscle but the glutes trains once a week here; studies favour twice a week for most muscles. Effort climbs from two reps in reserve to one across seven weeks, and week 8 is easy.",
    goal: "build_muscle",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 3, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"],
    location: "commercial_gym",
    accent: "#F2A7C0",
    status: "published",
    scheme: customOnlyScheme,
    weekName: (w) => (w === 8 ? EASY("Easy week: one set fewer per exercise, nothing hard.") : { name: w <= 3 ? "Build" : "Load", notes: w === 1 ? "Two reps in reserve on every set while you learn the weights." : w === 4 ? "One rep closer to failure on every set from here." : undefined }),
    days: [
      { name: "Glutes", focus: "Hip thrusts, kickbacks, back extensions, abduction", items: [
        { slug: "hip-thrust", role: "main", custom: glute(3, R(8, 12), 120, 2) },
        { slug: "glute-kickback", role: "accessory", custom: glute(3, R(10, 15), 90), notes: "A kickback machine works too." },
        { slug: "back-extension", role: "accessory", custom: glute(3, R(20, 30), 90), notes: "Bodyweight. Round the upper back slightly and squeeze the glutes to lift." },
        { slug: "cable-hip-abduction", role: "accessory", custom: glute(3, R(10, 20), 60), notes: "Or band walks to the side." },
        { slug: "abductor-machine", role: "accessory", custom: glute(3, R(20, 30), 60) },
      ] },
      { name: "Push — Chest, shoulders, triceps", focus: "Incline press, overhead press, push-ups, raises, triceps", items: [
        { slug: "incline-barbell-bench-press", role: "main", custom: glute(3, R(6, 8), 150, 2) },
        { slug: "overhead-press", role: "secondary", custom: glute(3, R(8, 12), 120, 1) },
        { slug: "push-up", role: "accessory", custom: glute(3, R(5, 25), 90, 0, "amrap"), notes: "As many clean reps as you can, every set." },
        { slug: "lateral-raise", role: "accessory", custom: glute(3, R(10, 12), 60) },
        { slug: "triceps-pushdown", role: "accessory", custom: glute(3, R(10, 12), 60), notes: "Rope or V-bar." },
      ] },
      { name: "Quads & Glutes", focus: "Squat, leg press, lunges, leg extensions, abs", items: [
        { slug: "back-squat", role: "main", custom: glute(3, R(6, 8), 180, 2) },
        { slug: "leg-press", role: "secondary", custom: glute(3, R(10, 12), 120, 1) },
        { slug: "walking-lunge", role: "accessory", custom: glute(3, R(8, 12), 90), notes: "Dumbbells. Reps per leg." },
        { slug: "leg-extension", role: "accessory", custom: glute(3, R(10, 20), 90) },
        { slug: "crunch", role: "core", custom: glute(2, R(20), 60) },
        { slug: "side-crunch", role: "core", custom: glute(2, R(20), 60), notes: "Twenty each side." },
        { slug: "hanging-leg-raise", role: "core", custom: glute(2, R(10), 60) },
      ] },
      { name: "Pull — Back, rear delts, biceps", focus: "Chin-ups, rows, rear delts, curls", items: [
        { slug: "chin-up", role: "main", custom: glute(3, R(6, 8), 150), notes: "Use a band, or add weight, to stay in the range." },
        { slug: "chest-supported-row", role: "secondary", custom: glute(3, R(8, 12), 120) },
        { slug: "dumbbell-row", role: "accessory", custom: glute(3, R(10, 12), 90) },
        { slug: "reverse-pec-deck", role: "accessory", custom: glute(3, R(10, 12), 60) },
        { slug: "dumbbell-curl", role: "accessory", custom: glute(3, R(10, 12), 60), notes: "Alternate arms." },
      ] },
      { name: "Hamstrings & Glutes", focus: "Deadlift, back extensions, leg curls, calves", items: [
        { slug: "deadlift", role: "main", custom: glute(3, R(6, 8), 180, 2), notes: "Romanian deadlifts work too." },
        { slug: "back-extension", role: "secondary", custom: glute(3, R(10, 12), 90), notes: "Hold a plate. One leg at a time once that gets easy." },
        { slug: "stability-ball-leg-curl", role: "accessory", custom: glute(3, R(8, 12), 90) },
        { slug: "lying-leg-curl", role: "accessory", custom: glute(3, R(10, 20), 90) },
        { slug: "standing-calf-raise", role: "accessory", custom: glute(2, R(10), 60) },
        { slug: "seated-calf-raise", role: "accessory", custom: glute(2, R(20), 60) },
      ] },
    ],
  },
  {
    slug: "beginner-split",
    name: "Beginner Split",
    basedOn: "Evangelista and colleagues, 2021 (CC BY 4.0)",
    tagline: "Two workouts, each twice a week. Every set to the last rep you can do.",
    description:
      "The program from a 2021 study by Evangelista and colleagues (Einstein, São Paulo; used under CC BY 4.0), in which untrained men gained muscle and strength in eight weeks. Day A trains chest, shoulders and triceps; day B back, biceps and legs. Each is done twice a week, Monday and Thursday, Tuesday and Friday. Every exercise is four sets of eight to twelve, except squats and leg curls at eight sets, all taken to the last rep you can do with one minute's rest. That is sixteen sets per muscle a week. The study kept the rests short; most studies find longer rests a little better.",
    goal: "build_muscle",
    difficulty: "beginner",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench"],
    location: "commercial_gym",
    accent: "#F4D35E",
    status: "published",
    scheme: evangelistaScheme,
    weekName: (w) => ({ name: w <= 4 ? "Learn" : "Build", notes: w === 1 ? "One warm-up set at about half your working weight, then every set to the last clean rep." : undefined }),
    days: [EVANGELISTA_A, EVANGELISTA_B, EVANGELISTA_A, EVANGELISTA_B],
  },
  {
    slug: "upper-lower-strength",
    name: "Upper Lower Strength",
    basedOn: "Johnsen and van den Tillaar, 2021 (CC BY 4.0)",
    tagline: "Bench and squat twice a week, a little heavier every week.",
    description:
      "The program from a 2021 study by Johnsen and van den Tillaar (PeerJ; used under CC BY 4.0), in which trained men added about 13 kg to the squat and 8 kg to the bench in eight weeks. Two upper days open with the bench press and two lower days with the squat: six sets on the first day, five on the second. The loads climb from about 70% of your estimated max for sets of five to seven in week 1 to 90% for doubles in week 8. The rest of each day is three sets of eight to twelve, two reps short of failure. The study gave weekly ranges; DATUM spreads each week's range as a ramp across the sets.",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 8,
    defaultWeekdays: [1, 2, 4, 5],
    equipment: ["barbell", "dumbbell", "cable", "machine", "bench"],
    location: "commercial_gym",
    accent: "#5DA9E9",
    status: "published",
    scheme: johnsenScheme,
    weekName: (w) => ({ name: w <= 4 ? "Volume" : "Heavy", notes: w === 1 ? "Sets of five to ten at moderate weights." : w === 5 ? "Fewer reps, heavier weights. Week 8 reaches doubles near your max." : undefined }),
    days: [
      { name: "Upper A — Bench", focus: "Bench press, rows, overhead press, curls", items: [
        { slug: "barbell-bench-press", role: "main", custom: johnsenSets("bench", 6), notes: JOHNSEN_NOTE },
        { slug: "barbell-row", role: "secondary" },
        { slug: "dumbbell-row", role: "accessory" },
        { slug: "overhead-press", role: "secondary" },
        { slug: "dumbbell-curl", role: "accessory" },
        { slug: "face-pull", role: "accessory" },
      ] },
      { name: "Lower A — Squat", focus: "Squat, stiff-leg deadlift, lunges, leg extensions", items: [
        { slug: "back-squat", role: "main", custom: johnsenSets("squat", 6), notes: JOHNSEN_NOTE },
        { slug: "stiff-leg-deadlift", role: "secondary" },
        { slug: "walking-lunge", role: "accessory" },
        { slug: "leg-extension", role: "accessory" },
      ] },
      { name: "Upper B — Bench", focus: "Bench press, pulldowns, cable rows, raises, triceps", items: [
        { slug: "barbell-bench-press", role: "main", custom: johnsenSets("bench", 5), notes: JOHNSEN_NOTE },
        { slug: "lat-pulldown", role: "secondary" },
        { slug: "seated-cable-row", role: "secondary" },
        { slug: "lateral-raise", role: "accessory" },
        { slug: "triceps-pushdown", role: "accessory" },
        { slug: "face-pull", role: "accessory" },
      ] },
      { name: "Lower B — Squat", focus: "Squat, leg press, leg curls, calves", items: [
        { slug: "back-squat", role: "main", custom: johnsenSets("squat", 5), notes: JOHNSEN_NOTE },
        { slug: "leg-press", role: "secondary" },
        { slug: "leg-curl", role: "accessory" },
        { slug: "standing-calf-raise", role: "accessory" },
      ] },
    ],
  },
];

/** Starting loads (kg) for the demo athlete's first exposure to each lift. Percent sets scale from these. */
export const DEMO_START_KG: Record<string, number> = {
  "overhead-press": 55,
  "barbell-bench-press": 92.5,
  "back-squat": 120,
  deadlift: 150,
  "lat-pulldown": 65,
  "face-pull": 22.5,
  "dumbbell-row": 32,
  "hammer-curl": 16,
  "cable-crunch": 40,
  "incline-dumbbell-press": 30,
  "barbell-row": 80,
  "romanian-deadlift": 100,
  "leg-press": 200,
  "leg-curl": 50,
  "standing-calf-raise": 80,
  "pull-up": 0,
  "incline-barbell-bench-press": 75,
  "seated-cable-row": 70,
  "incline-dumbbell-curl": 12,
  "bulgarian-split-squat": 24,
  "hip-thrust": 120,
  "leg-extension": 60,
  "triceps-pushdown": 27.5,
  "lateral-raise": 10,
  "cable-fly": 15,
};
