"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleAlert, CopyPlus, Layers, Lock, Plus, Trash2 } from "lucide-react";
import type { BuilderData } from "@/server/services/admin-programs";
import { Button } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/primitives";
import { Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { addDayAction, addWeekAction, applyWeekStructureAction, deleteWeekAction, duplicateWeekAction, updateWeekAction } from "@/app/(app)/admin/programs/actions";
import { BlurInput, BlurTextarea, ConfirmSheet, useConfirm, useRunner } from "../ui";
import { DayCard } from "./day-card";

const weekHref = (programId: string, n: number) => `/admin/programs/${programId}?week=${n}`;

/* 40px hairline tool buttons for the week row. */
const tool = "h-10 px-3.5 text-[12px] tracking-[0.06em]";

export function WeekBar({ data }: { data: BuilderData }) {
  const router = useRouter();
  const { run, pending } = useRunner();
  const { program, weeks, week, structureLocked } = data;
  return (
    <nav aria-label="Weeks" className="mb-4">
      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {weeks.map((w) => {
          const active = w.id === week?.id;
          const incomplete = w.dayCount !== program.daysPerWeek || w.exerciseCount === 0;
          return (
            <Link
              key={w.id}
              href={weekHref(program.id, w.weekNumber)}
              aria-current={active ? "page" : undefined}
              scroll={false}
              className={cn(
                "relative flex h-14 min-w-[6.5rem] shrink-0 flex-col justify-center rounded-soft border px-4 text-left transition-colors",
                active ? "border-signal bg-surface text-ink shadow-[inset_0_3px_0_0_var(--color-signal)]" : "border-line text-ink hover:border-line-strong",
              )}
            >
              <span className="text-[12px] font-extrabold uppercase tracking-[0.1em] tnum">
                <span className="sr-only">Week </span>
                <span aria-hidden>Wk </span>
                {w.weekNumber}
              </span>
              <span className={cn("mt-1 text-[11px] font-medium leading-none", w.isDeload ? "text-info" : "text-ink-2")}>
                {w.isDeload ? "Deload" : `${w.dayCount} ${w.dayCount === 1 ? "day" : "days"}`}
              </span>
              {incomplete ? <span className="absolute right-2 top-2 size-1.5 bg-warn" aria-hidden /> : null}
              {incomplete ? <span className="sr-only">, incomplete</span> : null}
            </Link>
          );
        })}
        <Button
          variant="ghost"
          size="sm"
          className="h-14 shrink-0 border border-dashed border-line-strong px-4 text-[12px] text-ink-2 hover:text-ink"
          icon={structureLocked ? <Lock className="size-4" /> : <Plus className="size-4" />}
          disabled={structureLocked || pending || weeks.length >= 52}
          title={structureLocked ? "Weeks are locked while people follow this program" : undefined}
          onClick={async () => {
            const r = await run(() => addWeekAction(program.id), { success: "Week added" });
            if (r?.ok) router.push(weekHref(program.id, r.data.weekNumber), { scroll: false });
          }}
        >
          Add week
        </Button>
      </div>
    </nav>
  );
}

export function WeekPanel({ data }: { data: BuilderData }) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useRunner();
  const { program, weeks, week, structureLocked } = data;
  const del = useConfirm();
  const [applyOpen, setApplyOpen] = useState(false);

  if (!week) {
    return (
      <Card className="p-6">
        <p className="text-[14px] font-bold text-ink">This program has no weeks.</p>
        <p className="mt-1 text-[13px] text-ink-2">Add a week to start building sessions.</p>
      </Card>
    );
  }

  const patch = (p: Record<string, unknown>) => run(() => updateWeekAction(week.id, p));
  const dayMismatch = week.days.length !== program.daysPerWeek;

  return (
    <section aria-labelledby="week-title" className="space-y-4">
      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 id="week-title" className="text-label text-ink tnum">
              Week {week.weekNumber}
              <span className="text-ink-2"> of {weeks.length}</span>
            </h2>
            {week.isDeload ? <Chip tone="info">Deload week</Chip> : null}
            {dayMismatch ? (
              <Chip tone="warn">
                <CircleAlert className="size-3.5" aria-hidden />
                {week.days.length} of {program.daysPerWeek} days
              </Chip>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              className={tool}
              icon={<CopyPlus className="size-4" />}
              disabled={structureLocked || pending || weeks.length >= 52}
              title={structureLocked ? "Weeks are locked while people follow this program" : undefined}
              onClick={async () => {
                const r = await run(() => duplicateWeekAction(week.id), { success: `Week ${week.weekNumber} duplicated` });
                if (r?.ok) router.push(weekHref(program.id, r.data.weekNumber), { scroll: false });
              }}
            >
              Duplicate
            </Button>
            <Button variant="secondary" size="sm" className={tool} icon={<Layers className="size-4" />} disabled={weeks.length < 2} onClick={() => setApplyOpen(true)}>
              Apply to weeks
            </Button>
            <Button
              variant="danger"
              size="sm"
              className={tool}
              icon={<Trash2 className="size-4" />}
              disabled={structureLocked || weeks.length < 2}
              title={structureLocked ? "Weeks are locked while people follow this program" : weeks.length < 2 ? "A program needs at least one week" : undefined}
              onClick={() =>
                del.ask(async () => {
                  const r = await run(() => deleteWeekAction(week.id), { success: `Week ${week.weekNumber} deleted` });
                  if (r?.ok) router.replace(weekHref(program.id, Math.max(1, r.data.weekNumber)), { scroll: false });
                })
              }
            >
              Delete
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(200px,1fr)_auto_minmax(240px,2fr)] lg:items-start">
          <div>
            <label htmlFor={`wname-${week.id}`} className="text-label mb-2 block text-ink-2">
              Week name
            </label>
            <BlurInput id={`wname-${week.id}`} value={week.name} onSave={(v) => patch({ name: v })} maxLength={60} placeholder="e.g. Build, Load, Deload" />
          </div>
          <div>
            <p className="text-label mb-2 text-ink-2">Deload week</p>
            <button
              type="button"
              aria-pressed={week.isDeload}
              onClick={() => patch({ isDeload: !week.isDeload })}
              className={cn("inline-flex h-10 items-center gap-2.5 text-[12px] font-bold uppercase tracking-[0.06em] transition-colors", week.isDeload ? "text-info" : "text-ink-2 hover:text-ink")}
            >
              <span
                aria-hidden
                className={cn(
                  "flex h-6 w-11 items-center rounded-soft border p-[2px] transition-colors",
                  week.isDeload ? "justify-end border-info bg-info" : "justify-start border-line bg-surface-3",
                )}
              >
                <span className={cn("block size-[18px] rounded-soft", week.isDeload ? "bg-signal-ink" : "bg-iron-400")} />
              </span>
              <span className="sr-only">Deload week: </span>
              {week.isDeload ? "On" : "Off"}
            </button>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor={`wnotes-${week.id}`} className="text-label mb-2 block text-ink-2">
              Notes <span className="font-medium normal-case tracking-normal text-ink-3">(shown to athlete)</span>
            </label>
            <BlurTextarea id={`wnotes-${week.id}`} value={week.notes} onSave={(v) => patch({ notes: v })} rows={1} maxLength={1000} placeholder="What this week is for, shown to the athlete" className="h-10 min-h-10 max-lg:h-11 max-lg:min-h-11 resize-y py-2.5" />
          </div>
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {week.days.map((d) => (
          <DayCard key={d.id} day={d} dayCount={week.days.length} weekCount={weeks.length} structureLocked={structureLocked} />
        ))}
      </div>

      <div>
        <Button
          variant="ghost"
          size="sm"
          className="h-14 w-full border border-dashed border-line-strong text-[12px] text-ink-2 hover:text-ink"
          icon={structureLocked ? <Lock className="size-4" /> : <Plus className="size-4" />}
          disabled={structureLocked || pending || week.days.length >= 7}
          onClick={() => run(() => addDayAction(week.id), { success: "Training day added" })}
        >
          Add training day
        </Button>
        {dayMismatch && !structureLocked ? (
          <p className="mt-2 text-[13px] text-ink-2">
            The program trains {program.daysPerWeek} days a week; this week has {week.days.length}. Publishing needs them to match.
          </p>
        ) : null}
      </div>

      <ConfirmSheet
        open={del.open}
        onClose={del.close}
        onConfirm={del.confirm}
        title={`Delete week ${week.weekNumber}?`}
        body={`All ${week.days.length} days in this week, with their exercises and sets, are removed. Later weeks move up one, and the program becomes ${weeks.length - 1} weeks long.`}
        confirmLabel="Delete week"
      />

      <ApplySheet
        key={`${week.id}-${applyOpen}`}
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        weekNumber={week.weekNumber}
        weekCount={weeks.length}
        onApply={async (opts) => {
          const r = await run(() => applyWeekStructureAction(week.id, opts));
          if (r?.ok) {
            setApplyOpen(false);
            toast.push({ title: `Copied week ${week.weekNumber} to ${r.data.updated} ${r.data.updated === 1 ? "week" : "weeks"}`, tone: "ok" });
          }
        }}
        pending={pending}
      />
    </section>
  );
}

function ApplySheet({
  open,
  onClose,
  weekNumber,
  weekCount,
  onApply,
  pending,
}: {
  open: boolean;
  onClose: () => void;
  weekNumber: number;
  weekCount: number;
  onApply: (o: { fromWeek: number; toWeek: number; skipDeload: boolean }) => void;
  pending: boolean;
}) {
  const [from, setFrom] = useState(weekNumber < weekCount ? weekNumber + 1 : 1);
  const [to, setTo] = useState(weekCount);
  const [skipDeload, setSkipDeload] = useState(true);
  const numbers = Array.from({ length: weekCount }, (_, i) => i + 1);
  const affected = numbers.filter((n) => n >= from && n <= to && n !== weekNumber).length;
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      tone="primary"
      title={`Apply week ${weekNumber} to other weeks`}
      body="Copies this week's training days, exercises and sets onto the chosen weeks and replaces what is there. Week names, notes and deload flags stay as they are."
      confirmLabel={affected ? `Apply to ${affected} ${affected === 1 ? "week" : "weeks"}` : "Apply"}
      pending={pending}
      onConfirm={() => onApply({ fromWeek: from, toWeek: Math.max(from, to), skipDeload })}
    >
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="apply-from" className="text-label mb-2 block text-ink-2">
            From week
          </label>
          <Select id="apply-from" value={from} onChange={(e) => {
              const n = Number(e.target.value);
              setFrom(n);
              if (to < n) setTo(n);
            }}>
            {numbers.map((n) => (
              <option key={n} value={n}>
                Week {n}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="apply-to" className="text-label mb-2 block text-ink-2">
            To week
          </label>
          <Select id="apply-to" value={to} onChange={(e) => setTo(Number(e.target.value))}>
            {numbers.filter((n) => n >= from).map((n) => (
              <option key={n} value={n}>
                Week {n}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
        <input type="checkbox" checked={skipDeload} onChange={(e) => setSkipDeload(e.target.checked)} className="size-5 accent-[var(--color-signal)]" />
        Skip deload weeks
      </label>
      {!affected ? <p className="mt-2 text-sm text-warn">Pick a range that includes another week.</p> : null}
    </ConfirmSheet>
  );
}
