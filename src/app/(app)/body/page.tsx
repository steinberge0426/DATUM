import type { Metadata } from "next";
import { Suspense } from "react";
import { Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { bodyOverview, MEASUREMENTS, type BodyEntry, type ProgressPhoto } from "@/server/services/body";
import { addDays, formatDateLabel, type ISODate } from "@/domain/dates";
import { changeOver, dateToMs, trailingAverage } from "@/domain/trends";
import { formatBodyweightValue, formatLength, formatNumber, fromKg, weightUnit, type UnitSystem } from "@/domain/units";
import { Cell, DataTable, TableRow, type Column } from "@/components/ui/data-table";
import { PlasmaBlob } from "@/components/ui/plasma";
import { Card, PageHeader, SectionHeading, Skeleton } from "@/components/ui/primitives";
import { WeightTrendChart } from "@/features/progress/charts";
import { BodyLogForm } from "@/features/body/log-form";
import { PhotoUploader } from "@/features/body/photo-uploader";
import { RangeTabs } from "@/features/body/range-tabs";
import { ConfirmAction } from "@/features/history/confirm-action";
import { cn } from "@/lib/cn";
import { deleteBodyEntryAction, deleteProgressPhotoAction } from "./actions";

export const metadata: Metadata = { title: "Body" };

const RANGES = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "1y", label: "1 year", days: 365 },
  { key: "all", label: "All", days: null },
] as const;

/** "2026-12-01" → "Dec 1". */
const shortDate = (iso: ISODate) => formatDateLabel(iso, { month: "short", day: "numeric" });
const unitStyle = { fontStretch: "100%" } as const;
/** "+0.7" / "−0.6" / "0.0": a change in the user's unit, one decimal, a real minus sign. */
const signed = (d: number) => (d === 0 ? "0.0" : `${d < 0 ? "−" : "+"}${formatNumber(Math.abs(d), 1)}`);
/** Down is the accent (the number people come for), up is quiet chalk, no change is grey. */
const changeTone = (d: number | null) => (d == null ? "text-ink-3" : d < 0 ? "text-signal-strong" : d > 0 ? "text-iron-200" : "text-ink-3");

export default function BodyPage(props: PageProps<"/body">) {
  return (
    <>
      <PageHeader eyebrow="Only you see this" title="Body" />
      <Suspense fallback={<BodySkeleton />}>
        <Body searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/body">["searchParams"] }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rangeKey = typeof sp.range === "string" && RANGES.some((r) => r.key === sp.range) ? sp.range : "90d";
  const range = RANGES.find((r) => r.key === rangeKey)!;
  const { settings, today, entries, photos } = await bodyOverview(user.id);
  const units = settings.units;
  const unit = weightUnit(units);

  const weights = entries
    .filter((e) => e.weightKg != null)
    .map((e) => ({ date: e.date, value: e.weightKg! }))
    .reverse();
  const avg = trailingAverage(weights, 7);
  const from = range.days ? addDays(today, -(range.days - 1)) : null;
  const inRange = <T extends { date: ISODate }>(xs: T[]) => (from ? xs.filter((x) => x.date >= from) : xs);
  const shownWeights = inRange(weights);
  const shownAvg = inRange(avg);

  const latest = weights[weights.length - 1] ?? null;
  const change30 = changeOver(weights, today, 30);

  return (
    <div className="space-y-10">
      <div className="grid gap-x-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        {/* The hero: the latest weigh-in emits the one light on this screen. */}
        <section aria-label="Bodyweight" className="relative pt-[22px] lg:col-start-1 lg:row-start-1">
          <PlasmaBlob className="-left-5 -top-7" style={{ width: 260, height: 170 }} blur={28} />
          <div className="relative flex items-end justify-between gap-3">
            <p className={cn("whitespace-nowrap text-figure text-[76px] text-ink min-[390px]:text-[84px]", latest && "text-lit")}>
              {latest ? formatBodyweightValue(latest.value, units) : "—"}
              {latest ? (
                <span className="ml-2 text-[18px] font-bold uppercase text-ink-2 [text-shadow:none]" style={unitStyle}>
                  {unit}
                </span>
              ) : null}
            </p>
            <p className="mb-1 shrink-0 text-right text-eyebrow text-ink-2">
              {latest ? (latest.date === today ? "Today" : shortDate(latest.date)) : "No weigh-ins yet"}
              <span className={cn("mt-1 block text-[14px] font-bold tnum", change30 != null ? "text-signal-strong" : "text-ink-3")}>
                {change30 == null ? "Needs two weigh-ins" : `${signed(Math.round(fromKg(change30, units) * 10) / 10)} ${unit} in 30 days`}
              </span>
            </p>
          </div>

          <div className="relative mt-4">
            <RangeTabs label="Range" active={range.key} items={RANGES.map((r) => ({ key: r.key, label: r.label, long: r.label, href: r.key === "90d" ? "/body" : `/body?range=${r.key}` }))} />
          </div>

          <div className="relative mt-3.5">
            <WeightTrendChart
              series={[
                { id: "weight", name: "Weigh-in", points: shownWeights.map((p) => ({ x: dateToMs(p.date), y: p.value })) },
                ...(shownWeights.length > 2 ? [{ id: "avg", name: "7-day average", points: shownAvg.map((p) => ({ x: dateToMs(p.date), y: p.value })) }] : []),
              ]}
              units={units}
              timeZone="UTC"
              title={`Bodyweight, ${range.label.toLowerCase()}, ${unit}`}
              emptyText={weights.length ? "No weigh-ins in this range." : "Log your first weigh-in to start the chart."}
            />
          </div>
        </section>

        <Card as="section" aria-label="Log today" className="mt-5 p-4 lg:sticky lg:top-10 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mt-[22px]">
          <h2 className="text-heading text-ink">Log today</h2>
          <div className="mt-3">
            <BodyLogForm today={today} weightUnit={unit} lengthUnit={units === "imperial" ? "in" : "cm"} loggedToday={entries[0]?.date === today} />
          </div>
        </Card>

        <section aria-labelledby="entries-title" className="mt-[26px] lg:col-start-1 lg:row-start-2">
          <SectionHeading id="entries-title" title="Entries" hint={entries.length ? "Newest first" : undefined} />
          <EntriesTable entries={entries} units={units} />
        </section>

        <section aria-labelledby="measurements-title" className="mt-[26px] lg:col-start-1 lg:row-start-3">
          <MeasurementSummary entries={entries} units={units} />
        </section>
      </div>

      <section aria-labelledby="photos-title">
        <SectionHeading id="photos-title" title="Progress photos" hint="Same light, same pose" />
        <div className="mt-3">
          <PhotoUploader today={today} />
        </div>
        <PhotoGrid photos={photos} />
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const SHOWN = 14;

/* The board's entry heads: 10 px at 85 % width so "DELETE" sits inside its 44 px column. */
const head = (text: string) => <span className="font-nav text-[10px] tracking-[0.06em]">{text}</span>;
const ENTRY_COLS: Column[] = [
  { key: "date", head: head("Date") },
  { key: "weight", head: head("Weight") },
  { key: "change", head: head("Change") },
  { key: "delete", head: head("Delete"), track: "44px" },
];

function EntriesTable({ entries, units }: { entries: BodyEntry[]; units: UnitSystem }) {
  if (!entries.length) {
    return <p className="mt-3 text-[13px] leading-relaxed text-ink-2">No entries yet. Weigh in at the same time of day, ideally in the morning, and log it here.</p>;
  }
  const unit = weightUnit(units);
  // Each weigh-in's change from the one before it, in the unit on screen, computed over the
  // whole list so the last row shown still has its predecessor.
  const shown = (kg: number) => Math.round(fromKg(kg, units) * 10) / 10;
  const weighed = entries.filter((e) => e.weightKg != null);
  const change = new Map<string, number | null>();
  weighed.forEach((e, i) => {
    const prev = weighed[i + 1];
    change.set(e.id, prev ? Math.round((shown(e.weightKg!) - shown(prev.weightKg!)) * 10) / 10 : null);
  });

  const rows = (list: BodyEntry[]) =>
    list.map((e) => {
      const d = change.get(e.id) ?? null;
      return (
        <TableRow key={e.id} as="div" columns={ENTRY_COLS} className="min-h-[58px] py-1.5">
          <Cell column={ENTRY_COLS[0]} className="whitespace-nowrap font-semicondensed text-[18px] font-extrabold text-ink-2 tnum">
            <time dateTime={e.date}>
              <span aria-hidden>{shortDate(e.date)}</span>
              <span className="sr-only">{formatDateLabel(e.date, { weekday: "short", month: "short", day: "numeric" })}</span>
            </time>
          </Cell>
          <Cell column={ENTRY_COLS[1]} className="whitespace-nowrap text-figure text-[28px] text-ink">
            {e.weightKg != null ? (
              <>
                {formatBodyweightValue(e.weightKg, units)}
                <span className="text-[11px] font-semibold uppercase text-ink-2" style={unitStyle}>
                  {" "}
                  {unit}
                </span>
              </>
            ) : (
              <span className="text-[14px] font-bold text-ink-3">—</span>
            )}
          </Cell>
          <Cell column={ENTRY_COLS[2]} className={cn("whitespace-nowrap text-[14px] font-bold tnum", changeTone(d))}>
            {d == null ? "—" : signed(d)}
          </Cell>
          <Cell column={ENTRY_COLS[3]} className="flex justify-center [&>button]:border [&>button]:border-line [&>button]:text-ink-2">
            <ConfirmAction
              action={deleteBodyEntryAction.bind(null, e.id)}
              title="Delete this entry?"
              body={<p>The entry for {formatDateLabel(e.date, { weekday: "long", month: "long", day: "numeric" })} will be removed from your charts.</p>}
              confirmLabel="Delete entry"
              triggerLabel={`Delete entry for ${shortDate(e.date)}`}
              triggerIcon={<Trash2 className="size-[18px]" />}
              iconOnly
              doneMessage="Entry deleted"
            />
          </Cell>
        </TableRow>
      );
    });

  return (
    <DataTable as="div" columns={ENTRY_COLS} label="Weigh-ins, newest first" className="mt-2.5">
      {rows(entries.slice(0, SHOWN))}
      {entries.length > SHOWN ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer select-none items-center justify-center rounded-soft border border-line text-hint text-ink-2 hover:text-ink">
            <span className="group-open:hidden">Show {entries.length - SHOWN} older entries</span>
            <span className="hidden group-open:inline">Hide older entries</span>
          </summary>
          <div className="mt-1.5 flex flex-col gap-1.5">{rows(entries.slice(SHOWN))}</div>
        </details>
      ) : null}
    </DataTable>
  );
}

function MeasurementSummary({ entries, units }: { entries: BodyEntry[]; units: UnitSystem }) {
  const items = MEASUREMENTS.map((m) => {
    const logged = entries.filter((e) => e[m.key] != null);
    if (!logged.length) return null;
    const latest = logged[0];
    const first = logged[logged.length - 1];
    const diffCm = logged.length > 1 ? latest[m.key]! - first[m.key]! : null;
    return { ...m, latest, first, diffCm };
  }).filter((x): x is NonNullable<typeof x> => x != null);
  const lenUnit = units === "imperial" ? "in" : "cm";
  const last = items.reduce<ISODate | null>((acc, it) => (acc == null || it.latest.date > acc ? it.latest.date : acc), null);

  return (
    <>
      <SectionHeading id="measurements-title" title="Measurements" hint={last ? `Measured ${shortDate(last)}` : undefined} />
      {items.length ? (
        <dl className="mt-2.5 grid grid-cols-3 gap-1.5">
          {items.map((it) => {
            const d = it.diffCm != null && Math.abs(it.diffCm) >= 0.05 ? Math.round((units === "imperial" ? it.diffCm / 2.54 : it.diffCm) * 10) / 10 : null;
            return (
              <div key={it.key} className="flex flex-col items-center rounded-soft border border-line bg-surface px-2.5 pb-3.5 pt-3 text-center">
                <dt className="text-label text-ink-2">{it.label}</dt>
                <dd className="mt-1.5 whitespace-nowrap text-figure text-[26px] text-ink">
                  {formatLength(it.latest[it.key], units).split(" ")[0]}
                  <span className="text-[11px] font-semibold uppercase text-ink-2" style={unitStyle}>
                    {" "}
                    {lenUnit}
                  </span>
                </dd>
                <dd className={cn("mt-1 min-h-[15px] text-[12px] font-bold tnum", changeTone(d))}>
                  {d != null ? `${signed(d)} ${lenUnit}` : ""}
                  {d != null ? <span className="sr-only"> since {shortDate(it.first.date)}</span> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="mt-3 text-[13px] leading-relaxed text-ink-2">No measurements yet. Open Measurements in the form to log waist, chest, hips, arm, thigh or neck.</p>
      )}
    </>
  );
}

const POSE_LABEL: Record<ProgressPhoto["pose"], string> = { front: "Front", side: "Side", back: "Back", other: "Other" };

function PhotoGrid({ photos }: { photos: ProgressPhoto[] }) {
  if (!photos.length) {
    return <p className="mt-5 text-[13px] leading-relaxed text-ink-2">No photos yet. Your first one becomes the baseline to compare against.</p>;
  }
  return (
    <ul className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {photos.map((p) => (
        <li key={p.id} className="relative aspect-[3/4] overflow-hidden rounded-soft border border-line bg-surface-2">
          <a href={p.url} target="_blank" rel="noopener" className="block h-full w-full bg-app">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`${POSE_LABEL[p.pose]} progress photo, ${formatDateLabel(p.date, { month: "long", day: "numeric", year: "numeric" })}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </a>
          <span aria-hidden className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-soft bg-app px-1.5 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink-2 tnum">
            {shortDate(p.date)} · {POSE_LABEL[p.pose]}
          </span>
          <div className="absolute right-1 top-1 [&>button]:bg-iron-950/80">
            <ConfirmAction
              action={deleteProgressPhotoAction.bind(null, p.id)}
              title="Delete this photo?"
              body={<p>The photo is removed permanently. This cannot be undone.</p>}
              confirmLabel="Delete photo"
              triggerLabel={`Delete ${POSE_LABEL[p.pose].toLowerCase()} photo from ${shortDate(p.date)}`}
              triggerIcon={<Trash2 className="size-4" />}
              iconOnly
              doneMessage="Photo deleted"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function BodySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading body metrics" className="space-y-10">
      <div className="grid gap-x-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="pt-[22px]">
          <Skeleton className="h-[72px] w-56" />
          <Skeleton className="mt-4 h-11" />
          <Skeleton className="mt-3.5 h-56" />
          <Skeleton className="mt-[26px] h-72" />
        </div>
        <Skeleton className="mt-5 h-[420px] lg:mt-[22px]" />
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
