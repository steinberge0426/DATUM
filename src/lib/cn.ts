import { extendTailwindMerge } from "tailwind-merge";

/*
 * tailwind-merge only knows Tailwind's own names. Our custom utilities need declaring so that
 * (a) typography utilities (`text-display`, `text-heading`…) survive a following `text-ink-2`
 * instead of being read as a text colour, (b) `rounded-soft` / `rounded-bar` and the named
 * shadows dedupe against Tailwind's own `rounded-*` / `shadow-*` rather than both being kept, and
 * (c) the width-axis utilities and `text-lit` behave as their own groups.
 */
const twMerge = extendTailwindMerge<"typography" | "stretch" | "glow">({
  extend: {
    theme: {
      radius: ["soft", "bar"],
      shadow: ["cta", "hot", "hero", "halo", "dock", "float", "raise"],
    },
    classGroups: {
      typography: ["text-display", "text-label", "text-heading", "text-hint", "text-meta", "text-eyebrow", "text-figure"],
      stretch: ["font-tight", "font-condensed", "font-semicondensed", "font-expanded", "font-nav", "font-cta"],
      glow: ["text-lit"],
    },
  },
});

/** Join class names; later Tailwind classes override conflicting earlier ones. */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return twMerge(parts.filter(Boolean).join(" "));
}
