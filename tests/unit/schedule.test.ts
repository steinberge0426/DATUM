import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  dateForSlot,
  programProgress,
  resolveToday,
  slotForDate,
  slotKey,
  weekOverview,
  weeklyStreak,
} from "@/domain/schedule";

// 2026-11-30 is a Monday. Enrolled that Monday, training Mon/Tue/Thu/Fri.
const s = buildSchedule({ startDate: "2026-11-30", trainingWeekdays: [1, 2, 4, 5], durationWeeks: 12, weekStartsOn: 1 });
// Enrolled Wednesday 2 Dec, after that week's day 1 (Monday) had passed.
const midweek = buildSchedule({ startDate: "2026-12-02", trainingWeekdays: [1, 2, 4, 5], durationWeeks: 12, weekStartsOn: 1 });

describe("schedule", () => {
  it("aligns week one to the start of the enrollment week", () => {
    expect(s.weekOneStart).toBe("2026-11-30");
  });

  it("maps weekdays to training days and rest days", () => {
    expect(slotForDate(s, "2026-12-03")).toMatchObject({ weekNumber: 1, dayNumber: 3, inProgram: true });
    expect(slotForDate(s, "2026-12-02").dayNumber).toBeNull();
    expect(slotForDate(s, "2026-12-07")).toMatchObject({ weekNumber: 2, dayNumber: 1 });
  });

  it("never skips day 1: a mid-week enrollment starts week 1 the following week", () => {
    expect(midweek.weekOneStart).toBe("2026-12-07");
    const days = weekOverview(midweek, "2026-12-03", new Set());
    expect(days.every((d) => d.status === "not_scheduled" || d.status === "rest")).toBe(true);
    const r = resolveToday(midweek, 4, "2026-12-03", new Set());
    expect(r.kind).toBe("not_started");
    expect(r.next).toMatchObject({ weekNumber: 1, dayNumber: 1, date: "2026-12-07" });
  });

  it("keeps the enrollment week when day 1 is still ahead", () => {
    const thu = buildSchedule({ startDate: "2026-12-02", trainingWeekdays: [4, 5, 6], durationWeeks: 4, weekStartsOn: 1 });
    expect(thu.weekOneStart).toBe("2026-11-30");
    expect(slotForDate(thu, "2026-12-03")).toMatchObject({ weekNumber: 1, dayNumber: 1, inProgram: true });
  });

  it("marks past uncompleted training days as missed and completed ones as completed", () => {
    const days = weekOverview(s, "2026-12-10", new Set([slotKey(2, 1)]));
    expect(days[0].status).toBe("completed");
    expect(days[1].status).toBe("missed");
    expect(days[3].status).toBe("today");
  });

  it("resolves today's workout, make-ups and rest days", () => {
    expect(resolveToday(s, 4, "2026-12-03", new Set()).kind).toBe("scheduled");
    const rest = resolveToday(s, 4, "2026-12-09", new Set([slotKey(2, 1), slotKey(2, 2)]));
    expect(rest.kind).toBe("rest");
    expect(rest.next).toMatchObject({ weekNumber: 2, dayNumber: 3 });
    const makeup = resolveToday(s, 4, "2026-12-09", new Set([slotKey(2, 1)]));
    expect(makeup.kind).toBe("makeup");
    expect(makeup.slot).toMatchObject({ weekNumber: 2, dayNumber: 2 });
  });

  it("computes dates for slots and overall progress", () => {
    expect(dateForSlot(s, 3, 4)).toBe("2026-12-18");
    const p = programProgress(s, 4, "2026-12-10", new Set([slotKey(1, 3), slotKey(1, 4), slotKey(2, 1)]));
    expect(p.completed).toBe(3);
    expect(p.total).toBe(48);
    expect(p.currentWeek).toBe(2);
    expect(p.weeks[1].missed).toBe(1);
  });

  it("reports program completion after the last week", () => {
    expect(resolveToday(s, 4, "2027-03-01", new Set()).kind).toBe("program_complete");
  });

  it("counts weekly streaks", () => {
    expect(weeklyStreak(["2026-11-17", "2026-11-24", "2026-12-01"], "2026-12-02", 1)).toBe(3);
    expect(weeklyStreak(["2026-11-10", "2026-11-24"], "2026-12-02", 1)).toBe(1);
  });
});
