"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Check, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { addDays, formatDateLabel, weekdayName } from "@/domain/dates";
import { weekdayOrder } from "@/domain/schedule";
import { cn } from "@/lib/cn";
import { startProgramAction } from "@/app/(app)/programs/actions";

export function WeekdayPicker({
  value,
  onChange,
  required,
  weekStartsOn,
  idPrefix,
}: {
  value: number[];
  onChange: (v: number[]) => void;
  required: number;
  weekStartsOn: number;
  idPrefix: string;
}) {
  const days = [1, 2, 3, 4, 5, 6, 7].sort((a, b) => weekdayOrder(a, weekStartsOn) - weekdayOrder(b, weekStartsOn));
  const full = value.length >= required;
  return (
    <div role="group" aria-labelledby={`${idPrefix}-label`} aria-describedby={`${idPrefix}-hint`}>
      <p id={`${idPrefix}-label`} className="mb-2 text-meta text-ink-2">
        Training days
      </p>
      {/* 7 × 44 px: at 375 the row borrows 8 px of the card's padding each side with 2 px gaps (the
          4 px gap left 40 px buttons); wider screens get the board's 6 px (QA V-17). */}
      <div className="-mx-2 grid grid-cols-7 gap-px min-[400px]:mx-0 min-[400px]:gap-1 sm:gap-1.5">
        {days.map((d) => {
          const on = value.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={weekdayName(d, true)}
              onClick={() => {
                if (on) onChange(value.filter((x) => x !== d));
                else if (!full) onChange([...value, d]);
                else onChange([...value.slice(1), d]);
              }}
              className={cn(
                "flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-soft border text-[12px] font-extrabold uppercase tracking-[0.04em] transition-colors",
                on ? "border-chalk bg-chalk text-iron-950" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              <span>{weekdayName(d).slice(0, 2)}</span>
              <span aria-hidden className="grid h-3.5 place-items-center">
                {on ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p id={`${idPrefix}-hint`} className={cn("mt-2 text-meta tnum", value.length === required ? "text-ink-3" : "text-ink-2")}>
        {value.length} of {required} days picked
        {value.length === required ? "" : `. Pick ${required - value.length > 0 ? `${required - value.length} more` : `${value.length - required} fewer`}`}
      </p>
    </div>
  );
}

/** Start a program: training weekdays + start date, with a warning when it replaces the current one. */
export function EnrollPanel({
  programId,
  programName,
  daysPerWeek,
  defaultWeekdays,
  weekStartsOn,
  today,
  current,
}: {
  programId: string;
  programName: string;
  daysPerWeek: number;
  defaultWeekdays: number[];
  weekStartsOn: number;
  today: string;
  /** The program the user follows now, if any (may be this same program). */
  current: { name: string; isThisProgram: boolean } | null;
}) {
  const [weekdays, setWeekdays] = useState<number[]>(defaultWeekdays.slice(0, daysPerWeek));
  const [startDate, setStartDate] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = weekdays.length === daysPerWeek && Boolean(startDate);

  function submit() {
    setError(null);
    startTransition(async () => {
      const res = await startProgramAction({ programId, trainingWeekdays: weekdays, startDate });
      if (res?.error) {
        setError(res.error);
        setConfirming(false);
      }
    });
  }

  const ordered = [...weekdays].sort((a, b) => weekdayOrder(a, weekStartsOn) - weekdayOrder(b, weekStartsOn));

  return (
    <div className="space-y-5">
      <FormError message={error} />
      <WeekdayPicker value={weekdays} onChange={setWeekdays} required={daysPerWeek} weekStartsOn={weekStartsOn} idPrefix="enroll-days" />
      <Field label="Start date" htmlFor="enroll-start" hint="Week 1 is the week of your start date. Earlier days that week are skipped, not missed.">
        <Input id="enroll-start" type="date" value={startDate} min={today} max={addDays(today, 60)} onChange={(e) => setStartDate(e.target.value)} required />
      </Field>
      {current ? (
        <p className="flex gap-2.5 rounded-soft border border-warn/40 bg-warn/8 px-3.5 py-3 text-[13px] leading-[1.5] text-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <span>
            {current.isThisProgram
              ? "You are already following this program. Starting again begins a fresh run from week 1."
              : `Starting this program ends ${current.name}.`}{" "}
            Your logged workouts stay in your history.
          </span>
        </p>
      ) : null}
      <Button
        variant="primary"
        size="xl"
        className="w-full"
        disabled={!ready || pending}
        onClick={() => (current ? setConfirming(true) : submit())}
        icon={<Play className="size-4" fill="currentColor" strokeWidth={0} />}
      >
        {pending ? "Starting…" : current?.isThisProgram ? "Restart program" : "Start program"}
      </Button>

      <Sheet
        open={confirming}
        onClose={() => (pending ? undefined : setConfirming(false))}
        title={current?.isThisProgram ? `Restart ${programName}?` : `End ${current?.name ?? "your program"}?`}
        description={
          current?.isThisProgram
            ? "Your current run ends and a new one starts from week 1."
            : `${current?.name ?? "Your current program"} ends and ${programName} takes its place on your schedule.`
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>
              Keep current program
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Starting…" : `Start ${programName}`}
            </Button>
          </div>
        }
      >
        <dl className="m-0 flex gap-1.5">
          <div className="min-w-0 flex-1 rounded-soft border border-line bg-surface-2 px-4 pb-3.5 pt-3 text-center">
            <dt className="text-label text-ink-2">Starts</dt>
            <dd className="mt-1.5 text-sm font-bold text-ink">{startDate ? formatDateLabel(startDate, { weekday: "short", month: "short", day: "numeric" }) : "—"}</dd>
          </div>
          <div className="min-w-0 flex-1 rounded-soft border border-line bg-surface-2 px-4 pb-3.5 pt-3 text-center">
            <dt className="text-label text-ink-2">Training days</dt>
            <dd className="mt-1.5 text-sm font-bold text-ink">{ordered.map((d) => weekdayName(d)).join(", ")}</dd>
          </div>
        </dl>
        <p className="mt-4 text-[13px] leading-[1.5] text-ink-2">Completed workouts, records and progress charts are kept.</p>
      </Sheet>
    </div>
  );
}
