import { weekdayName } from "@/domain/dates";
import type { DayStatus } from "@/domain/schedule";
import { cn } from "@/lib/cn";

type Day = { date: string; weekday: number; status: DayStatus; name: string | null; dayNumber: number | null };

const STATUS_TEXT: Record<DayStatus, string> = {
  completed: "Done",
  today: "Today",
  upcoming: "Next",
  missed: "Missed",
  rest: "Rest",
  not_scheduled: "—",
};

/* Seven 60 px soft tiles: done in chalk, today outlined and lit, workouts to come quiet, rest days bare. */
const TILE: Record<DayStatus, string> = {
  completed: "border-chalk bg-chalk text-iron-950",
  today: "border-signal bg-app text-signal-strong shadow-halo",
  upcoming: "border-line bg-surface-2 text-ink",
  missed: "border-line-strong bg-transparent text-ink-2",
  rest: "border-line-faint bg-transparent text-ink-3",
  not_scheduled: "border-line-faint bg-transparent text-ink-3",
};

/**
 * The week as seven tiles. Status is also in each tile's accessible name so it never depends
 * on colour alone.
 */
export function WeekStrip({ days, className }: { days: Day[]; className?: string }) {
  return (
    <ol className={cn("grid grid-cols-7 gap-1", className)} aria-label="This week">
      {days.map((d) => {
        const label = `${weekdayName(d.weekday, true)}: ${d.name ?? (d.status === "rest" ? "Rest day" : "Not scheduled")}, ${STATUS_TEXT[d.status]}`;
        const text = d.status === "upcoming" ? shortName(d.name) || "Next" : d.status === "not_scheduled" ? "" : STATUS_TEXT[d.status];
        return (
          <li key={d.date} aria-label={label} className={cn("flex h-[60px] min-w-0 flex-col justify-between rounded-soft border px-1.5 py-2", TILE[d.status])}>
            <span className="text-[10px] font-bold uppercase tracking-[0.06em]">{weekdayName(d.weekday).slice(0, 3)}</span>
            {/* 75 % width so "Deadlift" fits a 46 px tile at 375–390 instead of clipping (QA V-28). */}
            <span className="line-clamp-2 text-[10px] font-semibold leading-[1.15] font-semicondensed [overflow-wrap:anywhere]">{text}</span>
          </li>
        );
      })}
    </ol>
  );
}

function shortName(name: string | null) {
  if (!name) return "";
  // "Upper A — Bench" -> "Upper A"
  return name.split(" — ")[0];
}
