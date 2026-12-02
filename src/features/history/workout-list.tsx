import Link from "next/link";
import { formatDateLabel } from "@/domain/dates";
import { fromKg, type UnitSystem, weightUnit } from "@/domain/units";
import type { WorkoutListItem } from "@/server/services/history";
import { Cell, DataTable, TableRow, tableTemplate, type Column } from "@/components/ui/data-table";
import { Chip, SectionHeading } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const figure = "text-[16px] font-extrabold leading-none font-semicondensed tnum";
/** The board's 10 px column heads: narrower type that may run a pixel past a 48 px column rather than ellipsise. */
export const DENSE_HEAD = "[&>[role=row]]:text-[10px] [&>[role=row]]:tracking-[0.06em] [&>[role=row]]:font-nav [&>[role=row]>span]:overflow-visible";

/** The board's six columns: DAY / WORKOUT / RECORDS / MIN / SETS / LB. */
export function historyColumns(units: UnitSystem): Column[] {
  return [
    { key: "day", head: "Day", track: "26px" },
    { key: "name", head: "Workout", align: "left" },
    { key: "records", head: "Records", track: "48px" },
    { key: "min", head: "Min", track: "30px" },
    { key: "sets", head: "Sets", track: "30px" },
    { key: "volume", head: weightUnit(units), track: "50px" },
  ];
}

/** "Upper A — Bench, Friday, January 16. Week 5, day 4. 81 minutes, 22 sets, 18,480 lb lifted, 1 record. Tap for its sets." */
export function workoutRowLabel(w: WorkoutListItem, units: UnitSystem): string {
  const date = formatDateLabel(w.date, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const min = w.durationSec ? Math.max(1, Math.round(w.durationSec / 60)) : null;
  const parts = [`${w.name}, ${date}.`];
  if (w.weekNumber) parts.push(`Week ${w.weekNumber}, day ${w.dayNumber}.`);
  const facts = [
    min != null ? `${min} ${min === 1 ? "minute" : "minutes"}` : null,
    `${w.sets} ${w.sets === 1 ? "set" : "sets"}`,
    `${nf0.format(fromKg(w.volumeKg, units))} ${weightUnit(units)} lifted`,
    w.prCount ? `${w.prCount} ${w.prCount === 1 ? "record" : "records"}` : null,
  ].filter(Boolean);
  parts.push(`${facts.join(", ")}.`);
  parts.push("Tap for its sets.");
  return parts.join(" ");
}

/**
 * "Bench — Bench press" as the day's name on one line and its lift on a quiet second line, so a
 * long catalogue name is read in full instead of ellipsised in the 150 px column (QA V-31).
 */
function WorkoutName({ name }: { name: string }) {
  const i = name.indexOf(" — ");
  if (i < 0) return <span className="block truncate">{name}</span>;
  return (
    <>
      <span className="block truncate">{name.slice(0, i)}</span>
      <span className="mt-0.5 block truncate text-[11px] font-semibold text-ink-2">{name.slice(i + 3)}</span>
    </>
  );
}

/**
 * The journal: one section per month with its heading and count, then a compact table where every
 * row is a link to the workout's sets. The record count is the one fact that differs between rows,
 * so it is the one chip.
 */
export function WorkoutList({ items, units, monthCounts }: { items: WorkoutListItem[]; units: UnitSystem; monthCounts?: Map<string, number> }) {
  const months: { key: string; items: WorkoutListItem[] }[] = [];
  for (const w of items) {
    const key = w.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.key === key) last.items.push(w);
    else months.push({ key, items: [w] });
  }
  const cols = historyColumns(units);

  return (
    <div className="flex flex-col gap-[26px]">
      {months.map((m) => {
        const title = formatDateLabel(`${m.key}-01`, {
          month: "long",
          year: "numeric",
        });
        const n = monthCounts?.get(m.key) ?? m.items.length;
        return (
          <section key={m.key} aria-label={title}>
            <SectionHeading as="h3" title={title} hint={`${n} ${n === 1 ? "workout" : "workouts"}. Tap one for its sets.`} />
            <DataTable as="ol" label={`Workouts in ${title}`} columns={cols} className={cn("mt-3.5 [&>[role=row]]:gap-x-1.5 [&>[role=row]]:px-3", DENSE_HEAD)}>
              {m.items.map((w) => {
                const min = w.durationSec ? Math.max(1, Math.round(w.durationSec / 60)) : null;
                return (
                  <TableRow key={w.id} columns={cols} interactive className="block p-0">
                    <Link
                      href={`/history/${w.id}`}
                      aria-label={workoutRowLabel(w, units)}
                      className="grid min-h-[52px] items-center gap-x-1.5 px-3 py-2.5 whitespace-nowrap text-ink no-underline"
                      style={{ gridTemplateColumns: tableTemplate(cols) }}
                    >
                      <Cell column={cols[0]}>
                        <time dateTime={w.date} className={cn(figure, "text-ink-2")}>
                          {Number(w.date.slice(8))}
                        </time>
                      </Cell>
                      <Cell column={cols[1]} className="text-[13px] font-bold leading-[1.25] font-cta">
                        <WorkoutName name={w.name} />
                      </Cell>
                      <Cell column={cols[2]} className="flex justify-center">
                        {w.prCount > 0 ? (
                          <Chip tone="signal" className="h-[30px] min-w-10 px-2 text-[13px] font-extrabold">
                            {w.prCount}
                          </Chip>
                        ) : null}
                      </Cell>
                      <Cell column={cols[3]} className={figure}>
                        {min != null ? min : "—"}
                      </Cell>
                      <Cell column={cols[4]} className={figure}>
                        {w.sets}
                      </Cell>
                      <Cell column={cols[5]} className={figure}>
                        {nf0.format(fromKg(w.volumeKg, units))}
                      </Cell>
                    </Link>
                  </TableRow>
                );
              })}
            </DataTable>
          </section>
        );
      })}
    </div>
  );
}
