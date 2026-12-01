import { GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";

export const LOCATION_LABEL: Record<string, string> = {
  commercial_gym: "Commercial gym",
  home_gym: "Home gym",
  minimal: "Minimal equipment",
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
