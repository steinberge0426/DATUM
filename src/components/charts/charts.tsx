"use client";

/**
 * Lightweight SVG charts the way the plasma-glow boards draw them: 2 px lines, a hairline grid,
 * 10 px / 600 labels in the quiet grey, a legend as the figure's caption and the numbers behind the
 * picture in a soft data table that stays collapsed behind "Show data table" (owner decision).
 *
 * Colour: single-series charts use the brand signal. Multi-series charts take hues from
 * CATEGORICAL in fixed order (validated for CVD separation on the dark surface).
 */
import { useId, useRef, useState, useEffect, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Cell, DataTable, TableRow, TimedRow, type Column } from "@/components/ui/data-table";
import type { HotRowState } from "@/components/ui/rows";

export const CATEGORICAL = ["#3d7eff", "#d95926", "#199e70", "#c98500", "#d55181"];
export const SIGNAL = "var(--color-signal)";

export type Point = { x: number; y: number };
export type Series = {
  id: string;
  name: string;
  points: Point[];
  color?: string;
};

/** The numbers behind a chart: column heads and one soft row per record, optionally time-stated. */
export type ChartTable = {
  label: string;
  columns: readonly Column[];
  rows: { key: string; cells: ReactNode[]; state?: HotRowState }[];
};

const AXIS_TEXT = "fill-[var(--text-2)] text-[10px] font-semibold tnum";
/** A 13 px date cell and a 16 px figure cell, the two cell styles every board table uses. */
export const TABLE_DATE = "text-[13px] font-semibold text-iron-200 tnum";
export const TABLE_FIGURE = "text-[16px] font-extrabold leading-none font-semicondensed tnum";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Clean tick values ("nice numbers"). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

export const compact = (n: number) => (Math.abs(n) >= 10_000 ? `${Math.round(n / 1000)}K` : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n));

const dayFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
export const fmtDay = (ms: number) => dayFmt.format(ms);

/**
 * The figure around a chart: the legend (one 14 × 3 swatch per series) and a right-hand note as
 * its caption, the plot, then the collapsed data table. The table is not rendered while closed so
 * it stays out of the accessibility tree.
 */
export function ChartFrame({ title, legend, caption, table, children, className }: { title: string; legend?: { name: string; color: string }[]; caption?: ReactNode; table: ChartTable; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const tableId = `${useId().replace(/:/g, "")}-table`;
  const hasCaption = Boolean((legend && legend.length > 0) || caption);
  return (
    <figure className={cn("min-w-0", className)}>
      {hasCaption ? (
        <figcaption className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-meta text-ink-2">
          {legend?.map((l) => (
            <span key={l.name} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-[3px] w-3.5 rounded-bar" style={{ background: l.color }} />
              {l.name}
            </span>
          ))}
          {caption ? <span className={cn(legend && legend.length > 0 && "ml-auto")}>{caption}</span> : null}
        </figcaption>
      ) : (
        <figcaption className="sr-only">{title}</figcaption>
      )}
      <div className={cn(hasCaption && "mt-2.5")}>{children}</div>
      <button type="button" aria-expanded={open} aria-controls={tableId} onClick={() => setOpen((o) => !o)} className="-ml-1 mt-0.5 inline-flex h-11 items-center rounded-soft px-1 text-hint text-ink-2 hover:text-ink">
        {open ? "Hide data table" : "Show data table"}
      </button>
      {open ? (
        <div id={tableId} className="mb-1.5">
          <DataTable as="ol" label={table.label} columns={table.columns}>
            {table.rows.map((r) => {
              const cells = r.cells.map((c, i) => (
                <Cell key={table.columns[i]?.key ?? i} column={table.columns[i]} data-num={r.state && i > 0 ? "" : undefined}>
                  {c}
                </Cell>
              ));
              const rowClass = "min-h-[50px] text-center whitespace-nowrap";
              return r.state ? (
                <TimedRow key={r.key} columns={table.columns} state={r.state} className={rowClass}>
                  {cells}
                </TimedRow>
              ) : (
                <TableRow key={r.key} columns={table.columns} className={rowClass}>
                  {cells}
                </TableRow>
              );
            })}
          </DataTable>
        </div>
      ) : null}
    </figure>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="grid h-40 place-items-center rounded-soft border border-dashed border-line-strong text-sm text-ink-3">{text}</div>;
}

/* ------------------------------------------------------------------ */
/* Line chart over time                                                */
/* ------------------------------------------------------------------ */

export function LineChart({
  series,
  title,
  height = 200,
  yFormat = (v) => compact(v),
  xFormat = fmtDay,
  caption,
  summary,
  legend,
  table,
  xDomain,
  zeroBased = false,
  emptyText = "Not enough data yet.",
}: {
  series: Series[];
  title: string;
  height?: number;
  yFormat?: (v: number) => string;
  xFormat?: (ms: number) => string;
  /** The right-hand note in the caption ("lb per workout"). */
  caption?: ReactNode;
  /** @deprecated alias of `caption`, kept for the callers the boards have not reached yet. */
  summary?: ReactNode;
  /** Show the series key; defaults to on when there is more than one series. */
  legend?: boolean;
  /** The numbers behind the chart; defaults to one row per date with a column per series. */
  table?: ChartTable;
  /** Stretch the x axis to this range (ms) so the plot spans the period the heading names. */
  xDomain?: [number, number];
  zeroBased?: boolean;
  emptyText?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const multi = series.length > 1;
  const colored = series.map((s, i) => ({
    ...s,
    color: s.color ?? (multi ? CATEGORICAL[i % CATEGORICAL.length] : SIGNAL),
  }));
  const all = colored.flatMap((s) => s.points);
  const pad = { l: 42, r: 8, t: 12, b: 25 };

  const geo = (() => {
    if (!all.length || width < 50) return null;
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const xMin = Math.min(...xs, xDomain?.[0] ?? Infinity);
    const xMax = Math.max(...xs, xDomain?.[1] ?? -Infinity);
    const ticks = niceTicks(zeroBased ? 0 : Math.min(...ys), Math.max(...ys), 3);
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const iw = width - pad.l - pad.r;
    const ih = height - pad.t - pad.b;
    const sx = (x: number) => pad.l + (xMax === xMin ? iw / 2 : ((x - xMin) / (xMax - xMin)) * iw);
    const sy = (y: number) => pad.t + ih - ((y - yMin) / (yMax - yMin || 1)) * ih;
    const xTicks = xMax === xMin ? [xMin] : [0, 0.5, 1].map((f) => xMin + (xMax - xMin) * f);
    return { sx, sy, ticks, xTicks, iw, ih, xMin, xMax };
  })();

  // Unique x positions for crosshair snapping
  const xsUnique = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);

  const defaultTable: ChartTable = {
    label: `${title}, as a table`,
    columns: [{ key: "date", head: "Date" }, ...colored.map((s) => ({ key: s.id, head: s.name }))],
    rows: xsUnique.map((x) => ({
      key: String(x),
      cells: [
        <span key="d" className={TABLE_DATE}>
          {xFormat(x)}
        </span>,
        ...colored.map((s) => {
          const p = s.points.find((q) => q.x === x);
          return (
            <span key={s.id} className={TABLE_FIGURE}>
              {p ? yFormat(p.y) : "—"}
            </span>
          );
        }),
      ],
    })),
  };

  if (!all.length) return <Empty text={emptyText} />;

  const hx = hover != null ? xsUnique[hover] : null;

  function onMove(clientX: number, rect: DOMRect) {
    if (!geo) return;
    const x = clientX - rect.left;
    let best = 0;
    let bestD = Infinity;
    xsUnique.forEach((v, i) => {
      const d = Math.abs(geo.sx(v) - x);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setHover(best);
  }

  return (
    <ChartFrame title={title} legend={(legend ?? multi) ? colored.map((s) => ({ name: s.name, color: s.color })) : undefined} caption={caption ?? summary} table={table ?? defaultTable}>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {geo ? (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={title}
            className="block touch-pan-y overflow-visible"
            onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
          >
            {geo.ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={geo.sy(t)} y2={geo.sy(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={pad.l - 14} y={geo.sy(t)} dy="0.35em" textAnchor="end" className={AXIS_TEXT}>
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {geo.xTicks.map((t, i) => (
              <text key={i} x={geo.sx(t)} y={height - 5} textAnchor={i === 0 ? "start" : i === geo.xTicks.length - 1 ? "end" : "middle"} className={AXIS_TEXT}>
                {xFormat(t)}
              </text>
            ))}
            {colored.map((s) => {
              const pts = [...s.points].sort((a, b) => a.x - b.x);
              if (!pts.length) return null;
              const d = pts.map((p, j) => `${j ? "L" : "M"}${geo.sx(p.x).toFixed(1)},${geo.sy(p.y).toFixed(1)}`).join("");
              const last = pts[pts.length - 1];
              return (
                <g key={s.id}>
                  <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  <circle cx={geo.sx(last.x)} cy={geo.sy(last.y)} r={3.5} fill={s.color} />
                </g>
              );
            })}
            {hx != null ? (
              <g pointerEvents="none">
                <line x1={geo.sx(hx)} x2={geo.sx(hx)} y1={pad.t} y2={pad.t + geo.ih} stroke="var(--line-strong)" strokeWidth={1} />
                {colored.map((s) => {
                  const p = s.points.find((q) => q.x === hx);
                  return p ? <circle key={s.id} cx={geo.sx(p.x)} cy={geo.sy(p.y)} r={5} fill={s.color} stroke="var(--bg)" strokeWidth={2} /> : null;
                })}
              </g>
            ) : null}
          </svg>
        ) : null}
        {geo && hx != null ? (
          <div
            className="pointer-events-none absolute top-0 z-10 min-w-28 -translate-x-1/2 rounded-soft border border-line-strong bg-surface-3 px-2.5 py-1.5 text-xs shadow-float"
            style={{ left: Math.min(Math.max(geo.sx(hx), 60), width - 60) }}
          >
            <p className="text-ink-2">{xFormat(hx)}</p>
            {colored.map((s) => {
              const p = s.points.find((q) => q.x === hx);
              return p ? (
                <p key={s.id} className="flex items-center gap-1.5 font-semibold text-ink tnum">
                  {multi ? <span className="size-2 rounded-bar" style={{ background: s.color }} aria-hidden /> : null}
                  {multi ? `${s.name}: ` : ""}
                  {yFormat(p.y)}
                </p>
              ) : null;
            })}
          </div>
        ) : null}
      </div>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Column chart                                                        */
/* ------------------------------------------------------------------ */

export function ColumnChart({
  data,
  title,
  height = 164,
  yFormat = (v) => compact(v),
  caption,
  summary,
  table,
  highlightLast = true,
  emptyText = "Not enough data yet.",
  target,
}: {
  /** Optional reference line, e.g. a daily calorie target. */
  target?: { value: number; label: string };
  data: { key: string; label: string; value: number; sub?: string }[];
  title: string;
  height?: number;
  yFormat?: (v: number) => string;
  caption?: ReactNode;
  /** @deprecated alias of `caption`. */
  summary?: ReactNode;
  table?: ChartTable;
  highlightLast?: boolean;
  emptyText?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 42, r: 8, t: 10, b: 24 };
  const max = Math.max(0, ...data.map((d) => d.value), target?.value ?? 0);
  const ticks = niceTicks(0, max || 1, 3);
  const top = ticks[ticks.length - 1];
  const iw = Math.max(0, width - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const band = data.length ? iw / data.length : 0;
  const bw = Math.min(16, Math.max(4, Math.round(band * 0.6)));
  const sy = (v: number) => pad.t + ih - (v / (top || 1)) * ih;
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 72))));

  const defaultTable: ChartTable = {
    label: `${title}, as a table`,
    columns: [
      { key: "period", head: "Period" },
      { key: "value", head: "Value" },
    ],
    rows: data.map((d, i) => ({
      key: d.key,
      state: highlightLast && i === data.length - 1 ? "now" : "done",
      cells: [
        <span key="p" className={TABLE_DATE}>
          {d.sub ?? d.label}
        </span>,
        <span key="v" className={TABLE_FIGURE}>
          {yFormat(d.value)}
        </span>,
      ],
    })),
  };

  if (!data.length || max === 0) return <Empty text={emptyText} />;

  return (
    <ChartFrame title={title} caption={caption ?? summary} table={table ?? defaultTable}>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width ? (
          <svg width={width} height={height} role="img" aria-label={title} className="block" onPointerLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? "var(--line-strong)" : "var(--line)"} strokeWidth={1} />
                <text x={pad.l - 14} y={sy(t)} dy="0.35em" textAnchor="end" className={AXIS_TEXT}>
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {target ? (
              <g>
                <line x1={pad.l} x2={width - pad.r} y1={sy(target.value)} y2={sy(target.value)} stroke="var(--text-2)" strokeWidth={1} strokeDasharray="4 3" />
                <text x={width - pad.r} y={sy(target.value) - 5} textAnchor="end" className={AXIS_TEXT}>
                  {target.label}
                </text>
              </g>
            ) : null}
            {data.map((d, i) => {
              const cx = pad.l + band * i + band / 2;
              const h = Math.max(0, pad.t + ih - sy(d.value));
              const y = pad.t + ih - h;
              const isLast = highlightLast && i === data.length - 1;
              const fill = hover === i || isLast ? SIGNAL : "var(--text-2)";
              const last = i === data.length - 1 && data.length > 1;
              // The last label is always drawn (end-anchored at the bar's right edge), so a regular
              // label whose slot ends within ~68 px of it would collide ("Nov 23Nov 30"): skip it.
              const nearLast = !last && band * (data.length - 1 - i) + bw / 2 < 68;
              return (
                <g key={d.key} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" />
                  {h > 0 ? <rect x={cx - bw / 2} y={y} width={bw} height={h} fill={fill} opacity={hover == null || hover === i || isLast ? 1 : 0.55} /> : null}
                  {(i % labelEvery === 0 && !nearLast) || last ? (
                    <text x={last ? cx + bw / 2 : cx} y={height - 4} textAnchor={last ? "end" : i === 0 ? "start" : "middle"} className={AXIS_TEXT}>
                      {d.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}
        {hover != null && data[hover] ? (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-soft border border-line-strong bg-surface-3 px-2.5 py-1.5 text-xs shadow-float"
            style={{
              left: Math.min(Math.max(pad.l + band * hover + band / 2, 50), width - 50),
            }}
          >
            <p className="text-ink-2">{data[hover].sub ?? data[hover].label}</p>
            <p className="font-semibold text-ink tnum">{yFormat(data[hover].value)}</p>
          </div>
        ) : null}
      </div>
    </ChartFrame>
  );
}
