import { useId } from "react";
import { cn } from "@/lib/cn";

/*
 * DATUM brand. Hand-drawn paths (no font dependency), one colour via currentColor.
 * Masters: public/brand/*.svg. Keep the geometry in step with those files.
 *
 * The wordmark is the respaced cut from the plasma-glow canvas (2 Dec): one 26-unit stroke, the
 * T tucked over the A's shoulder, even optical gaps, the equilateral notch in the A's crossbar,
 * and the brand's stencil split (a 6-unit gap at mid cap-height) applied as a mask.
 */

/** The mark: a heavy bar with the equilateral notch cut from its top edge. 32-unit grid. */
export function Mark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-5 shrink-0", className)} fill="currentColor" aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <path fillRule="evenodd" d="M2 10h28v12H2zM11 9.5l5 8.66 5-8.66z" />
    </svg>
  );
}

/** The five letters on a 410 × 100 grid. */
export function WordmarkPaths() {
  return (
    <>
      <path fillRule="evenodd" d="M0 0H42A30 30 0 0 1 72 30V70A30 30 0 0 1 42 100H0ZM26 24H38A10 10 0 0 1 48 34V66A10 10 0 0 1 38 76H26Z" />
      <path transform="translate(78 0)" fillRule="evenodd" d="M26 0H50L76 100H52L48 84H28L24 100H0ZM38 28L47 62L38 77.6L29 62Z" />
      <path transform="translate(150 0)" fillRule="evenodd" d="M0 0H62V24H44V100H18V24H0Z" />
      <path transform="translate(224 0)" fillRule="evenodd" d="M0 0H26V65A9 9 0 0 0 44 65V0H70V72A28 28 0 0 1 42 100H28A28 28 0 0 1 0 72Z" />
      <path transform="translate(308 0)" fillRule="evenodd" d="M0 0H26L50 56L74 0H100V100H76V44L56 84H44L24 44V100H0Z" />
    </>
  );
}

/** The wordmark: DATUM with the notched A; `split` (default) cuts the stencil line through it. */
export function Wordmark({ className, split = true }: { className?: string; split?: boolean }) {
  // Several wordmarks mount per page (rail, top bar, fallback); the mask id must be unique and url()-safe.
  const maskId = `wm-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 410 100" className={cn("h-5 w-auto shrink-0", className)} fill="currentColor" role="img" aria-label="DATUM">
      {split ? (
        <>
          <mask id={maskId}>
            <rect width="410" height="100" fill="#fff" />
            <rect y="47" width="410" height="6" fill="#000" />
          </mask>
          <g mask={`url(#${maskId})`}>
            <WordmarkPaths />
          </g>
        </>
      ) : (
        <g>
          <WordmarkPaths />
        </g>
      )}
    </svg>
  );
}

/**
 * Logo as used in headers and sidebars: the wordmark (the word carries the mark).
 * `compact` renders only the mark (icon tiles, tight spaces); `split` is on by default and can be
 * turned off below 16 px tall, where the gap would vanish.
 */
export function Logo({ className, compact = false, split = true }: { className?: string; compact?: boolean; split?: boolean }) {
  if (compact) return <Mark className={cn("size-6 text-ink", className)} title="DATUM" />;
  return <Wordmark split={split} className={cn("h-5 text-ink", className)} />;
}
