import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, formatDateLabel } from "@/domain/dates";
import { relativeDay } from "@/lib/format";
import { cn } from "@/lib/cn";

const href = (date: string, today: string) => (date === today ? "/nutrition" : `/nutrition?date=${date}`);

const step = "inline-flex size-11 items-center justify-center rounded-soft border border-line text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

/** Previous / next day links. The log cannot move past today. */
export function DayNav({ date, today }: { date: string; today: string }) {
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const atToday = date >= today;
  return (
    <nav aria-label="Choose day" className="flex items-center gap-1.5">
      {!atToday ? (
        <Link href="/nutrition" className="mr-1 inline-flex h-11 items-center rounded-soft px-2.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-signal-soft hover:bg-surface-2">
          Today
        </Link>
      ) : null}
      <Link href={href(prev, today)} className={step} aria-label={`Previous day, ${formatDateLabel(prev, { weekday: "long", month: "long", day: "numeric" })}`}>
        <ChevronLeft className="size-[18px]" aria-hidden />
      </Link>
      <span className="min-w-20 text-center text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink" aria-current="date">
        {relativeDay(date, today)}
      </span>
      {atToday ? (
        <span className={cn(step, "pointer-events-none border-iron-800 text-ink-3")} aria-disabled="true" role="link" aria-label="Next day (not available)">
          <ChevronRight className="size-[18px]" aria-hidden />
        </span>
      ) : (
        <Link href={href(next, today)} className={step} aria-label={`Next day, ${formatDateLabel(next, { weekday: "long", month: "long", day: "numeric" })}`}>
          <ChevronRight className="size-[18px]" aria-hidden />
        </Link>
      )}
    </nav>
  );
}
