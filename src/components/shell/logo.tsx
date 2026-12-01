import { cn } from "@/lib/cn";

/*
 * DATUM brand. Hand-drawn paths (no font dependency), one colour via currentColor.
 * Masters: public/brand/*.svg. Keep the geometry in step with those files.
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

/** Nav wordmark: DATUM with the notch in the A, no stencil split (reads at 16–24px). */
export function Wordmark({ className, split = false }: { className?: string; split?: boolean }) {
  return (
    <svg viewBox="0 0 396 100" className={cn("h-5 w-auto shrink-0", className)} fill="currentColor" role="img" aria-label="DATUM">
      {split ? (
        <>
              <g>
                <path d="M0 0H42A30 30 0 0 1 72 30V47H48V34A10 10 0 0 0 38 24H26V47H0Z" />
                <path transform="translate(76 0)" d="M22 0H48L58.34 47H39.35L35 27.3L30.65 47H11.66Z" />
                <path transform="translate(150 0)" d="M2 0H64V24H46V47H20V24H2Z" />
                <path transform="translate(218 0)" d="M0 0H26V47H0ZM44 0H70V47H44Z" />
                <path transform="translate(296 0)" d="M0 0H26L46.14 47H53.86L74 0H100V47H76V44L74.5 47H25.5L24 44V47H0Z" />
              </g>
              <g>
                <path d="M0 53H26V76H38A10 10 0 0 0 48 66V53H72V70A30 30 0 0 1 42 100H0Z" />
                <path transform="translate(76 0)" fillRule="evenodd" d="M10.34 53H59.66L70 100H51L47.9 86H22.1L19 100H0ZM29.33 53H40.67L43.1 64L35 77.9L26.9 64Z" />
                <path transform="translate(150 0)" d="M20 53H46V100H20Z" />
                <path transform="translate(218 0)" d="M0 53H26V70A9 9 0 0 0 44 70V53H70V72A28 28 0 0 1 42 100H28A28 28 0 0 1 0 72Z" />
                <path transform="translate(296 0)" d="M0 53H24V100H0ZM76 53H100V100H76ZM28.5 53H48.72L50 56L51.28 53H71.5L56 84H44Z" />
              </g>
        </>
      ) : (
        <g>
              <path fillRule="evenodd" d="M0 0H42A30 30 0 0 1 72 30V70A30 30 0 0 1 42 100H0ZM26 24H38A10 10 0 0 1 48 34V66A10 10 0 0 1 38 76H26Z" />
              <path transform="translate(76 0)" fillRule="evenodd" d="M22 0H48L70 100H51L47.9 86H22.1L19 100H0ZM35 27.3L43.1 64L35 77.9L26.9 64Z" />
              <path transform="translate(150 0)" fillRule="evenodd" d="M2 0H64V24H46V100H20V24H2Z" />
              <path transform="translate(218 0)" fillRule="evenodd" d="M0 0H26V70A9 9 0 0 0 44 70V0H70V72A28 28 0 0 1 42 100H28A28 28 0 0 1 0 72Z" />
              <path transform="translate(296 0)" fillRule="evenodd" d="M0 0H26L50 56L74 0H100V100H76V44L56 84H44L24 44V100H0Z" />
        </g>
      )}
    </svg>
  );
}

/**
 * Logo as used in headers and sidebars: the nav wordmark alone (the word carries the mark).
 * `compact` renders only the mark (icon tiles, tight spaces). `split` is the full system
 * wordmark for splash/auth panels at 160px and wider.
 */
export function Logo({ className, compact = false, split = false }: { className?: string; compact?: boolean; split?: boolean }) {
  if (compact) return <Mark className={cn("size-6 text-ink", className)} title="DATUM" />;
  return <Wordmark split={split} className={cn("h-5 text-ink", className)} />;
}
