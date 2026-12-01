import Link from "next/link";
import { formatDateLabel } from "@/domain/dates";
import { fromKg, weightUnit, type UnitSystem } from "@/domain/units";
import type { WorkoutListItem } from "@/server/services/history";
import { cn } from "@/lib/cn";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "2026-12-01" → "12.01": the date block the journal rows lead with. */
function dayStamp(date: string) {
  return date.slice(5).replace("-", ".");
}

/**
 * Finished sessions as a journal: one block per month under a 2px chalk rule, then a row
 * per session with the date block, the name and its three figures.
 */
export function WorkoutList({ items, units, today }: { items: WorkoutListItem[]; units: UnitSystem; today: string }) {
  const unit = weightUnit(units).toUpperCase();
  const months: { key: string; items: WorkoutListItem[] }[] = [];
  for (const w of items) {
    const key = w.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.key === key) last.items.push(w);
    else months.push({ key, items: [w] });
  }

  return (
    <div>
      {months.map((m) => {
        const title = formatDateLabel(`${m.key}-01`, { month: "long", year: "numeric" });
        return (
          <section key={m.key} aria-label={title}>
            <div className="flex items-baseline justify-between gap-3 border-t-2 border-chalk py-3.5">
              <h3 className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-ink">{title}</h3>
            </div>
            <ol className="border-t border-line">
              {m.items.map((w) => {
                const min = w.durationSec ? Math.max(1, Math.round(w.durationSec / 60)) : null;
                const context = [w.programName ? `${w.programName}${w.weekNumber ? ` · week ${w.weekNumber}, day ${w.dayNumber}` : ""}` : "Open session", w.muscleGroups.join(" / ")]
                  .filter(Boolean)
                  .join(" — ");
                return (
                  <li key={w.id} className="border-b border-line">
                    <Link href={`/history/${w.id}`} className={cn("grid grid-cols-[76px_minmax(0,1fr)] gap-3 py-4 transition-colors hover:bg-surface active:bg-surface-2", w.date === today && "bar-left pl-3")}>
                      <time dateTime={w.date} className="font-condensed text-[30px] font-black leading-[0.9] text-ink-2 tnum">
                        {dayStamp(w.date)}
                      </time>
                      <span className="min-w-0">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate font-condensed text-[30px] font-black uppercase leading-[0.9] text-ink">{w.name}</span>
                          {w.prCount > 0 ? (
                            <span className="shrink-0 text-label text-signal-soft tnum">
                              {w.prCount} PR{w.prCount === 1 ? "" : "S"}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1.5 block truncate text-[12px] text-ink-3">{context}</span>
                        <dl className="mt-2.5 grid grid-cols-3 gap-2 text-[12px] font-bold uppercase tracking-[0.04em] text-ink-2">
                          <Fact label="Duration" short="Min" value={min != null ? String(min) : "—"} />
                          <Fact label="Working sets" short="Sets" value={String(w.sets)} />
                          <Fact label="Volume" short={unit} value={nf0.format(fromKg(w.volumeKg, units))} />
                        </dl>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function Fact({ label, short, value }: { label: string; short: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1">
      <dt>
        <span aria-hidden>{short}</span>
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="font-semicondensed text-[20px] font-black leading-none text-ink tnum">{value}</dd>
    </div>
  );
}
