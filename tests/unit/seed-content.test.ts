/** QA: the authored library and programs (scripts/seed-data) are internally consistent. */
import { describe, expect, it } from "vitest";
import { EXERCISES, SUBSTITUTIONS } from "../../scripts/seed-data/exercises";
import { PROGRAMS, DEMO_START_KG } from "../../scripts/seed-data/programs";
import { QA_TEMPLATES } from "../integration/qa-templates";

const slugs = new Set(EXERCISES.map((e) => e.slug));

describe("seed content", () => {
  it("exercise slugs are unique and substitutions resolve to different, existing exercises", () => {
    expect(slugs.size).toBe(EXERCISES.length);
    for (const [a, b] of SUBSTITUTIONS) {
      expect(slugs.has(a), `unknown exercise ${a}`).toBe(true);
      expect(slugs.has(b), `unknown substitute ${b}`).toBe(true);
      expect(a).not.toBe(b);
    }
    for (const slug of Object.keys(DEMO_START_KG)) expect(slugs.has(slug), `unknown demo lift ${slug}`).toBe(true);
  });

  it("every program references known exercises, has one weekday per training day and a sane scheme", () => {
    for (const p of [...PROGRAMS, ...QA_TEMPLATES]) {
      expect(p.defaultWeekdays.length, `${p.slug}: weekdays vs days`).toBe(p.days.length);
      expect(new Set(p.defaultWeekdays).size).toBe(p.defaultWeekdays.length);
      expect(p.defaultWeekdays.every((d) => d >= 1 && d <= 7)).toBe(true);
      for (let w = 1; w <= p.durationWeeks; w++) {
        const days = p.daysForWeek?.(w) ?? p.days;
        expect(days.length, `${p.slug} week ${w}`).toBe(p.days.length);
        for (const day of days) {
          expect(day.items.length).toBeGreaterThan(0);
          for (const item of day.items) {
            expect(slugs.has(item.slug), `${p.slug}: unknown exercise ${item.slug}`).toBe(true);
            const custom = item.custom?.(w);
            const sch = custom ? null : item.fixed ? { ...item.fixed, rir: item.fixed.rir ?? 2 } : p.scheme(item.role, w);
            if (sch) {
              expect(sch.sets, `${p.slug} ${item.slug} w${w} sets`).toBeGreaterThan(0);
              expect(sch.reps[0], `${p.slug} ${item.slug} w${w} reps`).toBeLessThanOrEqual(sch.reps[1]);
              expect(sch.rir).toBeGreaterThanOrEqual(0);
            }
            if (custom) {
              expect(custom.sets.length).toBeGreaterThan(0);
              for (const s of custom.sets) {
                expect(s.reps[0]).toBeLessThanOrEqual(s.reps[1]);
                if (s.pct != null) expect(s.pct).toBeGreaterThan(0);
              }
            }
            // Superset members share a group key with a partner on the same day.
            if (item.group) expect(day.items.filter((x) => x.group === item.group).length, `${p.slug} ${day.name} group ${item.group}`).toBeGreaterThan(1);
          }
        }
        expect(p.weekName(w).name.length).toBeGreaterThan(0);
      }
    }
  });
});
