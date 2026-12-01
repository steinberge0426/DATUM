import { Card, Chip, ProgressBar } from "@/components/ui/primitives";
import { progressAgainst, type Macros } from "@/domain/nutrition";
import { cn } from "@/lib/cn";
import { fmtG, fmtKcal } from "./format";
import { TargetsButton, type TargetsSheetProps } from "./targets-sheet";

type Props = {
  totals: Macros;
  targets: Macros | null;
  isToday: boolean;
  targetsSheet: Omit<TargetsSheetProps, "label" | "variant">;
};

export function DailySummary({ totals, targets, isToday, targetsSheet }: Props) {
  return (
    <Card className="px-5 pb-6 pt-5" aria-labelledby="daily-summary-title">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id="daily-summary-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          {isToday ? "Today so far" : "Day total"}
        </h2>
        {targets ? <TargetsButton {...targetsSheet} label="Edit targets" variant="quiet" className="-mr-3" /> : null}
      </div>

      {targets ? (
        <>
          <CaloriesBlock value={totals.calories} target={targets.calories} />
          <div className="mt-6 grid grid-cols-3 gap-4">
            <MacroBlock name="Protein" value={totals.proteinG} target={targets.proteinG} overIsFine accent />
            <MacroBlock name="Carbs" value={totals.carbsG} target={targets.carbsG} />
            <MacroBlock name="Fat" value={totals.fatG} target={targets.fatG} />
          </div>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 lg:grid-cols-2">
            <Plain label="Calories" value={fmtKcal(totals.calories)} unit="kcal" />
            <Plain label="Protein" value={fmtG(totals.proteinG)} unit="g" />
            <Plain label="Carbs" value={fmtG(totals.carbsG)} unit="g" />
            <Plain label="Fat" value={fmtG(totals.fatG)} unit="g" />
          </dl>
          <div className="mt-6 border-t border-line pt-5">
            <p className="text-display text-[28px] text-ink">Set daily targets</p>
            <p className="mt-2.5 max-w-[34ch] text-sm leading-relaxed text-ink-2">Add a calorie and macro target to see what is left each day and how the week balances out.</p>
            <TargetsButton {...targetsSheet} label="Set targets" variant="primary" className="mt-4" />
          </div>
        </>
      )}
    </Card>
  );
}

function CaloriesBlock({ value, target }: { value: number; target: number }) {
  const p = progressAgainst(value, target);
  const over = p.over > 0;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <p className="text-label text-ink-2">Calories</p>
        {over ? <Chip tone="warn">Over target</Chip> : null}
      </div>
      <p className="text-display mt-2 text-[64px] text-ink tnum sm:text-[88px]">
        <span className="sr-only">Calories: </span>
        {fmtKcal(p.value)}
        <span className="ml-1 font-semicondensed text-[22px] font-extrabold text-ink-3">/ {fmtKcal(target)}</span>
      </p>
      <ProgressBar value={Math.min(p.value, target)} max={target} label="Calories against target" tone="chalk" className="mt-4 h-1.5" />
      <p className={cn("mt-2.5 text-[13px] font-bold uppercase tracking-[0.02em] tnum", over ? "text-warn" : "text-ink-2")}>
        {over ? `${fmtKcal(p.over)} kcal over your target` : p.remaining === 0 ? "Right on target" : `${fmtKcal(p.remaining)} kcal left`}
      </p>
    </div>
  );
}

function MacroBlock({ name, value, target, overIsFine = false, accent = false }: { name: string; value: number; target: number; overIsFine?: boolean; accent?: boolean }) {
  const p = progressAgainst(value, target);
  const over = p.over > 0;
  const status = over
    ? overIsFine
      ? `Target reached, ${fmtG(p.over)} g over`
      : `${fmtG(p.over)} g over target`
    : p.remaining === 0 || (overIsFine && p.remaining < 0.5)
      ? "Target reached"
      : `${fmtG(p.remaining)} g left`;
  return (
    <div className="min-w-0">
      <p className="text-label text-ink-2">{name}</p>
      <p className="mt-1.5 font-condensed text-[32px] font-black leading-[0.9] tnum text-ink">
        {fmtG(p.value)}
        <span className="ml-1 whitespace-nowrap text-[12px] font-bold text-ink-3" style={{ fontStretch: "100%" }}>
          / {fmtG(target)}g
        </span>
      </p>
      <ProgressBar value={Math.min(p.value, target)} max={target} label={`${name} against target`} tone={accent ? "signal" : "chalk"} className="mt-2.5 h-1" />
      <p className={cn("mt-2 text-[11px] font-bold uppercase tracking-[0.02em] tnum", over && !overIsFine ? "text-warn" : "text-ink-2")}>{status}</p>
    </div>
  );
}

function Plain({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1.5 font-condensed text-[32px] font-black leading-[0.9] tnum text-ink">
        {value}
        <span className="ml-1 text-[12px] font-bold uppercase text-ink-3" style={{ fontStretch: "100%" }}>
          {unit}
        </span>
      </dd>
    </div>
  );
}
