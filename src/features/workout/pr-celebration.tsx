"use client";

export type Celebration = { exercise: string; label: string; line: string; e1rm: string | null };

/** The in-workout record banner: shows for a few seconds after a set beats a stored best. */
export function PrCelebration({ c, onClose }: { c: Celebration; onClose: () => void }) {
  return (
    <div role="status" className="relative mb-6 rounded-soft border border-line bg-surface px-5 pb-5 pt-5 shadow-raise animate-[var(--animate-rise)]">
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-signal" />
      <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-signal">New personal record</p>
      <p className="mt-3 text-[14px] font-extrabold uppercase tracking-[0.06em] text-ink">{c.exercise}</p>
      <p className="text-display mt-1.5 text-[64px] tnum">{c.line}</p>
      <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-3.5">
        {c.e1rm ? (
          <div>
            <p className="text-label text-ink-2">Estimated 1-rep max</p>
            <p className="mt-1.5 font-condensed text-[32px] font-black leading-[0.9] tnum">{c.e1rm}</p>
          </div>
        ) : (
          <span />
        )}
        <p className="text-[13px] font-semibold text-ink-2">{c.label}</p>
      </div>
      <button type="button" onClick={onClose} className="text-label absolute right-2 top-2 h-11 px-3 text-ink-3 transition-colors hover:text-ink">
        Dismiss
      </button>
    </div>
  );
}
