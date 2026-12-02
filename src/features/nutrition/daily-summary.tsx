import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { PlasmaBlob } from "@/components/ui/plasma";
import { Card, ProgressBar, SectionHeading } from "@/components/ui/primitives";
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

const unitStyle = { fontStretch: "100%" } as const;
/* The board's table heads: 10 px at 85 % width. */
const head = (text: string) => <span className="font-nav text-[10px] tracking-[0.06em]">{text}</span>;

const MACRO_COLS: Column[] = [
  { key: "macro", head: "", align: "left" },
  { key: "eaten", head: head("Eaten"), track: "56px" },
  { key: "target", head: head("Target"), track: "56px" },
  { key: "left", head: head("Left"), track: "56px" },
];

/** The "Today so far" card: the calorie figure is the screen's one emitter, the macros a small table. */
export function DailySummary({ totals, targets, isToday, targetsSheet }: Props) {
  return (
    <Card className="relative isolate overflow-hidden p-4 [transform:translateZ(0)]" aria-labelledby="daily-summary-title">
      {targets ? <PlasmaBlob className="-left-[50px] -top-5" style={{ width: 260, height: 180 }} blur={28} /> : null}
      <div className="relative">
        <SectionHeading
          id="daily-summary-title"
          title={isToday ? "Today so far" : "Day total"}
          rule={false}
          hint={targets ? <TargetsButton {...targetsSheet} label="Edit targets" variant="quiet" className="-my-3 -mr-2.5 h-11 px-2.5 text-hint normal-case tracking-normal" /> : undefined}
        />

        {targets ? (
          <>
            <CaloriesBlock value={totals.calories} target={targets.calories} />
            <DataTable as="ul" columns={MACRO_COLS} label="Protein, carbs and fat: eaten, target and left" className="mt-4">
              <MacroRow name="Protein" dot="bg-macro-protein" value={totals.proteinG} target={targets.proteinG} overIsFine />
              <MacroRow name="Carbs" dot="bg-macro-carbs" value={totals.carbsG} target={targets.carbsG} />
              <MacroRow name="Fat" dot="bg-macro-fat" value={totals.fatG} target={targets.fatG} />
            </DataTable>
          </>
        ) : (
          <>
            <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 lg:grid-cols-2">
              <Plain label="Calories" value={fmtKcal(totals.calories)} unit="kcal" />
              <Plain label="Protein" value={fmtG(totals.proteinG)} unit="g" />
              <Plain label="Carbs" value={fmtG(totals.carbsG)} unit="g" />
              <Plain label="Fat" value={fmtG(totals.fatG)} unit="g" />
            </dl>
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-[15px] font-extrabold text-ink">Set daily targets</p>
              <p className="mt-1.5 max-w-[34ch] text-[13px] leading-relaxed text-ink-2">Add a calorie and macro target to see what is left each day and how the week balances out.</p>
              <TargetsButton {...targetsSheet} label="Set targets" variant="primary" className="mt-3.5" />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function CaloriesBlock({ value, target }: { value: number; target: number }) {
  const p = progressAgainst(value, target);
  const over = p.over > 0;
  return (
    <div>
      <p className="mt-3.5 text-label text-ink-2">Calories</p>
      <p className="mt-2 whitespace-nowrap text-figure text-lit text-[72px] text-ink">
        {fmtKcal(p.value)}
        <span className="ml-2 font-semicondensed text-[20px] font-extrabold text-ink-2 [text-shadow:none]">/ {fmtKcal(target)}</span>
      </p>
      <ProgressBar value={Math.min(p.value, target)} max={target} label="Calories against target" tone="signal" lit className="mt-3.5 h-1" />
      <p className={cn("mt-2.5 text-[13px] font-semibold tnum", over ? "text-warn" : "text-iron-200")}>
        {over ? `${fmtKcal(p.over)} kcal over your target` : p.remaining === 0 ? "Right on target" : `${fmtKcal(p.remaining)} kcal left`}
      </p>
    </div>
  );
}

function MacroRow({ name, dot, value, target, overIsFine = false }: { name: string; dot: string; value: number; target: number; overIsFine?: boolean }) {
  const p = progressAgainst(value, target);
  const over = p.over > 0;
  return (
    <TableRow columns={MACRO_COLS} className="min-h-11 py-2.5" style={{ backgroundColor: "var(--bg)" }}>
      <Cell column={MACRO_COLS[0]} className="flex items-center gap-2 whitespace-nowrap text-[13px] font-bold leading-none text-ink">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-[4px]", dot)} />
        {name}
      </Cell>
      <Cell column={MACRO_COLS[1]} className="whitespace-nowrap font-semicondensed text-[16px] font-extrabold leading-none text-ink tnum">
        {fmtG(p.value)}
        <span className="text-[11px] font-semibold text-ink-2" style={unitStyle}>
          {" "}
          g
        </span>
      </Cell>
      <Cell column={MACRO_COLS[2]} className="whitespace-nowrap text-[12px] font-semibold leading-none text-iron-200 tnum">
        {fmtG(target)} g
      </Cell>
      <Cell column={MACRO_COLS[3]} className={cn("whitespace-nowrap text-[12px] font-semibold leading-none tnum", over && !overIsFine ? "text-warn" : "text-ink-2")}>
        {over ? `${fmtG(p.over)} g over` : `${fmtG(p.remaining)} g`}
      </Cell>
    </TableRow>
  );
}

function Plain({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div>
      <dt className="text-label text-ink-2">{label}</dt>
      <dd className="mt-1.5 text-figure text-[32px] text-ink">
        {value}
        <span className="ml-1 text-[12px] font-semibold uppercase text-ink-2" style={unitStyle}>
          {unit}
        </span>
      </dd>
    </div>
  );
}
