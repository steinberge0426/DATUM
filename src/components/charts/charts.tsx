"use client";

/**
 * Lightweight SVG charts: one axis, thin marks, recessive grid, crosshair/tooltip on
 * hover and touch, and a data table for screen readers and anyone who prefers numbers.
 *
 * Colour: single-series charts use the brand signal. Multi-series charts take hues
 * from CATEGORICAL in fixed order (validated for CVD separation on the dark surface).
 */
import { useId, useRef, useState, useEffect, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export const CATEGORICAL = ["#3d7eff", "#d95926", "#199e70", "#c98500", "#d55181"];
export const SIGNAL = "var(--color-signal)";

export type Point = { x: number; y: number };
export type Series = { id: string; name: string; points: Point[]; color?: string };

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

export const compact = (n: number) =>
  Math.abs(n) >= 10_000 ? `${Math.round(n / 1000)}K` : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);

const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
export const fmtDay = (ms: number) => dayFmt.format(ms);

function ChartFrame({ title, summary, table, children, className }: { title: string; summary?: ReactNode; table: ReactNode; children: ReactNode; className?: string }) {
  return (
    <figure className={cn("min-w-0", className)}>
      {summary ? <figcaption className="mb-3">{summary}</figcaption> : <figcaption className="sr-only">{title}</figcaption>}
      {children}
      <details className="mt-2 text-xs text-ink-3">
        <summary className="cursor-pointer select-none hover:text-ink-2">Show data table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-sm border border-line">{table}</div>
      </details>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Line / area chart over time                                         */
/* ------------------------------------------------------------------ */

export function LineChart({
  series,
  title,
  height = 220,
  yFormat = (v) => compact(v),
  xFormat = fmtDay,
  area = true,
  summary,
  zeroBased = false,
  emptyText = "Not enough data yet.",
}: {
  series: Series[];
  title: string;
  height?: number;
  yFormat?: (v: number) => string;
  xFormat?: (ms: number) => string;
  area?: boolean;
  summary?: ReactNode;
  zeroBased?: boolean;
  emptyText?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const multi = series.length > 1;
  const colored = series.map((s, i) => ({ ...s, color: s.color ?? (multi ? CATEGORICAL[i % CATEGORICAL.length] : SIGNAL) }));
  const all = colored.flatMap((s) => s.points);
  const pad = { l: 44, r: 16, t: 12, b: 26 };

  const geo = (() => {
    if (!all.length || width < 50) return null;
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const ticks = niceTicks(zeroBased ? 0 : Math.min(...ys), Math.max(...ys), 4);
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

  const table = (
    <table className="w-full text-left">
      <thead className="bg-surface-2 text-ink-2">
        <tr>
          <th className="px-2 py-1 font-medium">Date</th>
          {colored.map((s) => (
            <th key={s.id} className="px-2 py-1 font-medium">{s.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {xsUnique.map((x) => (
          <tr key={x} className="border-t border-line">
            <td className="px-2 py-1">{xFormat(x)}</td>
            {colored.map((s) => {
              const p = s.points.find((q) => q.x === x);
              return <td key={s.id} className="px-2 py-1 tnum">{p ? yFormat(p.y) : "—"}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (!all.length) {
    return <div className="grid h-40 place-items-center rounded-md border border-dashed border-line-strong text-sm text-ink-3">{emptyText}</div>;
  }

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
    <ChartFrame title={title} summary={summary} table={table}>
      {multi ? (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
          {colored.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4" style={{ background: s.color }} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      ) : null}
      <div ref={ref} className="relative w-full" style={{ height }}>
        {geo ? (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={title}
            className="touch-pan-y overflow-visible"
            onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setHover(null)}
          >
            <defs>
              {colored.map((s, i) => (
                <linearGradient key={s.id} id={`${gid}-a${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.14} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {geo.ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={geo.sy(t)} y2={geo.sy(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={pad.l - 8} y={geo.sy(t)} dy="0.32em" textAnchor="end" className="fill-[var(--text-3)] text-[11px] tnum">
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {geo.xTicks.map((t, i) => (
              <text key={i} x={geo.sx(t)} y={height - 6} textAnchor={i === 0 ? "start" : i === geo.xTicks.length - 1 ? "end" : "middle"} className="fill-[var(--text-3)] text-[11px]">
                {xFormat(t)}
              </text>
            ))}
            {colored.map((s, i) => {
              const pts = [...s.points].sort((a, b) => a.x - b.x);
              if (!pts.length) return null;
              const d = pts.map((p, j) => `${j ? "L" : "M"}${geo.sx(p.x).toFixed(1)},${geo.sy(p.y).toFixed(1)}`).join("");
              const last = pts[pts.length - 1];
              return (
                <g key={s.id}>
                  {area && !multi ? <path d={`${d}L${geo.sx(last.x)},${pad.t + geo.ih}L${geo.sx(pts[0].x)},${pad.t + geo.ih}Z`} fill={`url(#${gid}-a${i})`} /> : null}
                  <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.length === 1 ? <circle cx={geo.sx(last.x)} cy={geo.sy(last.y)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null}
                  <circle cx={geo.sx(last.x)} cy={geo.sy(last.y)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                </g>
              );
            })}
            {hx != null ? (
              <g pointerEvents="none">
                <line x1={geo.sx(hx)} x2={geo.sx(hx)} y1={pad.t} y2={pad.t + geo.ih} stroke="var(--line-strong)" strokeWidth={1} />
                {colored.map((s) => {
                  const p = s.points.find((q) => q.x === hx);
                  return p ? <circle key={s.id} cx={geo.sx(p.x)} cy={geo.sy(p.y)} r={5} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null;
                })}
              </g>
            ) : null}
          </svg>
        ) : null}
        {geo && hx != null ? (
          <div
            className="pointer-events-none absolute top-0 z-10 min-w-28 -translate-x-1/2 rounded-sm border border-line-strong bg-surface-3 px-2.5 py-1.5 text-xs shadow-[var(--shadow-float)]"
            style={{ left: Math.min(Math.max(geo.sx(hx), 60), width - 60) }}
          >
            <p className="text-ink-3">{xFormat(hx)}</p>
            {colored.map((s) => {
              const p = s.points.find((q) => q.x === hx);
              return p ? (
                <p key={s.id} className="flex items-center gap-1.5 font-semibold text-ink tnum">
                  {multi ? <span className="size-2" style={{ background: s.color }} aria-hidden /> : null}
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
  height = 200,
  yFormat = (v) => compact(v),
  summary,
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
  summary?: ReactNode;
  highlightLast?: boolean;
  emptyText?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 44, r: 8, t: 12, b: 26 };
  const max = Math.max(0, ...data.map((d) => d.value), target?.value ?? 0);
  const ticks = niceTicks(0, max || 1, 3);
  const top = ticks[ticks.length - 1];
  const iw = Math.max(0, width - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const band = data.length ? iw / data.length : 0;
  const bw = Math.min(24, Math.max(4, band - 6));
  const sy = (v: number) => pad.t + ih - (v / (top || 1)) * ih;
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 56))));

  const table = (
    <table className="w-full text-left">
      <thead className="bg-surface-2 text-ink-2">
        <tr>
          <th className="px-2 py-1 font-medium">Period</th>
          <th className="px-2 py-1 font-medium">Value</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.key} className="border-t border-line">
            <td className="px-2 py-1">{d.sub ?? d.label}</td>
            <td className="px-2 py-1 tnum">{yFormat(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (!data.length || max === 0) {
    return <div className="grid h-40 place-items-center rounded-md border border-dashed border-line-strong text-sm text-ink-3">{emptyText}</div>;
  }

  return (
    <ChartFrame title={title} summary={summary} table={table}>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width ? (
          <svg width={width} height={height} role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={pad.l - 8} y={sy(t)} dy="0.32em" textAnchor="end" className="fill-[var(--text-3)] text-[11px] tnum">
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {target ? (
              <g>
                <line x1={pad.l} x2={width - pad.r} y1={sy(target.value)} y2={sy(target.value)} stroke="var(--text-2)" strokeWidth={1} strokeDasharray="4 3" />
                <text x={width - pad.r} y={sy(target.value) - 5} textAnchor="end" className="fill-[var(--text-2)] text-[11px]">
                  {target.label}
                </text>
              </g>
            ) : null}
            {data.map((d, i) => {
              const cx = pad.l + band * i + band / 2;
              const h = Math.max(0, pad.t + ih - sy(d.value));
              const y = pad.t + ih - h;
              const r = Math.min(4, h);
              const isLast = highlightLast && i === data.length - 1;
              const fill = hover === i || isLast ? SIGNAL : "var(--color-chalk-dim)";
              return (
                <g key={d.key} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" />
                  {h > 0 ? (
                    <path
                      d={`M${cx - bw / 2},${y + h}V${y + r}Q${cx - bw / 2},${y} ${cx - bw / 2 + r},${y}H${cx + bw / 2 - r}Q${cx + bw / 2},${y} ${cx + bw / 2},${y + r}V${y + h}Z`}
                      fill={fill}
                      opacity={hover == null || hover === i || isLast ? 1 : 0.55}
                    />
                  ) : null}
                  {i % labelEvery === 0 || i === data.length - 1 ? (
                    <text x={i === data.length - 1 && data.length > 1 ? cx + bw / 2 : cx} y={height - 6} textAnchor={i === data.length - 1 && data.length > 1 ? "end" : "middle"} className="fill-[var(--text-3)] text-[11px]">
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
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-sm border border-line-strong bg-surface-3 px-2.5 py-1.5 text-xs shadow-[var(--shadow-float)]"
            style={{ left: Math.min(Math.max(pad.l + band * hover + band / 2, 50), width - 50) }}
          >
            <p className="text-ink-3">{data[hover].sub ?? data[hover].label}</p>
            <p className="font-semibold text-ink tnum">{yFormat(data[hover].value)}</p>
          </div>
        ) : null}
      </div>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal bars (ranked magnitudes, e.g. sets per muscle)           */
/* ------------------------------------------------------------------ */

export function BarList({
  data,
  valueFormat = (v) => String(v),
  title,
  max: sharedMax,
}: {
  data: { key: string; label: string; value: number }[];
  valueFormat?: (v: number) => string;
  title: string;
  /** Pass the same max to several lists so their bars share one scale. */
  max?: number;
}) {
  const max = Math.max(1, sharedMax ?? 0, ...data.map((d) => d.value));
  if (!data.length) return <p className="text-sm text-ink-3">Not enough data yet.</p>;
  return (
    <ul className="space-y-2.5" aria-label={title}>
      {data.map((d) => (
        <li key={d.key} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-3 text-sm">
          <span className="truncate text-ink-2">{d.label}</span>
          <span className="h-3 overflow-hidden rounded-r-[4px] bg-surface-3" aria-hidden>
            <span className="block h-full rounded-r-[4px] bg-signal" style={{ width: `${(d.value / max) * 100}%` }} />
          </span>
          <span className="text-right font-medium text-ink tnum">{valueFormat(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}
