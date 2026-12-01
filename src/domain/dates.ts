/**
 * Calendar-date helpers working on "YYYY-MM-DD" strings in the user's timezone.
 * Calendar math is done in UTC on date-only values so DST never shifts a day.
 */
export type ISODate = string; // YYYY-MM-DD

export function todayInTz(timeZone: string, now: Date = new Date()): ISODate {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function dateInTz(ms: number, timeZone: string): ISODate {
  return todayInTz(timeZone, new Date(ms));
}

export function parseISODate(d: ISODate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function formatISODate(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  const dt = parseISODate(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return formatISODate(dt);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(a).getTime() - parseISODate(b).getTime()) / 86_400_000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(d: ISODate): number {
  const wd = parseISODate(d).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Start of the week containing `d`. weekStartsOn: 1 = Monday, 0 = Sunday. */
export function startOfWeek(d: ISODate, weekStartsOn = 1): ISODate {
  const wd = parseISODate(d).getUTCDay(); // 0..6, Sun = 0
  const offset = (wd - weekStartsOn + 7) % 7;
  return addDays(d, -offset);
}

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function weekdayName(iso: number, long = false): string {
  return (long ? WEEKDAY_LONG : WEEKDAY_SHORT)[(iso - 1 + 7) % 7];
}

export function formatDateLabel(d: ISODate, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(parseISODate(d));
}
