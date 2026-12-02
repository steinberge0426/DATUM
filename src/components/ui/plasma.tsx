import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/cn";

/*
 * Plasma glow: the accent emits light. A blurred radial field sits under an element that is
 * already blue (the primary action, this week, a live number) and drifts a few pixels. Nothing
 * new is painted on the UI; the element itself stays sharp and flat. Keep to two or three blobs
 * per screen, one hero. `--glow` (0.3) sets the ceiling; the global reduced-motion rule stops drift.
 */

export function PlasmaBlob({
  motion = "drift",
  blur = 30,
  className,
  style,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & { motion?: "drift" | "breathe" | "none"; blur?: number }) {
  return (
    <div
      aria-hidden="true"
      data-plasma=""
      className={cn(
        "pointer-events-none absolute rounded-full bg-[image:var(--plasma)] opacity-[var(--glow)] mix-blend-screen",
        motion === "drift" && "animate-[var(--animate-drift)]",
        motion === "breathe" && "animate-[var(--animate-breathe)]",
        className,
      )}
      style={{ width: 260, height: 190, filter: `blur(${blur}px)`, ...(style as CSSProperties) }}
      {...rest}
    />
  );
}

/**
 * The container an emitter lives in: clips the field to its soft corners and isolates the blend so
 * the screen-blended blob composes only with this surface. Put the blob first, content after.
 */
export function Emitter({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn("relative isolate overflow-hidden rounded-soft [transform:translateZ(0)]", className)} {...rest} />;
}
