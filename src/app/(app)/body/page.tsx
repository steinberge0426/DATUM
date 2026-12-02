import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Trash2 } from "lucide-react";
import { requireUser } from "@/server/auth/dal";
import { bodyOverview, MEASUREMENTS, type BodyEntry, type ProgressPhoto } from "@/server/services/body";
import { addDays, formatDateLabel, type ISODate } from "@/domain/dates";
import { changeOver, dateToMs, trailingAverage } from "@/domain/trends";
import { formatBodyweight, formatBodyweightValue, formatHeight, formatLength, formatNumber, fromKg, weightUnit, type UnitSystem } from "@/domain/units";
import { LinkTabs } from "@/components/ui/tabs";
import { Card, PageHeader, Skeleton, StatCell, StatGrid } from "@/components/ui/primitives";
import { WeightTrendChart } from "@/features/progress/charts";
import { BodyLogForm } from "@/features/body/log-form";
import { PhotoUploader } from "@/features/body/photo-uploader";
import { ConfirmAction } from "@/features/history/confirm-action";
import { cn } from "@/lib/cn";
import { deleteBodyEntryAction, deleteProgressPhotoAction } from "./actions";

export const metadata: Metadata = { title: "Body" };

const RANGES = [
  { key: "7d", label: "7D", long: "7 days", days: 7 },
  { key: "30d", label: "30D", long: "30 days", days: 30 },
  { key: "90d", label: "90D", long: "90 days", days: 90 },
  { key: "1y", label: "1Y", long: "1 year", days: 365 },
  { key: "all", label: "All", long: "All", days: null },
] as const;

/** "2026-12-01" → "12.01". */
const stamp = (iso: string) => iso.slice(5).replace("-", ".");
const unitStyle = { fontStretch: "100%" } as const;

export default function BodyPage(props: PageProps<"/body">) {
  return (
    <>
      <PageHeader eyebrow="Only you see this" title="Body" className="pb-2" />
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
  const { settings, today, entries, heightCm, photos } = await bodyOverview(user.id);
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
  const avg7 = avg[avg.length - 1] ?? null;
  const latestFat = entries.find((e) => e.bodyFatPct != null) ?? null;

  return (
    <div className="space-y-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10 lg:items-start">
        <section aria-label="Bodyweight" className="lg:col-start-1 lg:row-start-1">
          <div className="flex items-end justify-between gap-3">
            <p className="font-tight text-[72px] font-black leading-[0.82] text-ink tnum sm:text-[92px]">
              {latest ? formatBodyweightValue(latest.value, units) : "—"}
              {latest ? (
                <span className="ml-2 text-[18px] font-bold uppercase text-ink-2" style={unitStyle}>
                  {unit}
                </span>
              ) : null}
            </p>
            <p className="mb-1.5 text-right text-[12px] font-bold uppercase tracking-[0.04em] text-ink-2">
              {latest ? (latest.date === today ? "Today" : formatDateLabel(latest.date, { month: "short", day: "numeric" })) : "No weigh-ins yet"}
              <span className={cn("mt-1 block text-[14px] tnum", change30 ? "text-signal-soft" : "text-ink-3")}>
                {change30 == null ? "Needs two weigh-ins" : `${change30 > 0 ? "+" : change30 < 0 ? "−" : ""}${formatNumber(Math.abs(fromKg(change30, units)), 1)} ${unit} / 30 days`}
              </span>
            </p>
          </div>
          <div className="mt-5">
            <LinkTabs
              label="Range"
              active={range.key}
              items={RANGES.map((r) => ({ key: r.key, label: r.label, href: r.key === "90d" ? "/body" : `/body?range=${r.key}` }))}
            />
          </div>
          <div className="mt-4">
            <WeightTrendChart
              series={[
                { id: "weight", name: "Weigh-in", points: shownWeights.map((p) => ({ x: dateToMs(p.date), y: p.value })) },
                ...(shownWeights.length > 2 ? [{ id: "avg", name: "7-day average", points: shownAvg.map((p) => ({ x: dateToMs(p.date), y: p.value })) }] : []),
              ]}
              units={units}
              timeZone="UTC"
              title={`Bodyweight, ${range.long.toLowerCase()}, ${unit}`}
              emptyText={weights.length ? "No weigh-ins in this range." : "Log your first weigh-in to start the chart."}
            />
          </div>
          <StatGrid cols={3} className="mt-5">
            <StatCell>
              <dt className="text-label text-ink-2">7-day avg</dt>
              <dd className="mt-1.5 font-condensed text-[26px] font-black leading-[0.9] text-ink tnum">
                {avg7 ? formatNumber(fromKg(avg7.value, units), 1) : "—"}
                {avg7 ? (
                  <span className="ml-1 text-[10px] font-bold uppercase text-ink-2" style={unitStyle}>
                    {unit}
                  </span>
                ) : null}
              </dd>
            </StatCell>
            <StatCell>
              <dt className="text-label text-ink-2">Body fat</dt>
              <dd className="mt-1.5 font-condensed text-[26px] font-black leading-[0.9] text-ink tnum">
                {latestFat ? formatNumber(latestFat.bodyFatPct, 1) : "—"}
                {latestFat ? <span className="ml-0.5 text-[12px]">%</span> : null}
              </dd>
              {latestFat ? <dd className="mt-1 text-[11px] font-semibold text-ink-3">{formatDateLabel(latestFat.date, { month: "short", day: "numeric" })}</dd> : null}
            </StatCell>
            <StatCell>
              <dt className="text-label text-ink-2">Height</dt>
              <dd className="mt-1.5 font-condensed text-[26px] font-black leading-[0.9] text-ink tnum">{heightCm ? formatHeight(heightCm, units) : "—"}</dd>
              {!heightCm ? (
                <dd className="mt-1 text-[11px] font-semibold text-ink-3">
                  <Link href="/profile" className="text-ink-2 hover:text-ink">
                    Add it to your profile
                  </Link>
                </dd>
              ) : null}
            </StatCell>
          </StatGrid>
        </section>

        <Card as="section" aria-label="Log today" className="p-4.5 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:p-5">
          <h2 className="text-label text-ink">Log today</h2>
          <div className="mt-3">
            <BodyLogForm today={today} weightUnit={unit} lengthUnit={units === "imperial" ? "in" : "cm"} loggedToday={entries[0]?.date === today} />
          </div>
        </Card>

        <section aria-labelledby="measurements-title" className="lg:col-start-1 lg:row-start-2">
          <MeasurementSummary entries={entries} units={units} />
        </section>

        <section aria-labelledby="entries-title" className="lg:col-start-1 lg:row-start-3">
          <h2 id="entries-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
            Entries
          </h2>
          <div className="mt-3">
            <EntriesTable entries={entries} units={units} />
          </div>
        </section>
      </div>

      <section aria-labelledby="photos-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="photos-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
            Progress photos
          </h2>
          <span className="text-[12px] font-semibold text-ink-2">Same light, same pose</span>
        </div>
        <div className="mt-3">
          <PhotoUploader today={today} />
        </div>
        <PhotoGrid photos={photos} />
      </section>
    </div>
  );
}

const SHOWN = 14;

function EntriesTable({ entries, units }: { entries: BodyEntry[]; units: UnitSystem }) {
  if (!entries.length) {
    return (
      <div className="border-t border-line py-6">
        <p className="text-display text-[32px] text-ink">No entries yet</p>
        <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-ink-2">Weigh in at the same time of day, ideally in the morning, and log it here.</p>
      </div>
    );
  }
  const rows = (list: BodyEntry[]) =>
    list.map((e) => {
      const measured = MEASUREMENTS.filter((m) => e[m.key] != null);
      return (
        <tr key={e.id} className="border-t border-line">
          <td className="whitespace-nowrap py-2.5 font-semicondensed text-[18px] font-black text-ink-2 tnum">
            <time dateTime={e.date}>
              <span aria-hidden>{stamp(e.date)}</span>
              <span className="sr-only">{formatDateLabel(e.date, { weekday: "short", month: "short", day: "numeric" })}</span>
            </time>
          </td>
          <td className="px-2 py-2.5 font-condensed text-[22px] font-black leading-none text-ink tnum">{e.weightKg != null ? formatBodyweight(e.weightKg, units) : "—"}</td>
          <td className="hidden px-2 py-2.5 text-[13px] font-semibold text-ink-2 tnum sm:table-cell">{e.bodyFatPct != null ? `${formatNumber(e.bodyFatPct, 1)}%` : "—"}</td>
          <td className="hidden px-2 py-2.5 text-[11px] text-ink-3 md:table-cell">
            {measured.length ? measured.map((m) => `${m.label} ${formatLength(e[m.key], units)}`).join(" · ") : "—"}
          </td>
          <td className="w-12 py-1 text-right">
            <ConfirmAction
              action={deleteBodyEntryAction.bind(null, e.id)}
              title="Delete this entry?"
              body={<p>The entry for {formatDateLabel(e.date, { weekday: "long", month: "long", day: "numeric" })} will be removed from your charts.</p>}
              confirmLabel="Delete entry"
              triggerLabel={`Delete entry for ${formatDateLabel(e.date, { month: "short", day: "numeric" })}`}
              triggerIcon={<Trash2 className="size-4" />}
              iconOnly
              doneMessage="Entry deleted"
            />
          </td>
        </tr>
      );
    });
  const head = (
    <thead>
      <tr className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-3">
        <th scope="col" className="py-2 font-bold">
          Date
        </th>
        <th scope="col" className="px-2 py-2 font-bold">
          Weight
        </th>
        <th scope="col" className="hidden px-2 py-2 font-bold sm:table-cell">
          Body fat
        </th>
        <th scope="col" className="hidden px-2 py-2 font-bold md:table-cell">
          Measurements
        </th>
        <th scope="col" className="py-2">
          <span className="sr-only">Actions</span>
        </th>
      </tr>
    </thead>
  );
  return (
    <>
      <table className="w-full border-t border-line text-left">
        {head}
        <tbody>{rows(entries.slice(0, SHOWN))}</tbody>
      </table>
      {entries.length > SHOWN ? (
        <details className="group border-t border-line">
          <summary className="flex min-h-11 cursor-pointer select-none items-center text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink-2 hover:text-ink">
            <span className="group-open:hidden">Show {entries.length - SHOWN} older entries</span>
            <span className="hidden group-open:inline">Hide older entries</span>
          </summary>
          <table className="w-full text-left">
            <tbody>{rows(entries.slice(SHOWN))}</tbody>
          </table>
        </details>
      ) : (
        <div className="border-t border-line" />
      )}
    </>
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
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="measurements-title" className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">
          Measurements
        </h2>
        {last ? <span className="text-[12px] font-bold uppercase text-ink-2 tnum">Last {stamp(last)}</span> : null}
      </div>
      {items.length ? (
        <StatGrid cols={3} className="mt-3">
          {items.map((it) => {
            const d = it.diffCm != null && Math.abs(it.diffCm) >= 0.05 ? it.diffCm : null;
            const shown = d != null ? `${d > 0 ? "+" : "−"}${formatNumber(Math.abs(units === "imperial" ? d / 2.54 : d), 1)}` : "—";
            return (
              <StatCell key={it.key} className="px-3 py-3">
                <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-2">{it.label}</dt>
                <dd className="mt-1.5 font-condensed text-[26px] font-black leading-[0.9] text-ink tnum">
                  {formatLength(it.latest[it.key], units).split(" ")[0]}
                  <span className="ml-1 text-[10px] font-bold uppercase text-ink-2" style={unitStyle}>
                    {lenUnit}
                  </span>
                </dd>
                <dd className={cn("mt-1 text-[11px] font-bold tnum", d == null ? "text-ink-3" : d < 0 ? "text-signal-soft" : "text-ink")}>
                  {shown}
                  {d != null ? <span className="sr-only"> {lenUnit} since {formatDateLabel(it.first.date, { month: "short", day: "numeric" })}</span> : null}
                </dd>
              </StatCell>
            );
          })}
        </StatGrid>
      ) : (
        <p className="mt-3 border-t border-line pt-3 text-sm leading-relaxed text-ink-2">No measurements yet. Open Measurements in the form to log waist, chest, hips, arm, thigh or neck.</p>
      )}
    </>
  );
}

const POSE_LABEL: Record<ProgressPhoto["pose"], string> = { front: "Front", side: "Side", back: "Back", other: "Other" };

function PhotoGrid({ photos }: { photos: ProgressPhoto[] }) {
  if (!photos.length) {
    return <p className="mt-5 text-sm leading-relaxed text-ink-2">No photos yet. Your first one becomes the baseline to compare against.</p>;
  }
  return (
    <ul className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {photos.map((p) => (
        <li key={p.id} className="relative aspect-[3/4] overflow-hidden rounded-soft border border-line bg-surface-2">
          <a href={p.url} target="_blank" rel="noopener" className="block h-full w-full bg-app">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`${POSE_LABEL[p.pose]} progress photo, ${formatDateLabel(p.date, { month: "long", day: "numeric", year: "numeric" })}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </a>
          <span aria-hidden className="pointer-events-none absolute bottom-1.5 left-1.5 bg-app px-1.5 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink-2 tnum">
            {stamp(p.date)} · {POSE_LABEL[p.pose]}
          </span>
          <div className="absolute right-1 top-1 [&>button]:bg-iron-950/80">
            <ConfirmAction
              action={deleteProgressPhotoAction.bind(null, p.id)}
              title="Delete this photo?"
              body={<p>The photo is removed permanently. This cannot be undone.</p>}
              confirmLabel="Delete photo"
              triggerLabel={`Delete ${POSE_LABEL[p.pose].toLowerCase()} photo from ${formatDateLabel(p.date, { month: "short", day: "numeric" })}`}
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
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
        <div>
          <Skeleton className="h-20 w-56" />
          <Skeleton className="mt-5 h-10" />
          <Skeleton className="mt-4 h-56" />
          <Skeleton className="mt-5 h-20" />
        </div>
        <Skeleton className="h-96" />
      </div>
      <Skeleton className="h-56" />
    </div>
  );
}
