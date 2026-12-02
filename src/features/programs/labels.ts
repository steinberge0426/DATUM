import { GOAL_LABEL, LEVEL_LABEL, phaseWord } from "@/lib/format";

export const LOCATION_LABEL: Record<string, string> = {
  commercial_gym: "Commercial gym",
  home_gym: "Home gym",
  minimal: "Minimal equipment",
};

/** One-word goal, the way the library's filter chips and rows tag a plan. Falls back to the full label. */
export const GOAL_SHORT: Record<string, string> = {
  get_stronger: "Strength",
  build_muscle: "Muscle",
  lose_fat: "Fat loss",
  general_fitness: "Fitness",
  athletic: "Athletic",
};

export const GOAL_OPTIONS = Object.entries(GOAL_LABEL).map(([value, label]) => ({ value, label }));
export const LEVEL_OPTIONS = Object.entries(LEVEL_LABEL).map(([value, label]) => ({ value, label }));
export const DAY_OPTIONS = [2, 3, 4, 5, 6].map((d) => ({ value: String(d), label: `${d} days` }));
export const EQUIPMENT_SETUP_OPTIONS = [
  { value: "minimal", label: "Minimal equipment" },
  { value: "full", label: "Full gym" },
];
export const DURATION_OPTIONS = [6, 8, 12].map((w) => ({ value: String(w), label: `Up to ${w} weeks` }));

/** Only well-formed hex colours from the catalogue reach inline styles. */
export function safeAccent(accent: string | null | undefined): string | null {
  return accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : null;
}

/**
 * Consecutive weeks with the same (plain) phase word fold into one block, so a 12-week program
 * reads Build 1–3, Easy 4, Load 5–7, Easy 8, Intensify 9–11, Test 12 on the timeline.
 */
export function phaseBlocks(weeks: { weekNumber: number; name: string | null; isDeload?: boolean | null }[]): { label: string; span: number; easy: boolean; start: number }[] {
  const out: { label: string; span: number; easy: boolean; start: number }[] = [];
  for (const w of [...weeks].sort((a, b) => a.weekNumber - b.weekNumber)) {
    const label = phaseWord(w.name, w.isDeload) || "Week";
    const easy = label === "Easy";
    const last = out[out.length - 1];
    if (last && last.label === label && last.easy === easy && last.start + last.span === w.weekNumber) last.span++;
    else out.push({ label, span: 1, easy, start: w.weekNumber });
  }
  return out;
}

/** "Learn the lifts, 4 weeks; Build, 4 weeks; Grind, 4 weeks" — the phase line read aloud. */
export function phaseSentence(blocks: { label: string; span: number }[]): string {
  return blocks.map((b) => `${b.label}, ${b.span === 1 ? "1 week" : `${b.span} weeks`}`).join("; ");
}

/**
 * Whether a block's name fits inside its share of a 322 px phase line: three weeks of twelve, or a
 * short word over at least 26 px. Blocks that do not fit stay unnamed (Easy is always short enough).
 */
export function phaseLabelFits(block: { label: string; span: number; easy: boolean }, totalWeeks: number): boolean {
  if (block.easy) return true;
  return (block.span * 12) / totalWeeks >= 3 || (block.label.length <= 4 && (block.span * 322) / totalWeeks >= 26);
}

/** "For intermediates who want to get stronger." */
export function forLine(goal: string | null | undefined, level: string | null | undefined): string {
  const who = level === "beginner" ? "beginners" : level === "advanced" ? "advanced lifters" : "intermediates";
  const want = GOAL_VERB[goal ?? ""] ?? "train";
  return `For ${who} who want to ${want}.`;
}

const GOAL_VERB: Record<string, string> = {
  build_muscle: "build muscle",
  get_stronger: "get stronger",
  lose_fat: "lose fat",
  general_fitness: "get fit",
  athletic: "train for sport",
};

/** A day's name mid-sentence: "Lower Power" → "lower power", "Full Body A" → "full body A", "Squat & Bench" → "squat and bench". */
export function dayWords(name: string): string {
  return name
    .replace(/\s*&\s*/g, " and ")
    .trim()
    .split(/\s+/)
    .map((w) => (/^[A-Z]$/.test(w) ? w : w.toLowerCase()))
    .join(" ");
}

/**
 * "12 weeks, 3 days a week, two days you alternate: day A, day B." / "8 weeks, 4 days a week: lower
 * power, upper power, hinge and conditioning, upper volume." The one fact line under a library row.
 */
export function daysLine(weeks: number, daysPerWeek: number, dayNames: string[]): string {
  const lead = `${weeks} weeks, ${daysPerWeek} ${daysPerWeek === 1 ? "day" : "days"} a week`;
  // "Day A, Day B, Day A" is two days you alternate, not three.
  const unique = dayNames.filter((n, i) => dayNames.indexOf(n) === i);
  if (!unique.length) return `${lead}.`;
  const alternate = unique.length === 2 && unique.length < daysPerWeek;
  return `${lead}${alternate ? ", two days you alternate: " : ": "}${unique.map(dayWords).join(", ")}.`;
}

/** "Lower A, the squat day." from "Lower A — Squat"; a day without a focus is just its name. */
export function nextUpWords(dayName: string): string {
  const [name, ...rest] = dayName.split(" — ");
  const focus = rest.join(" — ").trim();
  return focus ? `${name.trim()}, the ${dayWords(focus)} day.` : `${name.trim()}.`;
}

/** "Monday, Tuesday, Thursday and Friday" from a list of names. */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Four workouts a week" — small counts as words, the way the recommendation card reads them. */
export function countWord(n: number): string {
  return ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"][n] ?? String(n);
}

/** One 24-unit line icon per goal (1.8 stroke, round caps), as drawn on the Programs board. */
export const GOAL_ICON: Record<string, { label: string; d: string }> = {
  get_stronger: { label: "Strength", d: "M2 12h20M5.5 7.5v9M9 9.5v5M15 9.5v5M18.5 7.5v9" },
  build_muscle: { label: "Build muscle", d: "M9 12h6M6 7.5v9M18 7.5v9M3.5 9.5v5M20.5 9.5v5" },
  lose_fat: { label: "Lose fat", d: "M12 3.5c1 3.2 4.5 5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-1.8.7-3.2 1.8-4.4.3 1.6 1 2.6 2 3C11 9.2 11.6 6.4 12 3.5z" },
  general_fitness: { label: "General fitness", d: "M3 12h4.5l2.5-6 4 12 2.5-6H21" },
  athletic: { label: "Athletic", d: "M13.5 2.5L5 13.5h6.5l-1 8 8.5-11h-6.5z" },
};
