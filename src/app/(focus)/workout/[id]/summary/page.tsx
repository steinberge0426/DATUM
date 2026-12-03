import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getCompletionSummary, WorkoutError } from "@/server/services/workouts";
import type { CompletionSummary } from "@/lib/workout-types";
import { formatEstimateValue, formatVolume, formatWeightValue, weightUnit, type UnitSystem } from "@/domain/units";
import { nameLines, relativeDay } from "@/lib/format";
import { todayInTz } from "@/domain/dates";
import { getSettings } from "@/server/services/settings";
import { ButtonLink } from "@/components/ui/button";
import { Card, Chip, Eyebrow, SectionHeading, Skeleton, Stat, StatCell, StatRow } from "@/components/ui/primitives";
import { Pill, PillRow, RowList, SoftRow } from "@/components/ui/rows";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { PlasmaBlob } from "@/components/ui/plasma";
import { ShareButton } from "@/features/workout/share-button";
import { nowDate } from "@/server/clock";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Workout complete" };

/*
 * The summary, as the board draws it: what was done in one line, the record (if any) as the lit
 * card, the next workout, three totals and the top set per lift under column heads, then DONE.
 */

type Record_ = CompletionSummary["records"][number];
const SMALL = "text-[14px] font-semibold normal-case tracking-normal text-ink-2 font-expanded [text-shadow:none]";

const LIFT_COLS: readonly Column[] = [
  { key: "lift", head: "Lift", align: "left" },
  { key: "top", head: "Top set", track: "88px" },
  { key: "change", head: "Change", track: "60px" },
];

async function Summary({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  let s: CompletionSummary;
  try {
    s = await getCompletionSummary(user.id, id);
  } catch (e) {
    if (e instanceof WorkoutError) notFound();
    throw e;
  }
  const settings = await getSettings(user.id);
  const today = todayInTz(settings.timezone, await nowDate());
  const units = s.units;
  const unit = weightUnit(units);
  const minutes = Math.round(s.durationSec / 60);
  const lifted = formatVolume(s.volumeKg, units).split(" ")[0];
  const completedOn = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: settings.timezone }).format(s.completedAt);
  const [headline, ...moreRecords] = s.records;
  const p = s.program;
  const eyebrow = p ? (p.programCompleted ? `${p.name} complete` : p.weekNumber != null && p.dayNumber != null ? `${p.name}, week ${p.weekNumber}, day ${p.dayNumber} done` : `${p.name} workout done`) : "Workout done";

  const shareText = [s.name.toUpperCase(), `${minutes} min`, `${s.sets} sets`, `${lifted} ${unit}`, s.records.length ? `${s.records.length} new record${s.records.length === 1 ? "" : "s"}` : null].filter(Boolean).join("\n");

  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-[max(env(safe-area-inset-top),3.5rem)]">
      <section className="animate-[var(--animate-rise)]">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-3.5 text-display text-[64px] text-ink [overflow-wrap:anywhere]">
          <DisplayName name={s.name} />
        </h1>
        <p className="mt-3 border-b border-line-faint pb-5 text-[13px] leading-[1.45] text-iron-200">
          {completedOn}. {minutes} minutes, {s.sets} sets, {lifted} {unit}.
        </p>
      </section>

      {headline ? <RecordCard r={headline} units={units} /> : null}

      {moreRecords.length ? (
        <RowList className="mt-2" aria-label="More records">
          {moreRecords.map((r) => (
            <SoftRow key={r.exerciseId + r.kind} className="flex items-center justify-between gap-3.5">
              <span className="min-w-0">
                <Link href={`/exercises/${r.exerciseSlug}`} className="-my-3 block truncate py-3 text-[14px] font-bold text-ink hover:text-signal-strong">
                  {r.exerciseName}
                </Link>
                <span className="mt-0.5 block text-meta text-ink-2">
                  {pillLabel(r)} {pillValue(r, units)}
                  {wasLine(r, units) ? `, ${wasLine(r, units)!.toLowerCase()}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semicondensed text-[18px] font-black text-ink tnum">
                {recordFigure(r, units)}
                <Chip tone="signal">Record</Chip>
              </span>
            </SoftRow>
          ))}
        </RowList>
      ) : null}

      {s.next || p?.programCompleted ? (
        <section aria-labelledby="next-heading" className={cn("mt-[26px]", headline || moreRecords.length ? "border-t border-line pt-[18px]" : "pt-0")}>
          <h2 id="next-heading" className="text-heading text-ink">
            Next workout
          </h2>
          {s.next ? (
            <>
              <div className="mt-2.5 flex items-end justify-between gap-3.5">
                <p className="min-w-0 text-display text-[44px] text-ink [overflow-wrap:anywhere]">
                  <DisplayName name={s.next.name} />
                </p>
                <p className="shrink-0 text-right text-[13px] leading-[1.5] text-iron-200">
                  {relativeDay(s.next.date, today)}
                  <br />
                  <span className="text-ink-2">
                    Week {s.next.weekNumber}, day {s.next.dayNumber}
                  </span>
                </p>
              </div>
              {s.next.headline || s.restTomorrow ? (
                <p className="mt-3 text-[13px] leading-[1.5] text-ink-2">
                  {s.next.headline ? `${s.next.headline.exerciseName} target moves to ${formatWeightValue(s.next.headline.weightKg, units)} ${unit} × ${s.next.headline.reps} reps.` : null}
                  {s.next.headline && s.restTomorrow ? <br /> : null}
                  {s.restTomorrow ? "Rest day tomorrow." : null}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-2.5 text-[13px] leading-[1.5] text-ink-2">Program complete. Every workout is done. Choose what comes next from Programs.</p>
          )}
        </section>
      ) : null}

      <section aria-label="Workout totals" className="mt-[26px]">
        <StatRow>
          <StatCell>
            <Stat size="sm" label="Duration" value={String(minutes)} unit="MIN" />
          </StatCell>
          <StatCell grow={0.8}>
            <Stat size="sm" label="Sets" value={String(s.sets)} />
          </StatCell>
          <StatCell grow={1.3}>
            <Stat size="sm" label="Lifted" value={lifted} unit={unit.toUpperCase()} />
          </StatCell>
        </StatRow>
      </section>

      {s.lifts.length ? (
        <section aria-labelledby="lifts-heading" className="mt-[22px]">
          <SectionHeading id="lifts-heading" title="Top set per lift" rule={false} className="mb-3" />
          <DataTable columns={LIFT_COLS} label="Top set per lift">
            {s.lifts.map((l) => {
              const d = deltaWords(l.delta, units);
              return (
                <TableRow key={l.slug} columns={LIFT_COLS} className="py-[11px]">
                  <Cell column={LIFT_COLS[0]} className="truncate text-[14px] font-bold text-ink">
                    <Link href={`/exercises/${l.slug}`} className="-my-3 inline-block max-w-full truncate py-3 align-bottom hover:text-signal-strong">
                      {l.name}
                    </Link>
                  </Cell>
                  <Cell column={LIFT_COLS[1]} className="whitespace-nowrap font-semicondensed text-[18px] font-black text-ink tnum">
                    {l.topWeightKg ? `${formatWeightValue(l.topWeightKg, units)} ${unit} × ${l.topReps}` : l.topReps ? `${l.topReps} reps` : "—"}
                  </Cell>
                  <Cell column={LIFT_COLS[2]} className={cn("whitespace-nowrap text-[12px] font-bold tnum", d.up ? "text-signal-strong" : "text-ink-2")}>
                    {d.text}
                  </Cell>
                </TableRow>
              );
            })}
          </DataTable>
        </section>
      ) : null}

      <div className="mt-[26px] flex flex-col gap-2">
        <ButtonLink href="/" variant="primary" size="xl" className="w-full">
          Done
        </ButtonLink>
        <div className="grid grid-cols-2 gap-2">
          <ButtonLink href={headline ? `/exercises/${headline.exerciseSlug}` : "/progress"} variant="secondary" size="lg" className="px-3 tracking-[0.06em]">
            {headline ? "See the record" : "View progress"}
          </ButtonLink>
          <ButtonLink href={`/history/${s.workoutId}`} variant="secondary" size="lg" className="px-3 tracking-[0.06em]">
            Review every set
          </ButtonLink>
        </div>
        <ShareButton text={shareText} />
      </div>
    </div>
  );
}

/** "Upper A — Bench" stacks as two display lines; "Squat — Back Squat" shows once (`nameLines`). */
function DisplayName({ name }: { name: string }) {
  return (
    <>
      {nameLines(name).map((p, i) => (
        <span key={i} className="block">
          {p}
        </span>
      ))}
    </>
  );
}

/** The one lit card on the screen: the headline record, its estimate and what it was before. */
function RecordCard({ r, units }: { r: Record_; units: UnitSystem }) {
  const was = wasLine(r, units);
  const gain = gainLine(r, units);
  return (
    <Card tone="hot" aria-labelledby="record-heading" className="relative isolate mt-[22px] overflow-hidden [transform:translateZ(0)]">
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-signal shadow-halo" />
      <PlasmaBlob style={{ left: -30, top: 10, width: 280, height: 200 }} />
      <div className="relative px-5 pb-[18px] pt-5">
        <h2 id="record-heading" className="text-label tracking-[0.12em] text-signal-strong">
          New record
        </h2>
        <Link href={`/exercises/${r.exerciseSlug}`} className="-mb-3 mt-[-2px] block py-3 text-[14px] font-extrabold tracking-[0.04em] text-ink hover:text-signal-strong">
          {r.exerciseName}
        </Link>
        {/* Wide figures ("102.5 kg × 12 reps") step down so the line never leaves the card at 390. */}
        <p className={cn("mt-1 whitespace-nowrap text-display text-ink text-lit tnum", figureChars(r, units) > 9 ? "text-[60px]" : "text-[84px]")}>{recordFigure(r, units, true)}</p>
        <PillRow className="mt-4">
          <Pill tone="hot" size="md" grow={1.2} label={pillLabel(r)} value={pillValueNode(r, units)} />
          {was ? (
            <Pill
              label={<span className="sr-only">Before</span>}
              value={
                <span className="block text-[13px] font-semibold leading-[1.4] text-iron-200 font-expanded">
                  {was}
                  <br />
                  <span className="text-signal-strong">{gain}</span>
                </span>
              }
            />
          ) : null}
        </PillRow>
      </div>
    </Card>
  );
}

/** "280 lb × 8 reps" / "12 reps" — the set that made the record. */
function recordFigure(r: Record_, units: UnitSystem, big = false) {
  const unit = weightUnit(units);
  const small = big ? SMALL : "text-[11px] font-semibold text-ink-2 font-expanded";
  if (r.kind === "max_reps" || !r.weightKg)
    return (
      <>
        {r.reps} <span className={small}>reps</span>
      </>
    );
  return (
    <>
      {formatWeightValue(r.weightKg, units)} <span className={small}>{unit}</span> × {r.reps} <span className={small}>reps</span>
    </>
  );
}

/** The digits and signs of the big figure, without its small unit words. */
function figureChars(r: Record_, units: UnitSystem) {
  if (r.kind === "max_reps" || !r.weightKg) return String(r.reps ?? "").length;
  return `${formatWeightValue(r.weightKg, units)} × ${r.reps}`.length;
}

function pillLabel(r: Record_) {
  return r.kind === "est_1rm" ? "Estimated 1-rep max" : r.kind === "max_weight" ? "Heaviest" : r.kind === "max_reps" ? "Most reps" : r.label;
}

/** A record's number: estimates keep their decimal, weights are shown as loaded (E-11). */
function recordNumber(r: Record_, kg: number, units: UnitSystem) {
  return r.kind === "est_1rm" ? formatEstimateValue(kg, units) : formatWeightValue(kg, units);
}

function pillValue(r: Record_, units: UnitSystem) {
  return r.kind === "max_reps" ? `${r.value} reps` : `${recordNumber(r, r.value, units)} ${weightUnit(units)}`;
}

function pillValueNode(r: Record_, units: UnitSystem) {
  if (r.kind === "max_reps")
    return (
      <>
        {r.value} <span className="text-[12px] font-semibold text-ink-2 font-expanded">reps</span>
      </>
    );
  return (
    <>
      {recordNumber(r, r.value, units)} <span className="text-[12px] font-semibold text-ink-2 font-expanded">{weightUnit(units)}</span>
    </>
  );
}

/** "Was 348 lb" */
function wasLine(r: Record_, units: UnitSystem) {
  if (r.previousValue == null) return null;
  return r.kind === "max_reps" ? `Was ${r.previousValue} reps` : `Was ${recordNumber(r, r.previousValue, units)} ${weightUnit(units)}`;
}

/** "+7 lb" */
function gainLine(r: Record_, units: UnitSystem) {
  if (r.previousValue == null) return null;
  const diff = r.value - r.previousValue;
  return r.kind === "max_reps" ? `+${diff} ${diff === 1 ? "rep" : "reps"}` : `+${recordNumber(r, diff, units)} ${weightUnit(units)}`;
}

/** "+5 lb" / "+1 rep" / "Held" / "First" / "New target" (first time at this rep target) for the CHANGE column. */
function deltaWords(d: CompletionSummary["lifts"][number]["delta"], units: UnitSystem): { text: string; up: boolean } {
  if (d.kind === "weight") {
    const v = formatWeightValue(Math.abs(d.value), units);
    return { text: `${d.value < 0 ? "−" : "+"}${v} ${weightUnit(units)}`, up: d.value > 0 };
  }
  if (d.kind === "reps") {
    const n = Math.abs(d.value);
    return { text: `${d.value < 0 ? "−" : "+"}${n} ${n === 1 ? "rep" : "reps"}`, up: d.value > 0 };
  }
  return { text: d.kind === "first" ? "First" : d.kind === "new_target" ? "New target" : "Held", up: false };
}

export default function SummaryPage({ params }: PageProps<"/workout/[id]/summary">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-5 pt-14" aria-busy="true">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="mt-4 h-16 w-3/4" />
          <Skeleton className="mt-4 h-3 w-56" />
          <Skeleton className="mt-7 h-40 w-full" />
        </div>
      }
    >
      <Summary params={params} />
    </Suspense>
  );
}
