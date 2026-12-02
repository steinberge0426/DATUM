import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDateLabel, weekdayName, type ISODate } from "@/domain/dates";
import { monthGrid } from "@/domain/trends";
import { cn } from "@/lib/cn";

/**
 * Month calendar. Training days are marked with a filled tile and a square mark (shape, not
 * just colour) and link to the workout; screen readers get the workout names.
 */
export function MonthCalendar({
  month,
  today,
  weekStartsOn,
  days,
  prevHref,
  nextHref,
}: {
  month: string;
  today: ISODate;
  weekStartsOn: number;
  days: Map<ISODate, { id: string; name: string }[]>;
  prevHref: string;
  nextHref: string | null;
}) {
  const cells = monthGrid(month, weekStartsOn);
  const headers = Array.from({ length: 7 }, (_, i) => {
    const iso = ((weekStartsOn + i + 6) % 7) + 1; // 0=Sun start -> 7, 1=Mon start -> 1
    return weekdayName(iso);
  });
  const total = [...days.values()].reduce((a, l) => a + l.length, 0);
  const title = formatDateLabel(`${month}-01`, { month: "long", year: "numeric" });
  const navClass = "inline-flex size-11 items-center justify-center rounded-soft border border-line text-ink transition-colors hover:border-line-strong hover:bg-surface-3";

  return (
    <div>
      <div className="mb-4 flex items-end justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-extrabold uppercase tracking-[0.12em] text-ink" id="calendar-title">
            {title}
          </h2>
          <p className="mt-1 text-label text-ink-2 tnum">
            {total === 0 ? "No sessions" : `${total} session${total === 1 ? "" : "s"}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={prevHref} scroll={false} aria-label="Previous month" title="Previous month" className={navClass}>
            <ChevronLeft className="size-5" />
          </Link>
          {nextHref ? (
            <Link href={nextHref} scroll={false} aria-label="Next month" title="Next month" className={navClass}>
              <ChevronRight className="size-5" />
            </Link>
          ) : (
            <span aria-hidden className={cn(navClass, "pointer-events-none opacity-30")}>
              <ChevronRight className="size-5" />
            </span>
          )}
        </div>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-0.5" aria-labelledby="calendar-title">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col" className="pb-2 text-center text-[10px] font-bold uppercase tracking-[0.08em] text-ink-3">
                <abbr title={h} className="no-underline">
                  {h.slice(0, 2)}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: cells.length / 7 }, (_, row) => (
            <tr key={row}>
              {cells.slice(row * 7, row * 7 + 7).map((d, i) => {
                if (!d) return <td key={i} />;
                const list = days.get(d) ?? [];
                const isToday = d === today;
                const dayNum = Number(d.slice(8));
                const label = `${formatDateLabel(d, { weekday: "long", month: "long", day: "numeric" })}${isToday ? ", today" : ""}${
                  list.length ? `: ${list.map((w) => w.name).join(", ")}` : ""
                }`;
                const inner = (
                  <>
                    <span className={cn("font-semicondensed text-[15px] font-black leading-none tnum", isToday && "underline decoration-signal decoration-2 underline-offset-4")}>{dayNum}</span>
                    {list.length ? (
                      <span className="flex gap-0.5" aria-hidden>
                        {list.slice(0, 3).map((w) => (
                          <span key={w.id} className="size-1.5 bg-signal" />
                        ))}
                      </span>
                    ) : (
                      <span className="h-1.5" aria-hidden />
                    )}
                  </>
                );
                const base = "flex h-11 w-full flex-col items-center justify-center gap-1 rounded-soft";
                return (
                  <td key={d} className="p-0">
                    {list.length ? (
                      <Link href={`/history/${list[0].id}`} aria-label={label} className={cn(base, "border border-signal/35 bg-signal/12 text-ink transition-colors hover:bg-signal/20")}>
                        {inner}
                      </Link>
                    ) : (
                      <span className={cn(base, "bg-surface-2", d > today ? "text-ink-3" : "text-ink-2")}>{inner}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
