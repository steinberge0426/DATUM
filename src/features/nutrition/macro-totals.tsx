import type { Macros } from "@/domain/nutrition";
import { fmtG, fmtKcal } from "./format";

/** Four-up totals panel used in the add and edit sheets. Updates are announced. */
export function MacroTotals({ totals }: { totals: Macros }) {
  return (
    <dl className="grid grid-cols-4 gap-3 rounded-soft border border-line bg-surface-2 px-4 py-3.5" aria-live="polite">
      <Total label="Calories" value={fmtKcal(totals.calories)} unit="kcal" />
      <Total label="Protein" value={fmtG(totals.proteinG)} unit="g" />
      <Total label="Carbs" value={fmtG(totals.carbsG)} unit="g" />
      <Total label="Fat" value={fmtG(totals.fatG)} unit="g" />
    </dl>
  );
}

function Total({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1.5 font-condensed text-[26px] font-black leading-[0.9] tnum text-ink">
        {value}
        <span className="ml-0.5 text-[11px] font-bold uppercase text-ink-3" style={{ fontStretch: "100%" }}>
          {unit}
        </span>
      </dd>
    </div>
  );
}
