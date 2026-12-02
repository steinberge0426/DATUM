import type { ComponentProps, ElementType } from "react";
import { cn } from "@/lib/cn";

/*
 * The glass dock: the bottom bar that the plasma light bleeds through. Blurred and saturated where
 * the browser can, a solid ground where it cannot. Callers add the positioning (`fixed inset-x-0
 * bottom-0 z-30`) so the e2e selector `nav[aria-label="Main"].fixed` keeps matching.
 */
export function GlassDock({ as: Tag = "div", tone = "glass", className, ...rest }: ComponentProps<"div"> & { as?: ElementType; tone?: "glass" | "soft" }) {
  return (
    <Tag
      className={cn(
        "pb-safe border-t border-glass-line bg-app shadow-dock supports-[backdrop-filter]:backdrop-blur-[18px] supports-[backdrop-filter]:backdrop-saturate-[1.3]",
        tone === "glass" ? "supports-[backdrop-filter]:bg-glass" : "supports-[backdrop-filter]:bg-glass-soft",
        className,
      )}
      {...rest}
    />
  );
}
