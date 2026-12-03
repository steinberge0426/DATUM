/**
 * QA helper: walks a lifter through one shipped program day by day under the simulated clock,
 * accepting every recommendation, and checks every screen against an independent oracle built
 * from the authored template (scripts/seed-data/programs.ts) and from the sets this helper sent:
 * schedule (week / day / rest), day names and exercises, set types per exercise, percentage
 * loads, totals, "previous", summary deltas, streaks, history, analytics and records.
 *
 * The oracle never asks the services what to expect: day names and exercise lists come from
 * `daysForWeek`, set shapes from `custom` / `fixed` / `scheme`, dates from the enrollment
 * weekdays, bests from the ops that were sent.
 */
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { EXERCISES } from "../../scripts/seed-data/exercises";
import { DEMO_START_KG, type DayTemplate, type ItemTemplate, type ProgramTemplate } from "../../scripts/seed-data/programs";
import { acceptAll, at, integrityViolations, seedLibrary, seedProgram, setClock, TEMPLATES, type LogPlan } from "./qa-seed";
import { setupDb, uid } from "./helpers";
import { addDays, diffDays, isoWeekday, startOfWeek } from "@/domain/dates";
import { estimateOneRm } from "@/domain/one-rm";
import { defaultProgressionPrefs, incrementFor, roundToIncrement } from "@/domain/progression";
import type { CompletionSummary, SetState, SyncOp, WorkoutState } from "@/lib/workout-types";

/* ------------------------------------------------------------------ */
/* Template oracle                                                     */
/* ------------------------------------------------------------------ */

/** First-exposure loads (kg) for every loaded lift the catalogue uses: the demo athlete's plus the rest. */
export const CATALOGUE_START_KG: Record<string, number> = {
  ...DEMO_START_KG,
  "atlas-stone": 100,
  "barbell-curl": 35,
  "barbell-floor-press": 90,
  "barbell-shrug": 120,
  "box-squat": 140,
  "cable-lateral-raise": 10,
  "chest-supported-row": 60,
  "close-grip-bench-press": 85,
  "deficit-deadlift": 130,
  "dumbbell-bench-press": 30,
  "front-squat": 100,
  "good-morning": 70,
  "hack-squat": 140,
  "incline-dumbbell-fly": 16,
  "kettlebell-swing": 24,
  "log-press": 70,
  "lying-leg-curl": 45,
  "machine-chest-press": 80,
  "machine-shoulder-press": 60,
  "overhead-triceps-extension": 25,
  "pec-deck": 55,
  "power-clean": 70,
  "preacher-curl": 30,
  "rack-pull": 170,
  "reverse-hyper": 50,
  "reverse-pec-deck": 40,
  "seated-calf-raise": 60,
  "seated-dumbbell-press": 24,
  "skull-crusher": 30,
  "walking-lunge": 20,
  // Added with the five- and six-day programs.
  "abductor-machine": 50,
  "cable-hip-abduction": 10,
  "concentration-curl": 12,
  "donkey-calf-raise": 80,
  "dumbbell-curl": 12,
  "front-raise": 8,
  "glute-kickback": 15,
  "spider-curl": 10,
  "stiff-leg-deadlift": 90,
  "triceps-kickback": 10,
  "upright-row": 30,
};

export function template(slug: string): ProgramTemplate {
  const p = TEMPLATES.find((t) => t.slug === slug);
  if (!p) throw new Error(`Unknown program ${slug}`);
  return p;
}

export function templateDay(p: ProgramTemplate, week: number, day: number): DayTemplate {
  return (p.daysForWeek?.(week) ?? p.days)[day - 1];
}

export function trackingOf(slug: string): string {
  const ex = EXERCISES.find((e) => e.slug === slug);
  if (!ex) throw new Error(`Unknown exercise ${slug}`);
  return ex.tracking ?? "weight_reps";
}

export type ExpectedSet = {
  setType: string;
  repsMin: number | null;
  repsMax: number | null;
  rir: number | null;
  pct: number | null;
  durationSec: number | null;
  distanceM: number | null;
};

/** The set rows the seed writes for one item of one week (the same rules as scripts/seed.ts). */
export function expectedSets(p: ProgramTemplate, item: ItemTemplate, w: number): ExpectedSet[] {
  const tracking = trackingOf(item.slug);
  const custom = item.custom?.(w);
  const sch = custom
    ? { sets: custom.sets.length, reps: custom.sets[0].reps, rir: custom.sets[0].rir ?? 2, rest: custom.rest, warmups: custom.warmups ?? 0, top: false }
    : item.fixed
      ? { ...item.fixed, rir: item.fixed.rir ?? 2, rest: item.fixed.rest ?? 60, warmups: 0, top: false }
      : p.scheme(item.role, w);
  const rows: ExpectedSet[] = [];
  const base = { pct: null, durationSec: null, distanceM: null };
  if (tracking === "weight_reps") {
    for (let i = 0; i < (sch.warmups ?? 0); i++) rows.push({ ...base, setType: "warmup", repsMin: i === 0 ? 8 : 5, repsMax: i === 0 ? 8 : 5, rir: null });
  }
  if (custom) {
    for (const cs of custom.sets) rows.push({ ...base, setType: cs.type, repsMin: cs.reps[0], repsMax: cs.reps[1], rir: cs.rir ?? null, pct: cs.pct ?? null });
  }
  for (let i = 0; i < (custom ? 0 : sch.sets); i++) {
    const isTop = sch.top && i === 0;
    const isBackoff = sch.top && i > 0;
    if (tracking === "duration") rows.push({ ...base, setType: "working", repsMin: null, repsMax: null, rir: sch.rir, durationSec: item.fixed?.durationSec ?? 45 });
    else if (tracking === "calories") rows.push({ ...base, setType: "working", repsMin: null, repsMax: null, rir: sch.rir, durationSec: 30 });
    else if (tracking === "distance") rows.push({ ...base, setType: "working", repsMin: null, repsMax: null, rir: sch.rir, distanceM: item.fixed?.distanceM ?? 40 });
    else
      rows.push({
        ...base,
        setType: isTop ? "top" : isBackoff ? "backoff" : item.fixed?.setType ?? "working",
        repsMin: isBackoff ? sch.reps[0] + 2 : sch.reps[0],
        repsMax: isBackoff ? sch.reps[1] + 2 : sch.reps[1],
        rir: sch.rir,
      });
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Schedule oracle (Monday week start, enrollment on a Monday)         */
/* ------------------------------------------------------------------ */

export type Oracle = {
  start: string;
  weekdays: number[]; // ISO, in week order
  duration: number;
  dpw: number;
  slot(date: string): { week: number; day: number | null; inProgram: boolean };
  dateOf(week: number, day: number): string;
  nextOpen(today: string, done: Set<string>): { week: number; day: number; date: string } | null;
  firstMissedThisWeek(today: string, done: Set<string>): { week: number; day: number; date: string } | null;
};

export function scheduleOracle(start: string, weekdays: number[], duration: number): Oracle {
  if (isoWeekday(start) !== 1) throw new Error("the catalogue runner enrols on a Monday");
  const order = [...weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const dateOf = (week: number, day: number) => addDays(addDays(start, (week - 1) * 7), (order[day - 1] + 6) % 7);
  const o: Oracle = {
    start,
    weekdays: order,
    duration,
    dpw: order.length,
    slot(date) {
      const week = Math.floor(diffDays(date, start) / 7) + 1;
      const idx = order.indexOf(isoWeekday(date));
      return { week, day: idx >= 0 ? idx + 1 : null, inProgram: week >= 1 && week <= duration && date >= start };
    },
    dateOf,
    nextOpen(today, done) {
      for (let w = 1; w <= duration; w++) for (let d = 1; d <= order.length; d++) {
        const date = dateOf(w, d);
        if (date > today && !done.has(`${w}:${d}`)) return { week: w, day: d, date };
      }
      return null;
    },
    firstMissedThisWeek(today, done) {
      const w = o.slot(today).week;
      if (w < 1 || w > duration) return null;
      for (let d = 1; d <= order.length; d++) {
        const date = dateOf(w, d);
        if (date < today && date >= start && !done.has(`${w}:${d}`)) return { week: w, day: d, date };
      }
      return null;
    },
  };
  return o;
}

/* ------------------------------------------------------------------ */
/* Runner                                                              */
/* ------------------------------------------------------------------ */

export type SentSet = { slug: string; set: SetState; tracking: string };
export type SessionLog = {
  date: string;
  week: number;
  day: number;
  workoutId: string;
  name: string;
  volumeKg: number;
  sets: number;
  reps: number;
  sent: SentSet[];
  summary: CompletionSummary;
  state: WorkoutState;
};
export type RecLog = { date: string; week: number; day: number; action: string; weightKg: number | null; reps: number; reason: string; prevTop: { weightKg: number | null; reps: number | null } | null; previous: WorkoutState["exercises"][number]["previous"] };

export type Run = {
  slug: string;
  p: ProgramTemplate;
  oracle: Oracle;
  user: { id: string };
  enrollmentId: string;
  exId: Map<string, string>;
  env: Awaited<ReturnType<typeof setupDb>>;
  units: "metric" | "imperial";
  log: SessionLog[];
  recs: Record<string, RecLog[]>;
  /** Best loaded set per lift from the ops sent (weight_reps / bodyweight_reps with a load). */
  bests: Map<string, { maxWeight: number; e1rm: number }>;
  /** Sessions in which each lift had a completed working set. */
  sessions: Map<string, number>;
  /** Top working set per lift of the latest session that trained it. */
  lastTop: Map<string, { weightKg: number | null; reps: number | null }>;
  /** Same, ignoring sessions whose working sets were all prescribed light (RIR >= 4), which progression skips. */
  lastHeavyTop: Map<string, { weightKg: number | null; reps: number | null }>;
  /** Every session per lift, newest first: its top set and the rep range its working sets were given (summary deltas, S-40). */
  liftSessions: Map<string, { top: { weightKg: number | null; reps: number | null }; range: { min: number; max: number } | null }[]>;
  /** Top set of the latest heavy session per lift and rep target ("slug|min-max"): what a rotating scheme is judged against. */
  lastTopAtRange: Map<string, { weightKg: number | null; reps: number | null; date: string }>;
  done: Set<string>;
};

export type DayPlan = (ctx: { slug: string; week: number; day: number; date: string; run: Run }) => LogPlan;

export type RunOptions = {
  slug: string;
  email: string;
  /** A Monday. */
  start: string;
  days: number;
  units?: "metric" | "imperial";
  weekdays?: number[];
  startKg: Record<string, number>;
  plan?: DayPlan;
  /** Called after each training day, for program-specific checks on the fresh state and summary. */
  afterSession?: (s: SessionLog, run: Run) => Promise<void> | void;
};

const key = (w: number, d: number) => `${w}:${d}`;

/** Today's rep target the way `prescriptionFor` reads it: the top sets when there are any, else every working set. */
function rangeKey(exp: ExpectedSet[]): string {
  const working = exp.filter((s) => s.setType !== "warmup");
  const tops = working.filter((s) => s.setType === "top");
  const used = tops.length ? tops : working;
  if (!used.length) return "-";
  return `${Math.min(...used.map((s) => s.repsMin ?? s.repsMax ?? 8))}-${Math.max(...used.map((s) => s.repsMax ?? s.repsMin ?? 8))}`;
}

function topOf(sets: { weightKg: number | null; reps: number | null }[]) {
  let top: { weightKg: number | null; reps: number | null } | null = null;
  for (const r of sets) {
    if (!top) top = r;
    else if ((r.weightKg ?? 0) > (top.weightKg ?? 0) || ((r.weightKg ?? 0) === (top.weightKg ?? 0) && (r.reps ?? 0) > (top.reps ?? 0))) top = r;
  }
  return top;
}

/** Weeks (ending this week or last) with a session, counted back from today. */
function streakOracle(dates: string[], today: string): number {
  const weeks = new Set(dates.map((d) => startOfWeek(d, 1)));
  let w = startOfWeek(today, 1);
  if (!weeks.has(w)) w = addDays(w, -7);
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

/**
 * Registers a describe block that runs `days` consecutive days on the program, one `it` per day,
 * then cross-checks history, analytics, records and row integrity. Returns the shared run state
 * (filled while the tests execute) for program-specific `it`s declared after it.
 */
export function describeProgramRun(opts: RunOptions): Run {
  const p = template(opts.slug);
  const weekdays = opts.weekdays ?? p.defaultWeekdays;
  const oracle = scheduleOracle(opts.start, weekdays, p.durationWeeks);
  const run = {
    slug: opts.slug,
    p,
    oracle,
    units: opts.units ?? "metric",
    log: [],
    recs: {},
    bests: new Map(),
    sessions: new Map(),
    lastTop: new Map(),
    lastHeavyTop: new Map(),
    lastTopAtRange: new Map(),
    liftSessions: new Map(),
    done: new Set(),
  } as unknown as Run;
  const units = run.units;
  const prefs = defaultProgressionPrefs(units);
  const day = (n: number) => addDays(opts.start, n);

  describe(`${p.name}: ${opts.days} days on the program`, () => {
    it("enrols on a Monday", async () => {
      run.env = await setupDb();
      run.exId = await seedLibrary();
      const programId = await seedProgram(opts.slug, run.exId);
      setClock(day(-1));
      const { registerUser } = await import("@/server/services/auth-service");
      const { saveOnboarding } = await import("@/server/services/profile");
      run.user = await registerUser({ email: opts.email, password: "correct horse battery", name: opts.email.split("@")[0], timezone: "UTC" });
      await saveOnboarding(run.user.id, { goal: p.goal, experience: p.difficulty, daysPerWeek: p.days.length, equipment: p.equipment, location: p.location, units, bodyweight: 85, heightCm: 180 });
      setClock(day(0));
      const { enroll } = await import("@/server/services/programs");
      run.enrollmentId = await enroll(run.user.id, programId, { trainingWeekdays: weekdays });
      const S = await import("@/server/db/schema");
      const row = (await run.env.db.select().from(S.programEnrollments).where(eq(S.programEnrollments.id, run.enrollmentId)))[0];
      expect(row.trainingWeekdays).toEqual(oracle.weekdays);
      expect(row.weekOneStart).toBe(opts.start);
    });

    for (let n = 0; n < opts.days; n++) {
      const date = day(n);
      const slot = oracle.slot(date);
      const training = slot.inProgram && slot.day != null;
      it(`${date} W${slot.week}${training ? `D${slot.day} ${templateDay(p, slot.week, slot.day!).name}` : " rest"}`, async () => {
        setClock(date);
        const { getToday } = await import("@/server/services/today");
        const t = await getToday(run.user.id);
        expect(t.today).toBe(date);
        expect(t.enrollment?.id).toBe(run.enrollmentId);
        const total = p.durationWeeks * oracle.dpw;
        if (run.done.size === total) {
          // Every slot done: the enrollment is completed and home says so (S-19), still naming the program.
          expect(t.kind).toBe("program_complete");
          expect(t.day).toBeNull();
          expect(t.snapshot.workoutsCompleted).toBe(run.log.length);
          return;
        }
        expect(t.week).toHaveLength(7);
        expect(t.week[0].date).toBe(startOfWeek(date, 1));
        expect(t.progress?.currentWeek).toBe(Math.min(Math.max(slot.week, 1), p.durationWeeks));
        expect(t.snapshot.weeklyPlanned).toBe(oracle.dpw);
        expect(t.cells).toHaveLength(p.durationWeeks * oracle.dpw);
        expect(t.cells.filter((c) => c === "done")).toHaveLength(run.done.size);
        expect(t.activeWorkoutId).toBeNull();
        const nextBefore = oracle.nextOpen(date, run.done);
        const strip = t.week.map((d) => d.status);
        const expectedStrip = t.week.map((d) => {
          const s = oracle.slot(d.date);
          if (!s.inProgram) return s.day == null ? "rest" : "not_scheduled";
          if (s.day == null) return "rest";
          if (run.done.has(key(s.week, s.day))) return "completed";
          if (d.date === date) return "today";
          return d.date < date ? "missed" : "upcoming";
        });
        expect(strip).toEqual(expectedStrip);

        if (training) {
          const tpl = templateDay(p, slot.week, slot.day!);
          expect(t.kind).toBe("scheduled");
          expect(t.day).toMatchObject({ weekNumber: slot.week, dayNumber: slot.day, name: tpl.name, date });
          expect(t.day!.exercises.map((e) => e.exercise.slug)).toEqual(tpl.items.map((i) => i.slug));
          expect(t.day!.setCount).toBe(tpl.items.reduce((a, i) => a + expectedSets(p, i, slot.week).filter((s) => s.setType !== "warmup").length, 0));
          // Every open slot of the week being trained is outlined.
          const doneThisWeek = [...run.done].filter((k) => k.startsWith(`${slot.week}:`)).length;
          expect(t.cells.filter((c) => c === "now")).toHaveLength(oracle.dpw - doneThisWeek);
          if (nextBefore) expect(t.nextUp).toMatchObject({ weekNumber: nextBefore.week, dayNumber: nextBefore.day, date: nextBefore.date });
          else expect(t.nextUp).toBeNull();
          // "Previous" on the home preview is the last session that trained the lift, or the one the
          // engine judged: the last not prescribed light (S-25), or on a rotating scheme the last at
          // today's rep target (S-31).
          const allowedPrevious = (slug: string, i: number) => {
            const last = run.lastTop.get(slug);
            const heavy = run.lastHeavyTop.get(slug);
            const atRange = run.lastTopAtRange.get(`${slug}|${rangeKey(expectedSets(p, tpl.items[i], slot.week))}`);
            return [last?.weightKg ?? null, heavy?.weightKg ?? null, atRange?.weightKg ?? null];
          };
          t.day!.exercises.forEach((e, i) => {
            const last = run.lastTop.get(e.exercise.slug);
            if (last && e.exercise.trackingType === "weight_reps" && last.weightKg != null) {
              expect(allowedPrevious(e.exercise.slug, i), `${date} ${e.exercise.slug} home previous top ${e.previousTop?.weightKg}`).toContain(e.previousTop?.weightKg ?? null);
            }
          });

          // The home hero leads with the first loaded lift of the day and shows its previous top set.
          const lead = t.day!.exercises.find((e) => e.exercise.trackingType === "weight_reps" && e.recommendation);
          if (lead) {
            expect(t.heroLift?.slug, `${date} hero`).toBe(lead.exercise.slug);
            const heavy = run.lastHeavyTop.get(lead.exercise.slug);
            if (heavy?.weightKg != null) {
              expect(t.heroLift?.previousTop, `${date} hero previous top (${lead.exercise.slug})`).not.toBeNull();
              expect(allowedPrevious(lead.exercise.slug, t.day!.exercises.indexOf(lead))).toContain(t.heroLift!.previousTop!.weightKg);
              // The date shown belongs to the session the top set came from.
              const from = run.log.filter((l) => l.sent.some((s) => s.slug === lead.exercise.slug && s.set.setType !== "warmup" && s.set.weightKg === t.heroLift!.previousTop!.weightKg));
              expect(from.map((l) => l.date), `${date} hero previous date`).toContain(t.heroLift!.previousTop!.date);
            }
          }

          const s = await trainToday(run, date, slot.week, slot.day!, opts, prefs);
          await opts.afterSession?.(s, run);

          const after = await getToday(run.user.id);
          if (run.done.size === total) {
            expect(after.kind).toBe("program_complete");
            expect(after.enrollment?.id).toBe(run.enrollmentId);
            expect(s.summary.program?.programCompleted).toBe(true);
            return;
          }
          expect(after.kind).toBe("done_today");
          expect(after.doneToday?.id).toBe(s.workoutId);
          expect(after.snapshot.weeklyDone).toBe(doneThisWeek + 1);
          expect(after.progress?.completed).toBe(run.done.size);
          expect(after.week.find((d) => d.date === date)?.status).toBe("completed");
          expect(after.cells.filter((c) => c === "done")).toHaveLength(run.done.size);
          const nextAfter = oracle.nextOpen(date, run.done);
          if (nextAfter) {
            expect(after.nextUp).toMatchObject({ weekNumber: nextAfter.week, dayNumber: nextAfter.day, date: nextAfter.date, name: templateDay(p, nextAfter.week, nextAfter.day).name });
            expect(after.day?.date).toBe(nextAfter.date);
            expect(after.cells.filter((c) => c === "now")).toHaveLength(oracle.dpw - [...run.done].filter((k) => k.startsWith(`${nextAfter.week}:`)).length);
          } else {
            expect(after.nextUp).toBeNull();
            expect(after.cells.filter((c) => c === "now")).toHaveLength(0);
          }
        } else {
          expect(t.kind).toBe(slot.inProgram ? "rest" : slot.week > p.durationWeeks ? "program_complete" : "not_started");
          if (slot.inProgram) {
            expect(t.day?.date).toBe(nextBefore?.date);
            if (nextBefore) expect(t.day).toMatchObject({ weekNumber: nextBefore.week, dayNumber: nextBefore.day, name: templateDay(p, nextBefore.week, nextBefore.day).name });
          }
        }

        // Snapshot numbers follow the simulated clock.
        const tt = await getToday(run.user.id);
        expect(tt.snapshot.workoutsCompleted).toBe(run.log.length);
        expect(tt.snapshot.streakWeeks).toBe(streakOracle(run.log.map((l) => l.date), date));
        const since = at(date, "08:00") - 7 * 86_400_000;
        expect(tt.snapshot.volume7dKg).toBeCloseTo(run.log.filter((l) => at(l.date, "17:45") >= since).reduce((a, l) => a + l.volumeKg, 0), 6);
      });
    }

    it("history, analytics and the stored rows agree with what was logged", async () => {
      const S = await import("@/server/db/schema");
      const H = await import("@/server/services/history");
      const A = await import("@/server/services/analytics");
      const list = await H.listWorkouts(run.user.id, { timezone: "UTC", limit: 500 });
      expect(list.items.map((w) => w.id)).toEqual([...run.log].reverse().map((l) => l.workoutId));
      for (const item of list.items) {
        const l = run.log.find((x) => x.workoutId === item.id)!;
        expect(item).toMatchObject({ sets: l.sets, weekNumber: l.week, dayNumber: l.day, programName: p.name, durationSec: 45 * 60, name: l.name, date: l.date });
        expect(item.volumeKg).toBeCloseTo(l.volumeKg, 6);
        const detail = (await H.workoutDetail(run.user.id, item.id))!;
        expect(detail.workout.volumeKg).toBeCloseTo(l.volumeKg, 6);
        expect(detail.exercises.reduce((a, e) => a + e.volumeKg, 0)).toBeCloseTo(l.volumeKg, 6);
        expect(detail.exercises.reduce((a, e) => a + e.sets.filter((s) => s.setType !== "warmup").length, 0)).toBe(l.sets);
        expect(detail.workout.reps).toBe(l.reps);
        expect(detail.exercises.every((e) => e.status === "done" && e.skippedSets === 0)).toBe(true);
        const row = (await run.env.db.select().from(S.workouts).where(eq(S.workouts.id, item.id)))[0];
        expect(row).toMatchObject({ status: "completed", totalSets: l.sets, enrollmentId: run.enrollmentId, weekNumber: l.week, dayNumber: l.day, scheduledDate: l.date });
      }
      const overview = await A.progressOverview(run.user.id);
      expect(overview.totalWorkouts).toBe(run.log.length);
      const total = p.durationWeeks * oracle.dpw;
      if (run.done.size < total) expect(overview.program).toMatchObject({ completed: run.done.size, total, missed: 0 });
      else expect(overview.program).toBeNull(); // the enrollment is completed, so there is no active program
      const enr = await H.enrollmentHistory(run.user.id);
      expect(enr[0]).toMatchObject({ sessionsDone: run.done.size, sessionsTotal: p.durationWeeks * oracle.dpw, startDate: opts.start });
      // Week completion fires once per completed week.
      const weeksDone = new Set([...run.done].map((k) => Number(k.split(":")[0])).filter((w) => [...run.done].filter((k) => k.startsWith(`${w}:`)).length === oracle.dpw));
      const events = await run.env.db.select().from(S.activityEvents).where(and(eq(S.activityEvents.userId, run.user.id), eq(S.activityEvents.kind, "week_completed")));
      expect(events.map((e) => e.title).sort()).toEqual([...weeksDone].map((w) => `Completed week ${w}`).sort());
    });

    it("records agree with the best sets sent: loaded lifts only, every view the same count", async () => {
      const A = await import("@/server/services/analytics");
      const E = await import("@/server/services/exercise-history");
      const S = await import("@/server/db/schema");
      const ov = await A.recordsOverview(run.user.id, { timelineLimit: 1000 });
      for (const [slug, b] of run.bests) {
        const rec = ov.perExercise.find((x) => x.exercise.slug === slug);
        expect(rec, `${slug} has records`).toBeDefined();
        expect(rec!.maxWeight?.value, `${slug} heaviest`).toBe(b.maxWeight);
        expect(rec!.est1rm?.value, `${slug} e1RM`).toBeCloseTo(b.e1rm, 6);
      }
      for (const [slug, n] of run.sessions) expect((await E.exerciseSessions(run.user.id, run.exId.get(slug)!)).length, `${slug} sessions`).toBe(n);
      // Timed, distance and calorie work never produces a weight record.
      for (const rec of ov.perExercise) {
        if (["duration", "distance", "calories"].includes(rec.exercise.trackingType)) expect(rec.maxWeight ?? rec.est1rm, `${rec.exercise.slug} must not hold a weight record`).toBeNull();
      }
      const rows = await run.env.db.select().from(S.workouts).where(eq(S.workouts.userId, run.user.id));
      const prTotal = rows.reduce((a, w) => a + (w.prCount ?? 0), 0);
      expect(ov.totalPrs).toBe(prTotal);
      const { trainingStats } = await import("@/server/services/profile");
      const { getSettings } = await import("@/server/services/settings");
      expect((await trainingStats(run.user.id, await getSettings(run.user.id))).prCount).toBe(prTotal);
    });

    it("leaves no orphan, mis-owned, revived or dangling rows", async () => {
      expect(await integrityViolations()).toEqual([]);
    });
  });

  return run;
}

async function trainToday(run: Run, date: string, week: number, dayNumber: number, opts: RunOptions, prefs: ReturnType<typeof defaultProgressionPrefs>): Promise<SessionLog> {
  const W = await import("@/server/services/workouts");
  const { p, oracle, units } = run;
  const tpl = templateDay(p, week, dayNumber);
  const workoutId = uid();
  expect(await W.startWorkout(run.user.id, { workoutId, kind: "program", enrollmentId: run.enrollmentId, weekNumber: week, dayNumber }, { now: at(date, "17:00") })).toBe(workoutId);
  expect(await W.getActiveWorkoutId(run.user.id)).toBe(workoutId);
  const state = (await W.getWorkoutState(run.user.id, workoutId))!;
  expect(state.name).toBe(tpl.name);
  expect(state.program).toMatchObject({ weekNumber: week, dayNumber, name: p.name });
  expect(state.exercises.map((e) => e.exercise.slug)).toEqual(tpl.items.map((i) => i.slug));

  for (const [i, ex] of state.exercises.entries()) {
    const item = tpl.items[i];
    const exp = expectedSets(p, item, week);
    const label = `${date} ${item.slug}`;
    expect(ex.sets.map((s) => s.setType), `${label} set types`).toEqual(exp.map((s) => s.setType));
    expect(ex.sets.map((s) => [s.targetRepsMin, s.targetRepsMax]), `${label} rep targets`).toEqual(exp.map((s) => [s.repsMin, s.repsMax]));
    expect(ex.sets.map((s) => s.durationSec), `${label} seconds`).toEqual(exp.map((s) => s.durationSec));
    expect(ex.sets.map((s) => s.distanceM), `${label} metres`).toEqual(exp.map((s) => s.distanceM));
    expect(ex.sets.every((s) => !s.isCompleted)).toBe(true);
    // Percentage sets load from the best e1RM the lifter has produced so far (the oracle's).
    const best = run.bests.get(item.slug);
    const step = incrementFor(ex.exercise, prefs);
    exp.forEach((s, j) => {
      if (s.pct != null && ex.exercise.trackingType === "weight_reps") {
        if (best) expect(ex.sets[j].weightKg, `${label} set ${j + 1} at ${s.pct}%`).toBeCloseTo(roundToIncrement((best.e1rm * s.pct) / 100, units, step), 6);
        else expect(ex.sets[j].weightKg, `${label} set ${j + 1} before any e1RM`).toBeNull();
      }
    });
    if (ex.recommendation) {
      (run.recs[item.slug] ??= []).push({
        date,
        week,
        day: dayNumber,
        action: ex.recommendation.action,
        weightKg: ex.recommendation.weightKg,
        reps: ex.recommendation.reps,
        reason: ex.recommendation.reason,
        prevTop: ex.recommendation.previous ? { weightKg: ex.recommendation.previous.weightKg, reps: ex.recommendation.previous.reps } : null,
        previous: ex.previous,
      });
    }
    // "Previous" in the workout is the session the recommendation built on (S-25); with no
    // recommendation, the last session that trained this lift.
    const last = ex.recommendation?.previous ?? run.lastTop.get(item.slug);
    if (last) {
      expect(ex.previous, `${label} previous`).not.toBeNull();
      if (ex.recommendation?.previous) expect(ex.previous!.date, `${label} previous is the session the recommendation used`).toBe(ex.recommendation.previous.date);
      else {
        const prevTop = topOf(ex.previous!.sets.filter((s) => s.setType !== "warmup"));
        expect(prevTop?.weightKg ?? null, `${label} previous top weight`).toBe(last.weightKg);
        expect(prevTop?.reps ?? null, `${label} previous top reps`).toBe(last.reps);
      }
    } else {
      expect(ex.previous, `${label} first time`).toBeNull();
    }
  }

  const plan = (slug: string): LogPlan => opts.plan?.({ slug, week, day: dayNumber, date, run }) ?? { startKg: opts.startKg[slug] };
  const ops = acceptAll(workoutId, state.exercises, at(date, "17:00"), plan);
  const res = await W.applyOps(run.user.id, ops);
  expect(res.rejected).toEqual([]);
  expect(res.applied).toHaveLength(ops.length);
  const summary = await W.finishWorkout(run.user.id, workoutId, { now: at(date, "17:45") });
  expect(await W.getActiveWorkoutId(run.user.id)).toBeNull();

  const sent: SentSet[] = [];
  const bySlug = new Map(state.exercises.map((e) => [e.id, e.exercise]));
  for (const o of ops) {
    const ex = bySlug.get(o.workoutExerciseId)!;
    sent.push({ slug: ex.slug, set: o.set, tracking: ex.trackingType });
  }
  const working = sent.filter((s) => s.set.setType !== "warmup");
  const volume = working.reduce((a, s) => a + (s.set.weightKg ?? 0) * (s.set.reps ?? 0), 0);
  const reps = working.reduce((a, s) => a + (s.set.reps ?? 0), 0);
  expect(summary.sets).toBe(working.length);
  expect(summary.volumeKg).toBeCloseTo(volume, 6);
  expect(summary.reps).toBe(reps);
  expect(summary.durationSec).toBe(45 * 60);
  run.done.add(key(week, dayNumber));
  const doneThisWeek = [...run.done].filter((k) => k.startsWith(`${week}:`)).length;
  expect(summary.program).toEqual({ name: p.name, weekNumber: week, dayNumber, weekCompleted: doneThisWeek === oracle.dpw, programCompleted: run.done.size === p.durationWeeks * oracle.dpw });
  const tomorrow = oracle.slot(addDays(date, 1));
  expect(summary.restTomorrow).toBe(!(tomorrow.inProgram && tomorrow.day != null));
  const next = oracle.nextOpen(date, run.done);
  if (next) {
    expect(summary.next).toMatchObject({ weekNumber: next.week, dayNumber: next.day, date: next.date, name: templateDay(p, next.week, next.day).name });
    const lead = templateDay(p, next.week, next.day).items.find((i) => trackingOf(i.slug) === "weight_reps");
    if (lead && run.bests.has(lead.slug)) expect(summary.next!.headline?.exerciseName, `${date} next headline`).toBe(EXERCISES.find((e) => e.slug === lead.slug)!.name);
  } else {
    expect(summary.next).toBeNull();
  }

  // Lift deltas: top working set per lift against the lift's latest session with an overlapping rep target (S-40).
  const rangeToday = new Map<string, { min: number; max: number } | null>();
  for (const e of state.exercises)
    for (const st of e.sets) {
      if (st.setType === "warmup") continue;
      const lo = st.targetRepsMin ?? st.targetRepsMax;
      const hi = st.targetRepsMax ?? st.targetRepsMin;
      if (lo == null || hi == null) continue;
      const r = rangeToday.get(e.exercise.slug);
      rangeToday.set(e.exercise.slug, r ? { min: Math.min(r.min, lo), max: Math.max(r.max, hi) } : { min: lo, max: hi });
    }
  const overlaps = (a: { min: number; max: number } | null, b: { min: number; max: number } | null) => !a || !b || (a.min <= b.max && b.min <= a.max);
  const liftsExpected = new Map<string, { weightKg: number | null; reps: number | null }>();
  for (const s of working) {
    const g = liftsExpected.get(s.slug);
    const cand = { weightKg: s.set.weightKg, reps: s.set.reps };
    liftsExpected.set(s.slug, g ? topOf([g, cand])! : cand);
  }
  expect(summary.lifts.map((l) => l.slug).sort()).toEqual([...liftsExpected.keys()].sort());
  for (const l of summary.lifts) {
    const top = liftsExpected.get(l.slug)!;
    expect([l.topWeightKg, l.topReps], `${date} ${l.slug} top set`).toEqual([top.weightKg, top.reps]);
    const past = run.liftSessions.get(l.slug) ?? [];
    const prev = past.find((p) => overlaps(p.range, rangeToday.get(l.slug) ?? null))?.top;
    if (!past.length) expect(l.delta).toEqual({ kind: "first", value: 0 });
    else if (!prev) expect(l.delta).toEqual({ kind: "new_target", value: 0 });
    else if (top.weightKg != null && prev.weightKg != null && Math.abs(top.weightKg - prev.weightKg) > 0.001) expect(l.delta).toEqual({ kind: "weight", value: expect.closeTo(top.weightKg - prev.weightKg, 6) });
    else if (top.reps != null && prev.reps != null && top.reps !== prev.reps) expect(l.delta).toEqual({ kind: "reps", value: top.reps - prev.reps });
    else expect(l.delta).toEqual({ kind: "held", value: 0 });
  }
  for (const [slug, top] of liftsExpected) {
    run.lastTop.set(slug, top);
    run.liftSessions.set(slug, [{ top, range: rangeToday.get(slug) ?? null }, ...(run.liftSessions.get(slug) ?? [])]);
    run.sessions.set(slug, (run.sessions.get(slug) ?? 0) + 1);
    const mine = working.filter((s) => s.slug === slug && (s.set.reps ?? 0) > 0);
    if (mine.length && !mine.every((s) => (s.set.targetRir ?? 0) >= 4)) {
      run.lastHeavyTop.set(slug, top);
      const i = tpl.items.findIndex((it) => it.slug === slug);
      if (i >= 0) run.lastTopAtRange.set(`${slug}|${rangeKey(expectedSets(p, tpl.items[i], week))}`, { ...top, date });
    }
  }

  // Bests oracle for the records check (loaded sets of rep-counted lifts only, warm-ups excluded).
  for (const s of working) {
    if (!(s.tracking === "weight_reps" || s.tracking === "bodyweight_reps")) continue;
    if (!((s.set.weightKg ?? 0) > 0) || !((s.set.reps ?? 0) > 0)) continue;
    const b = run.bests.get(s.slug) ?? { maxWeight: 0, e1rm: 0 };
    b.maxWeight = Math.max(b.maxWeight, s.set.weightKg!);
    b.e1rm = Math.max(b.e1rm, estimateOneRm(s.set.weightKg, s.set.reps)!);
    run.bests.set(s.slug, b);
  }

  const entry: SessionLog = { date, week, day: dayNumber, workoutId, name: tpl.name, volumeKg: volume, sets: working.length, reps, sent, summary, state };
  run.log.push(entry);
  return entry;
}

export type { LogPlan, SyncOp };
