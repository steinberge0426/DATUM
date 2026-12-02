import { Check, Minus, X } from "lucide-react";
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

/**
 * Seven days, each a "plate" whose fill encodes status. Status is also given in text
 * and icon form so it never depends on colour alone.
 */
export function WeekStrip({ days }: { days: Day[] }) {
  return (
    <ol className="grid grid-cols-7 gap-1 sm:gap-1.5" aria-label="This week">
      {days.map((d) => {
        const label = `${weekdayName(d.weekday, true)}: ${d.name ?? (d.status === "rest" ? "Rest day" : "Not scheduled")}, ${STATUS_TEXT[d.status]}`;
        return (
          <li key={d.date} aria-label={label} className="min-w-0">
            <div
              className={cn(
                "relative flex h-16 flex-col justify-between rounded-soft border px-1 py-2 sm:h-[72px] sm:px-1.5",
                d.status === "completed" && "border-chalk bg-chalk text-iron-950",
                d.status === "today" && "border-signal bg-app text-signal",
                d.status === "upcoming" && "border-line bg-surface-2 text-ink",
                d.status === "missed" && "border-line-strong bg-transparent text-ink-2",
                d.status === "rest" && "border-iron-800 bg-transparent text-ink-3",
                d.status === "not_scheduled" && "border-iron-800 bg-transparent text-ink-3",
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.06em]">{weekdayName(d.weekday).slice(0, 3)}</span>
                <span aria-hidden className="grid size-3 place-items-center">
                  {d.status === "completed" ? <Check className="size-3" strokeWidth={3.5} /> : null}
                  {d.status === "missed" ? <X className="size-3" strokeWidth={3} /> : null}
                  {d.status === "rest" ? <Minus className="size-3" strokeWidth={2.5} /> : null}
                  {d.status === "today" ? <span className="size-1.5 bg-signal animate-[var(--animate-pulse-ring)]" /> : null}
                  {d.status === "upcoming" ? <span className="size-1.5 border border-current" /> : null}
                </span>
              </span>
              <span className="w-full truncate text-[10px] font-semibold uppercase leading-tight">
                {/* Phones: the status word; wider screens: the session name. */}
                <span className="sm:hidden">{d.status === "not_scheduled" ? "" : STATUS_TEXT[d.status]}</span>
                <span className="hidden sm:inline">{d.status === "rest" ? "Rest" : d.status === "not_scheduled" ? "" : d.status === "today" || d.status === "completed" || d.status === "missed" ? STATUS_TEXT[d.status] : shortName(d.name)}</span>
              </span>
            </div>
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
