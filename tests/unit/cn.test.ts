import { describe, expect, it } from "vitest";
import { cn } from "@/lib/cn";

/*
 * tailwind-merge only dedupes classes it knows. These pin the custom groups registered in cn.ts:
 * without them a primitive's `className` override would silently lose (`rounded-xs rounded-soft`
 * keeps both) or a typography utility would be dropped (`text-heading` read as a text colour).
 */
describe("cn", () => {
  it("lets a later custom radius win over an earlier one", () => {
    expect(cn("rounded-xs", "rounded-soft")).toBe("rounded-soft");
    expect(cn("rounded-t-lg", "rounded-t-soft")).toBe("rounded-t-soft");
    expect(cn("rounded-soft", "rounded-bar")).toBe("rounded-bar");
  });

  it("lets a later named shadow win over an earlier one", () => {
    expect(cn("shadow-cta", "shadow-hot")).toBe("shadow-hot");
    expect(cn("shadow-raise", "shadow-float")).toBe("shadow-float");
  });

  it("keeps typography utilities next to a text colour", () => {
    expect(cn("text-heading", "text-ink")).toBe("text-heading text-ink");
    expect(cn("text-figure text-[40px]", "text-signal")).toBe("text-figure text-[40px] text-signal");
    expect(cn("text-display", "text-eyebrow")).toBe("text-eyebrow");
  });

  it("keeps a width-axis utility next to a font family and dedupes within the axis", () => {
    expect(cn("font-nav", "font-sans")).toBe("font-nav font-sans");
    expect(cn("font-condensed", "font-cta")).toBe("font-cta");
  });

  it("treats text-lit as its own group", () => {
    expect(cn("text-lit", "text-ink")).toBe("text-lit text-ink");
  });
});
