/**
 * Time-series helpers for analytics: calendar buckets and smoothing. Pure.
 * Dates are "YYYY-MM-DD" strings in the user's calendar.
 */
import { addDays, diffDays, parseISODate, startOfWeek, type ISODate } from "./dates";

export type DatedValue = { date: ISODate; value: number };

/** The `count` week starts ending with the week containing `today`, oldest first. */
export function recentWeekStarts(today: ISODate, weekStartsOn: number, count: number): ISODate[] {
  const current = startOfWeek(today, weekStartsOn);
  return Array.from({ length: count }, (_, i) => addDays(current, -7 * (count - 1 - i)));
}

/** "YYYY-MM" for the `count` months ending with the month of `today`, oldest first. */
export function recentMonths(today: ISODate, count: number): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const total = y * 12 + (m - 1) - (count - 1 - i);
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  });
}

/** Sum values into week buckets (zero-filled for weeks without data). */
export function sumByWeek(values: DatedValue[], weeks: ISODate[], weekStartsOn: number): number[] {
  const idx = new Map(weeks.map((w, i) => [w, i]));
  const out = weeks.map(() => 0);
  for (const v of values) {
    const i = idx.get(startOfWeek(v.date, weekStartsOn));
    if (i != null) out[i] += v.value;
  }
  return out;
}

/** Sum values into month buckets ("YYYY-MM"), zero-filled. */
export function sumByMonth(values: DatedValue[], months: string[]): number[] {
  const idx = new Map(months.map((m, i) => [m, i]));
  const out = months.map(() => 0);
  for (const v of values) {
    const i = idx.get(v.date.slice(0, 7));
    if (i != null) out[i] += v.value;
  }
  return out;
}

/**
 * Trailing moving average over a calendar window (e.g. 7 days), evaluated at every
 * point. Handles gaps: a point averages whatever entries fall inside its window.
 */
export function trailingAverage(points: DatedValue[], windowDays: number): DatedValue[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p, i) => {
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0; j--) {
      if (diffDays(p.date, sorted[j].date) >= windowDays) break;
      sum += sorted[j].value;
      n++;
    }
    return { date: p.date, value: sum / n };
  });
}

/** Change between the latest value and the latest value on or before `daysAgo` days earlier. */
export function changeOver(points: DatedValue[], today: ISODate, daysAgo: number): number | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const cutoff = addDays(today, -daysAgo);
  const before = [...sorted].reverse().find((p) => p.date <= cutoff) ?? sorted[0];
  if (before === latest) return null;
  return latest.value - before.value;
}

/** Midnight UTC of a calendar date, for charting date-only values. */
export function dateToMs(d: ISODate): number {
  return parseISODate(d).getTime();
}

/** Calendar grid for a month: leading blanks (null) then each date, padded to whole weeks. */
export function monthGrid(month: string, weekStartsOn: number): (ISODate | null)[] {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = diffDays(first, startOfWeek(first, weekStartsOn));
  const cells: (ISODate | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 0; d < days; d++) cells.push(addDays(first, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function isMonth(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}
