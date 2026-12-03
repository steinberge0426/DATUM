/**
 * Progression engine — effort-aware double progression.
 *
 * Pure and configurable: nothing here touches the database or the UI. The workout
 * service feeds it the prescription, the user's last exposure(s) to the exercise and
 * their preferences; it returns a recommendation plus a human-readable reason.
 *
 * Rules (in order):
 *  1. No history                       -> "start": suggest from e1RM if known, else ask the user to find a load.
 *  2. Stalled for N exposures          -> "deload": drop load by deloadPercent.
 *  3. Missed the bottom of the range   -> "decrease" (badly missed) or "hold".
 *  4. Hit the top of the range on every
 *     working set at/under target effort -> "increase" by one increment (two if it was very easy and style allows).
 *  5. Hit the top but effort overshot   -> "hold" and consolidate.
 *  6. Inside the range                  -> "reps": same load, add a rep.
 */
import { estimateOneRm, repsInCapacity, weightForReps, type OneRmFormula } from "./one-rm";
import { fromKg, roundDisplayWeight, toKg, type UnitSystem } from "./units";

export type ProgressionStyle = "conservative" | "standard" | "aggressive";

export type PerformedSet = {
  weightKg: number | null;
  reps: number | null;
  rir?: number | null;
  rpe?: number | null;
  completed: boolean;
  setType?: string;
  /** Measured work (timed holds, carries, machine intervals), shown as "previous" but never judged. */
  durationSec?: number | null;
  distanceM?: number | null;
  calories?: number | null;
  /** Prescribed effort for the set. Sets prescribed at RIR >= 4 are "light" (deload) work. */
  targetRir?: number | null;
  /** The rep range the set was performed under. Success is judged against it, not today's range. */
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
};

export type Exposure = {
  date: number; // ms
  sets: PerformedSet[];
};

export type Prescription = {
  repsMin: number;
  repsMax: number;
  targetRir?: number | null;
  sets: number;
};

export type ProgressionConfig = {
  units: UnitSystem;
  /** Load jump in the user's display unit (e.g. 5 lb, 2.5 kg). */
  increment: number;
  style: ProgressionStyle;
  formula: OneRmFormula;
  /** Exposures without e1RM improvement (with a missed set) before a deload is suggested. */
  stallExposures: number;
  deloadPercent: number;
};

export const DEFAULT_PROGRESSION: Omit<ProgressionConfig, "units" | "increment"> = {
  style: "standard",
  formula: "epley",
  stallExposures: 3,
  deloadPercent: 10,
};

export type ProgressionAction = "start" | "increase" | "hold" | "reps" | "decrease" | "deload" | "light";

/**
 * Exposures per lift the engine is given (most recent first). Deep enough that a three-week rep
 * rotation with an easy week between cycles (8s, 6s, 3s, easy, 8s ...) still reaches the last
 * session prescribed today's rep target.
 */
export const HISTORY_DEPTH = 6;

/** Deload / light days: prescribed effort this far from failure. */
export const LIGHT_RIR = 4;

export function isLightExposure(e: Exposure): boolean {
  const w = workingSets(e.sets);
  return w.length > 0 && w.every((s) => (s.targetRir ?? 0) >= LIGHT_RIR);
}

export type Recommendation = {
  action: ProgressionAction;
  /** Recommended load in kg (already rounded to a loadable plate step in the user's unit). */
  weightKg: number | null;
  reps: number;
  reason: string;
  /** Last time's top working set, for "Previous" display, with the date (ms) of the session it was done in. */
  previous: { weightKg: number | null; reps: number | null; rir: number | null; date: number } | null;
};

/** Set types that count as a working set: a set taken to failure is the hardest working set there is. */
const WORKING_TYPES = new Set(["working", "top", "backoff", "amrap", "failure", undefined]);

export function workingSets(sets: PerformedSet[]): PerformedSet[] {
  return sets.filter((s) => WORKING_TYPES.has(s.setType) && s.completed && (s.reps ?? 0) > 0);
}

/** Effort as RIR. Accepts RPE (10 - RPE) when RIR is absent. */
export function effortRir(s: PerformedSet): number | null {
  if (s.rir != null) return s.rir;
  if (s.rpe != null) return Math.max(0, 10 - s.rpe);
  return null;
}

/**
 * Round a kg load to the nearest loadable weight in the user's unit system.
 * The progression *increment* (e.g. 10 lb on squats) sets the size of a jump; loads are
 * rounded to the finest plate step (5 lb / 2.5 kg, or the increment if it is smaller),
 * so 135 + 10 lands on 145, not on a multiple of 10.
 */
export function roundToIncrement(kg: number, units: UnitSystem, increment: number): number {
  const display = fromKg(kg, units);
  const plateStep = units === "imperial" ? 5 : 2.5;
  const step = increment > 0 ? Math.min(increment, plateStep) : plateStep;
  const rounded = Math.round(display / step + 1e-9) * step;
  return toKg(roundDisplayWeight(rounded, units), units);
}

function topSet(sets: PerformedSet[], formula: OneRmFormula): PerformedSet | null {
  let best: PerformedSet | null = null;
  let bestE = -1;
  for (const s of sets) {
    const e = estimateOneRm(s.weightKg ?? 0, s.reps ?? 0, formula) ?? 0;
    if (e > bestE) {
      bestE = e;
      best = s;
    }
  }
  return best;
}

function exposureE1rm(e: Exposure, formula: OneRmFormula): number {
  return workingSets(e.sets).reduce(
    (m, s) => Math.max(m, estimateOneRm(s.weightKg ?? 0, s.reps ?? 0, formula) ?? 0),
    0,
  );
}

/**
 * Representative load from last time: the most common working weight (ties -> heaviest).
 * Returns the stored value itself: loads typed in pounds are not on a 0.01 kg grid, and
 * rounding 27.5 lb to 12.47 kg would make the next 5 lb jump land at 32.49 -> 30 lb.
 */
function workingLoad(sets: PerformedSet[]): number | null {
  const counts = new Map<number, { count: number; weightKg: number }>();
  for (const s of sets) {
    if (s.weightKg == null) continue;
    const k = Math.round(s.weightKg * 1000) / 1000;
    const cur = counts.get(k);
    if (cur) cur.count++;
    else counts.set(k, { count: 1, weightKg: s.weightKg });
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const { count, weightKg } of counts.values()) {
    if (count > bestCount || (count === bestCount && best != null && weightKg > best)) {
      best = weightKg;
      bestCount = count;
    }
  }
  return best;
}

/** The load the lifter actually used, cleaned of float noise only (never moved to a plate step). */
function sameLoad(kg: number, units: UnitSystem): number {
  return toKg(roundDisplayWeight(fromKg(kg, units), units), units);
}

/**
 * The exposures progression judges: light (deload) sessions say nothing about capacity, and a
 * session where the lift was skipped outright (no working set done) decides nothing either.
 */
export function judgedHistory(allHistory: Exposure[]): Exposure[] {
  return allHistory.filter((e) => !isLightExposure(e) && workingSets(e.sets).length > 0);
}

/** The working sets of an exposure that progression reads: the top sets when it has any, else all of them. */
function judgedSets(e: Exposure): PerformedSet[] {
  const allWorking = workingSets(e.sets);
  const tops = allWorking.filter((s) => s.setType === "top");
  return tops.length ? tops : allWorking;
}

/**
 * Last time's top working set from the latest judged exposure, for "Previous" displays on days the
 * engine does not judge (percentage ramps): the heaviest set, at equal load the one with more reps,
 * the same rule as the exercise log and the summary's lift deltas. On a ramp (47.5 × 5, 55 × 3,
 * 60 × 1) the lifter remembers the 60, not the set with the best estimate.
 */
export function previousTop(allHistory: Exposure[]): Recommendation["previous"] {
  const last = judgedHistory(allHistory)[0];
  if (!last) return null;
  let top: PerformedSet | null = null;
  for (const s of judgedSets(last)) {
    if (!top || (s.weightKg ?? 0) > (top.weightKg ?? 0) || ((s.weightKg ?? 0) === (top.weightKg ?? 0) && (s.reps ?? 0) > (top.reps ?? 0))) top = s;
  }
  return top ? { weightKg: top.weightKg, reps: top.reps, rir: effortRir(top), date: last.date } : null;
}

export function recommend(
  prescription: Prescription,
  allHistory: Exposure[], // most recent first
  config: ProgressionConfig,
  knownOneRmKg?: number | null,
): Recommendation {
  const { repsMin, repsMax } = prescription;
  const targetRir = prescription.targetRir ?? 2;
  const history = judgedHistory(allHistory);
  let last = history[0];
  // This session is prescribed light: back off from the last real working load, whatever its rep target.
  if (last && targetRir >= LIGHT_RIR) {
    const latestSets = judgedSets(last);
    const latestLoad = workingLoad(latestSets) ?? topSet(latestSets, config.formula)?.weightKg ?? null;
    if (latestLoad != null) {
      return {
        action: "light",
        weightKg: roundToIncrement(latestLoad * 0.85, config.units, config.increment),
        reps: repsMax,
        reason: "Deload. About 85% of your working weight, every rep crisp.",
        previous: previousTop([last]),
      };
    }
  }
  // Rotating rep schemes (3 x 8, 3 x 6, 4 x 3, repeat): when last time's target shares no rep count
  // with today's, the latest exposure that was prescribed today's target is the one to progress from.
  if (last && judgingRange(judgedSets(last), repsMin, repsMax).changed) {
    const same = history.find((e) => !judgingRange(judgedSets(e), repsMin, repsMax).changed);
    if (same) last = same;
  }
  // Top-set + back-off days progress from the top set; back-offs are derived from it.
  const allWorking = last ? workingSets(last.sets) : [];
  const tops = allWorking.filter((s) => s.setType === "top");
  const lastWorking = tops.length ? tops : allWorking;
  const top = topSet(lastWorking, config.formula);
  const previous = top && last ? { weightKg: top.weightKg, reps: top.reps, rir: effortRir(top), date: last.date } : null;

  // 1. No usable history
  if (!last || lastWorking.length === 0) {
    if (knownOneRmKg && knownOneRmKg > 0) {
      const reps = repsMax;
      const est = weightForReps(knownOneRmKg, reps + targetRir, config.formula);
      return {
        action: "start",
        weightKg: roundToIncrement(est, config.units, config.increment),
        reps,
        reason: `Estimated from your ${Math.round(fromKg(knownOneRmKg, config.units))} ${config.units === "imperial" ? "lb" : "kg"} e1RM, leaving ${targetRir} reps in reserve.`,
        previous,
      };
    }
    return {
      action: "start",
      weightKg: null,
      reps: repsMax,
      reason: `First time. Pick a load you can lift for ${repsMax} reps with about ${targetRir} left in the tank.`,
      previous,
    };
  }

  const load = workingLoad(lastWorking) ?? top?.weightKg ?? null;

  const loadAtLoad = lastWorking.filter((s) => s.weightKg != null && load != null && Math.abs(s.weightKg - load) < 0.001);
  const sample = loadAtLoad.length ? loadAtLoad : lastWorking;
  const prescribedSets = Math.max(1, prescription.sets);
  // "Complete" means every working set that was planned last time got done. Block changes
  // (3 sets -> 4 sets) must not read as a failure, so compare against last session's plan.
  const skippedLastTime = last.sets.some((s) => WORKING_TYPES.has(s.setType) && !s.completed && (!tops.length || s.setType === "top"));
  const completedEnough = !skippedLastTime;

  // Last time's sets are judged against the range they were prescribed. The same lift can
  // sit at 8-12 on one day and 10-15 on another: 26 x 8 on the 8-12 day is the bottom of
  // its range, not a miss of 10. Only when the two ranges overlap; a block change to a
  // disjoint range (3 x 5 -> 8-12) still compares against today's prescription.
  const { judgeMin, judgeMax, changed } = judgingRange(sample, repsMin, repsMax);

  // A new rep target that shares nothing with any recent session's (fives -> fours, fours -> top
  // triples): last time's reps are neither a miss nor a make of today's. Estimate today's load from
  // the capacity those sets showed (reps plus reps in reserve), as a first exposure would from the e1RM.
  if (changed && load != null) {
    const capacity = Math.max(...sample.map((s) => estimateOneRm(s.weightKg ?? 0, repsInCapacity(s.reps ?? 0, effortRir(s)), config.formula) ?? 0));
    if (capacity > 0) {
      const unit = config.units === "imperial" ? "lb" : "kg";
      const est = roundToIncrement(weightForReps(capacity, repsMax + targetRir, config.formula), config.units, config.increment);
      const was = judgeMin === judgeMax ? `${judgeMin}` : `${judgeMin}–${judgeMax}`;
      const now = repsMin === repsMax ? `${repsMax}` : `${repsMin}–${repsMax}`;
      return {
        action: "start",
        weightKg: est,
        reps: repsMax,
        reason: `New rep target: ${now} instead of ${was}. About ${roundDisplayWeight(fromKg(est, config.units), config.units)} ${unit} from last time's sets, leaving ${targetRir} in reserve.`,
        previous,
      };
    }
  }

  // 2. Stall detection: no e1RM improvement over N exposures and the latest missed reps.
  const n = config.stallExposures;
  if (history.length >= n && load != null) {
    const window = history.slice(0, n).map((e) => exposureE1rm(e, config.formula));
    const oldest = history[n - 1] ? exposureE1rm(history[n - 1], config.formula) : 0;
    const improved = window.slice(0, n - 1).some((v) => v > oldest * 1.005);
    const missedNow = sample.some((s) => (s.reps ?? 0) < judgeMin);
    if (!improved && missedNow) {
      const deloaded = load * (1 - config.deloadPercent / 100);
      return {
        action: "deload",
        weightKg: roundToIncrement(deloaded, config.units, config.increment),
        reps: repsMax,
        reason: `No progress in ${n} sessions. Drop ${config.deloadPercent}% and rebuild with clean reps.`,
        previous,
      };
    }
  }

  if (load == null) {
    return { action: "hold", weightKg: null, reps: repsMax, reason: "Repeat last session.", previous };
  }

  const minReps = Math.min(...sample.map((s) => s.reps ?? 0));
  const efforts = sample.map(effortRir).filter((x): x is number => x != null);
  const avgRir = efforts.length ? efforts.reduce((a, b) => a + b, 0) / efforts.length : null;
  const stepKg = toKg(config.increment, config.units);

  // 3. Missed the bottom of the range
  if (minReps < judgeMin || !completedEnough) {
    const badly = minReps <= judgeMin - 2;
    if (badly) {
      return {
        action: "decrease",
        weightKg: roundToIncrement(load - stepKg, config.units, config.increment),
        reps: repsMin,
        reason: `Reps fell to ${minReps} (target ${judgeMin}–${judgeMax}). Lighten slightly and own the range.`,
        previous,
      };
    }
    return {
      action: "hold",
      weightKg: sameLoad(load, config.units),
      reps: repsMin,
      reason: completedEnough
        ? `Just under ${judgeMin} reps last time. Same load, aim for ${repsMin}+ on every set.`
        : `Not every set was completed last time. Repeat the load and finish all ${prescribedSets} sets.`,
      previous,
    };
  }

  // 4/5. Hit the top of the range on every working set
  const allTop = sample.every((s) => (s.reps ?? 0) >= judgeMax);
  if (allTop) {
    const tolerance = config.style === "aggressive" ? 1 : config.style === "standard" ? 0.5 : 0;
    const effortOk = avgRir == null ? config.style !== "conservative" : avgRir >= targetRir - tolerance;
    if (effortOk) {
      const veryEasy = avgRir != null && avgRir >= targetRir + 2 && config.style !== "conservative";
      const jumps = veryEasy ? 2 : 1;
      const next = roundToIncrement(load + stepKg * jumps, config.units, config.increment);
      // Say what the load actually moves: from an off-grid start (27.5 lb + 5 -> 35) it is not the increment (S-22).
      const added = roundDisplayWeight(fromKg(next, config.units) - fromKg(load, config.units), config.units);
      const unit = config.units === "imperial" ? "lb" : "kg";
      return {
        action: "increase",
        weightKg: next,
        reps: repsMin === repsMax ? repsMax : repsMin,
        reason: veryEasy
          ? `All sets at ${repsMax} with reps to spare. Add ${added} ${unit}.`
          : `All sets hit ${repsMax}. Add ${added} ${unit}${repsMin === repsMax ? "" : ` and work back up from ${repsMin}`}.`,
        previous,
      };
    }
    return {
      action: "hold",
      weightKg: sameLoad(load, config.units),
      reps: repsMax,
      reason: `Top of the range, but harder than the ${targetRir} RIR target. Repeat and make it look easier.`,
      previous,
    };
  }

  // 6. Inside the range: add reps at the same load (clamped into today's range)
  const nextReps = Math.min(repsMax, Math.max(repsMin, minReps + 1));
  return {
    action: "reps",
    weightKg: sameLoad(load, config.units),
    reps: nextReps,
    reason: `Same load. Push every set to ${nextReps} reps before adding weight.`,
    previous,
  };
}

/**
 * The rep range last time's sets should be judged against: their own prescribed range when
 * every set carries one and it overlaps today's, otherwise today's prescription. `changed` is
 * set when last time's range is known and shares no rep count with today's (a block change).
 */
function judgingRange(sample: PerformedSet[], repsMin: number, repsMax: number): { judgeMin: number; judgeMax: number; changed: boolean } {
  const mins = sample.map((s) => s.targetRepsMin).filter((x): x is number => x != null && x > 0);
  const maxs = sample.map((s) => s.targetRepsMax).filter((x): x is number => x != null && x > 0);
  if (sample.length && mins.length === sample.length && maxs.length === sample.length) {
    const lm = Math.min(...mins);
    const lx = Math.max(...maxs);
    if (lm <= lx && lm <= repsMax && lx >= repsMin) return { judgeMin: lm, judgeMax: lx, changed: false };
    if (lm <= lx) return { judgeMin: lm, judgeMax: lx, changed: true };
  }
  return { judgeMin: repsMin, judgeMax: repsMax, changed: false };
}

/** Pick the configured increment for an exercise from the user's preferences. */
export function incrementFor(
  ex: { equipment: string; bodyRegion: string },
  prefs: { upperIncrement: number; lowerIncrement: number; accessoryIncrement: number },
): number {
  if (ex.equipment === "barbell" || ex.equipment === "smith_machine") {
    return ex.bodyRegion === "lower" ? prefs.lowerIncrement : prefs.upperIncrement;
  }
  return prefs.accessoryIncrement;
}

export function defaultProgressionPrefs(units: UnitSystem) {
  return units === "imperial"
    ? { upperIncrement: 5, lowerIncrement: 10, accessoryIncrement: 5, style: "standard" as const }
    : { upperIncrement: 2.5, lowerIncrement: 5, accessoryIncrement: 2, style: "standard" as const };
}

/**
 * Percentage-based prescriptions (wave programs): loads come from the estimated 1RM.
 * Returns a recommendation for the heaviest prescribed set, or "start" guidance when
 * there is no e1RM yet. Returns null when the prescription has no percentages.
 */
export function percentRecommendation(
  sets: { setType: string; targetPercent1rm: number | null; targetRepsMin: number | null; targetRepsMax: number | null }[],
  e1rmKg: number | null | undefined,
  config: Pick<ProgressionConfig, "units" | "increment">,
  /** The lift's recent exposures (most recent first), so "Previous" is shown on percentage days too. */
  history: Exposure[] = [],
): Recommendation | null {
  const pct = sets.filter((s) => s.setType !== "warmup" && s.targetPercent1rm != null);
  if (!pct.length) return null;
  const top = pct.reduce((a, b) => ((b.targetPercent1rm ?? 0) > (a.targetPercent1rm ?? 0) ? b : a));
  const reps = top.targetRepsMin ?? top.targetRepsMax ?? 5;
  const unit = config.units === "imperial" ? "lb" : "kg";
  const previous = previousTop(history);
  if (!e1rmKg) {
    return {
      action: "start",
      weightKg: null,
      reps,
      reason: `Percentages need an estimated max. Work up to a heavy set of ${reps} and DATUM sets the next wave from it.`,
      previous,
    };
  }
  return {
    action: "hold",
    weightKg: roundToIncrement((e1rmKg * (top.targetPercent1rm ?? 0)) / 100, config.units, config.increment),
    reps,
    reason: `Top set at ${top.targetPercent1rm}% of your ${Math.round(fromKg(e1rmKg, config.units))} ${unit} estimated max.`,
    previous,
  };
}
