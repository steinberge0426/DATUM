import { extendTailwindMerge } from "tailwind-merge";

/*
 * tailwind-merge would otherwise read our typography utilities (`text-display`, `text-label`)
 * as text-colour or text-size classes and drop them when a `text-ink-2` follows. Declare them
 * as their own group so they always survive.
 */
const twMerge = extendTailwindMerge<"typography">({
  extend: {
    classGroups: {
      typography: ["text-display", "text-label"],
    },
  },
});

/** Join class names; later Tailwind classes override conflicting earlier ones. */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return twMerge(parts.filter(Boolean).join(" "));
}
