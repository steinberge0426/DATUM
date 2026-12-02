/**
 * Program scheduling: maps a program enrollment onto the user's calendar.
 *
 * A program week is a calendar week (starting on the user's week start). Week 1 is the
 * week the user enrolled in. Training day N of a week lands on the Nth weekday the user
 * chose to train on; every other weekday is a rest day. Days before the enrollment date
 * in week 1 are "not scheduled" rather than missed.
 */
import { addDays, diffDays, isoWeekday, startOfWeek, type ISODate } from "./dates";

export type EnrollmentSchedule = {
  startDate: ISODate;
  weekOneStart: ISODate;
  trainingWeekdays: number[]; // ISO weekdays
  durationWeeks: number;
  weekStartsOn: number; // 0 | 1
};

export type DayStatus = "completed" | "today" | "upcoming" | "missed" | "rest" | "not_scheduled";

export type ProgramSlot = {
  date: ISODate;
  weekday: number; // ISO
  weekNumber: number; // 1-based; may be < 1 or > duration for out-of-program dates
  dayNumber: number | null; // null = rest
  inProgram: boolean;
};

export const slotKey = (week: number, day: number) => `${week}:${day}`;

export type ProgramCell = "done" | "now" | "later";

/**
 * The program grid's cells, week-major (`cells[(week - 1) * daysPerWeek + (day - 1)]`): done
 * slots in chalk, every open slot of the week being trained outlined ("now"), the rest quiet.
 * Home and the Programs hero both draw from this so a made-up day reads the same everywhere.
 */
export function programCells(durationWeeks: number, daysPerWeek: number, completed: Set<string>, target: { weekNumber: number } | null | undefined): ProgramCell[] {
  const cells: ProgramCell[] = [];
  for (let w = 1; w <= durationWeeks; w++) {
    for (let d = 1; d <= daysPerWeek; d++) cells.push(completed.has(slotKey(w, d)) ? "done" : target && target.weekNumber === w ? "now" : "later");
  }
  return cells;
}

export function weekdayOrder(iso: number, weekStartsOn: number): number {
  return ((iso % 7) - weekStartsOn + 7) % 7;
}

export function orderedTrainingDays(s: Pick<EnrollmentSchedule, "trainingWeekdays" | "weekStartsOn">): number[] {
  return [...new Set(s.trainingWeekdays)].sort(
    (a, b) => weekdayOrder(a, s.weekStartsOn) - weekdayOrder(b, s.weekStartsOn),
  );
}

/**
 * Week 1 is the enrollment week, unless that week's first training day has already
 * passed. Then week 1 starts the following week, so day 1 is never skipped; the days
 * in between are "not started" and the user can begin early.
 */
export function buildSchedule(input: {
  startDate: ISODate;
  trainingWeekdays: number[];
  durationWeeks: number;
  weekStartsOn: number;
}): EnrollmentSchedule {
  let weekOneStart = startOfWeek(input.startDate, input.weekStartsOn);
  const first = orderedTrainingDays(input)[0];
  if (first != null && addDays(weekOneStart, weekdayOrder(first, input.weekStartsOn)) < input.startDate) {
    weekOneStart = addDays(weekOneStart, 7);
  }
  return { ...input, weekOneStart };
}

export function slotForDate(s: EnrollmentSchedule, date: ISODate): ProgramSlot {
  const weekNumber = Math.floor(diffDays(date, s.weekOneStart) / 7) + 1;
  const weekday = isoWeekday(date);
  const order = orderedTrainingDays(s);
  const idx = order.indexOf(weekday);
  const inProgram = weekNumber >= 1 && weekNumber <= s.durationWeeks && date >= s.startDate;
  return { date, weekday, weekNumber, dayNumber: idx >= 0 ? idx + 1 : null, inProgram };
}

export function dateForSlot(s: EnrollmentSchedule, weekNumber: number, dayNumber: number): ISODate {
  const order = orderedTrainingDays(s);
  const weekday = order[dayNumber - 1];
  const weekStart = addDays(s.weekOneStart, (weekNumber - 1) * 7);
  return addDays(weekStart, weekdayOrder(weekday, s.weekStartsOn));
}

export type OverviewDay = ProgramSlot & { status: DayStatus };

export function weekOverview(
  s: EnrollmentSchedule,
  today: ISODate,
  completed: Set<string>,
  anchor: ISODate = today,
): OverviewDay[] {
  const start = startOfWeek(anchor, s.weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => {
    const slot = slotForDate(s, addDays(start, i));
    return { ...slot, status: statusFor(slot, today, completed) };
  });
}

export function statusFor(slot: ProgramSlot, today: ISODate, completed: Set<string>): DayStatus {
  if (!slot.inProgram) return slot.dayNumber == null ? "rest" : "not_scheduled";
  if (slot.dayNumber == null) return "rest";
  if (completed.has(slotKey(slot.weekNumber, slot.dayNumber))) return "completed";
  if (slot.date === today) return "today";
  if (slot.date < today) return "missed";
  return "upcoming";
}

export type WeekProgress = { weekNumber: number; completed: number; total: number; missed: number; isCurrent: boolean };

export function programProgress(
  s: EnrollmentSchedule,
  daysPerWeek: number,
  today: ISODate,
  completed: Set<string>,
): { weeks: WeekProgress[]; completed: number; total: number; percent: number; currentWeek: number } {
  const current = slotForDate(s, today).weekNumber;
  const weeks: WeekProgress[] = [];
  let done = 0;
  for (let w = 1; w <= s.durationWeeks; w++) {
    let c = 0;
    let missed = 0;
    for (let d = 1; d <= daysPerWeek; d++) {
      if (completed.has(slotKey(w, d))) c++;
      else {
        const date = dateForSlot(s, w, d);
        if (date < today && date >= s.startDate) missed++;
      }
    }
    done += c;
    weeks.push({ weekNumber: w, completed: c, total: daysPerWeek, missed, isCurrent: w === current });
  }
  const total = s.durationWeeks * daysPerWeek;
  return {
    weeks,
    completed: done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    currentWeek: Math.min(Math.max(current, 1), s.durationWeeks),
  };
}

/**
 * What should the user do today?
 *  - today's scheduled day if it isn't done
 *  - otherwise the earliest missed day in the current week (make-up)
 *  - otherwise the next upcoming day (shown as "next up")
 */
export function resolveToday(
  s: EnrollmentSchedule,
  daysPerWeek: number,
  today: ISODate,
  completed: Set<string>,
): {
  kind: "scheduled" | "makeup" | "rest" | "done_today" | "program_complete" | "not_started";
  slot: { weekNumber: number; dayNumber: number; date: ISODate } | null;
  next: { weekNumber: number; dayNumber: number; date: ISODate } | null;
} {
  const slot = slotForDate(s, today);
  const next = nextOpenSlot(s, daysPerWeek, today, completed);

  if (today < s.startDate || slot.weekNumber < 1) return { kind: "not_started", slot: null, next };
  if (slot.weekNumber > s.durationWeeks) {
    return { kind: "program_complete", slot: null, next: null };
  }
  if (slot.dayNumber != null && slot.inProgram) {
    const here = { weekNumber: slot.weekNumber, dayNumber: slot.dayNumber, date: today };
    if (!completed.has(slotKey(slot.weekNumber, slot.dayNumber))) return { kind: "scheduled", slot: here, next };
    // Today done: look for a missed day this week before "next"
    const makeup = earliestMissedThisWeek(s, daysPerWeek, today, completed);
    return { kind: makeup ? "makeup" : "done_today", slot: makeup ?? here, next };
  }
  const makeup = earliestMissedThisWeek(s, daysPerWeek, today, completed);
  if (makeup) return { kind: "makeup", slot: makeup, next };
  return { kind: "rest", slot: null, next };
}

function earliestMissedThisWeek(s: EnrollmentSchedule, daysPerWeek: number, today: ISODate, completed: Set<string>) {
  const w = slotForDate(s, today).weekNumber;
  if (w < 1 || w > s.durationWeeks) return null;
  for (let d = 1; d <= daysPerWeek; d++) {
    const date = dateForSlot(s, w, d);
    if (date < today && date >= s.startDate && !completed.has(slotKey(w, d))) return { weekNumber: w, dayNumber: d, date };
  }
  return null;
}

export function nextOpenSlot(s: EnrollmentSchedule, daysPerWeek: number, today: ISODate, completed: Set<string>) {
  for (let w = 1; w <= s.durationWeeks; w++) {
    for (let d = 1; d <= daysPerWeek; d++) {
      const date = dateForSlot(s, w, d);
      if (date > today && !completed.has(slotKey(w, d))) return { weekNumber: w, dayNumber: d, date };
    }
  }
  return null;
}

/** Consecutive weeks (ending this week or last) in which the user trained at least `minPerWeek` times. */
export function weeklyStreak(workoutDates: ISODate[], today: ISODate, weekStartsOn: number, minPerWeek = 1): number {
  const counts = new Map<ISODate, number>();
  for (const d of workoutDates) {
    const w = startOfWeek(d, weekStartsOn);
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  let week = startOfWeek(today, weekStartsOn);
  // The current week counts if it already qualifies; otherwise start from last week.
  if ((counts.get(week) ?? 0) < minPerWeek) week = addDays(week, -7);
  let streak = 0;
  while ((counts.get(week) ?? 0) >= minPerWeek) {
    streak++;
    week = addDays(week, -7);
  }
  return streak;
}
