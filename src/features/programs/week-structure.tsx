import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { programWeek } from "@/server/services/program-library";
import { prescriptionLabel, restLabel, TECHNIQUE_LABEL } from "@/lib/format";
import { Segments, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import type { WeekProgress } from "@/domain/schedule";

type WeekRow = { id: string; weekNumber: number; name: string | null; notes: string | null; isDeload: boolean; days: { id: string; name: string }[] };

const pad = (n: number) => String(n).padStart(2, "0");

/** Weeks list. Each row toggles ?week=N, which renders that week's days and exercises below it. */
export function WeekList({
  slug,
  weeks,
  openWeek,
  progress,
  children,
}: {
  slug: string;
  weeks: WeekRow[];
  openWeek: number | null;
  progress: WeekProgress[] | null;
  children?: React.ReactNode;
}) {
  return (
    <ol className="-mx-5 border-t border-line sm:mx-0">
      {weeks.map((w) => {
        const open = openWeek === w.weekNumber;
        const p = progress?.find((x) => x.weekNumber === w.weekNumber);
        const lit = open || Boolean(p?.isCurrent);
        const tag = [w.isDeload ? "Deload" : w.name && w.name !== `Week ${w.weekNumber}` ? w.name : null, p?.isCurrent ? "This week" : p && p.total > 0 && p.completed === p.total ? "Done" : null].filter(Boolean).join(" — ");
        return (
          <li key={w.id} id={`week-${w.weekNumber}`} className="scroll-mt-24 border-b border-line">
            <Link
              href={open ? `/programs/${slug}` : `/programs/${slug}?week=${w.weekNumber}#week-${w.weekNumber}`}
              scroll={false}
              aria-expanded={open}
              className={cn("block px-5 py-4 transition-colors hover:bg-surface", lit && "bar-left bg-surface")}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className={cn("font-condensed text-[30px] font-black uppercase leading-none tnum", lit ? "text-ink" : "text-ink-2")}>Week {pad(w.weekNumber)}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {tag ? <span className={p?.isCurrent ? "text-label text-signal" : "text-label text-ink-3"}>{tag}</span> : null}
                  <ChevronDown className={cn("size-4 text-ink-3 transition-transform", open && "rotate-180")} aria-hidden />
                </span>
              </span>
              <span className="mt-1.5 block truncate text-[12px] font-medium text-ink-2">{w.days.map((d) => d.name).join(" · ") || "No training days"}</span>
              {p ? <Segments total={p.total} done={p.completed} missed={p.missed} label={`Week ${w.weekNumber}`} className="mt-2.5 max-w-56" /> : null}
            </Link>
            {open ? (
              <div className="border-t border-line px-5 py-5">
                {w.notes ? <p className="mb-4 max-w-prose text-sm leading-relaxed text-ink-2">{w.notes}</p> : null}
                {children}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export async function WeekDetail({ programId, weekNumber, effortScale }: { programId: string; weekNumber: number; effortScale: "rir" | "rpe" }) {
  const data = await programWeek(programId, weekNumber);
  if (!data || data.days.length === 0) return <p className="text-sm text-ink-2">This week has no training days yet.</p>;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {data.days.map((d) => (
        <article key={d.id} className="rounded-soft border border-line bg-surface">
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div className="min-w-0">
              <p className="text-label text-ink-2">Day {pad(d.dayNumber)}</p>
              <h3 className="mt-1 font-condensed text-[22px] font-black uppercase leading-none text-ink">{d.name}</h3>
              {d.focus ? <p className="mt-1 text-[12px] font-medium text-ink-2">{d.focus}</p> : null}
            </div>
            <span className="shrink-0 text-label text-ink-2 tnum">{d.estimatedMinutes} min</span>
          </header>
          <ol>
            {d.exercises.map((e) => {
              const effort =
                effortScale === "rpe"
                  ? e.targetRpe != null
                    ? `RPE ${e.targetRpe}`
                    : e.targetRir != null
                      ? `RPE ${10 - e.targetRir}`
                      : null
                  : e.targetRir != null
                    ? `${e.targetRir} RIR`
                    : e.targetRpe != null
                      ? `${10 - e.targetRpe} RIR`
                      : null;
              const details = [
                e.restSec ? `Rest ${restLabel(e.restSec)}` : null,
                e.technique !== "none" ? TECHNIQUE_LABEL[e.technique] : null,
                e.tempo ? `Tempo ${e.tempo}` : null,
                e.warmupSets ? `${e.warmupSets} warm-up ${e.warmupSets === 1 ? "set" : "sets"}` : null,
              ].filter(Boolean);
              return (
                <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-line px-4 py-3 last:border-b-0">
                  <div className="min-w-0">
                    <Link href={`/exercises/${e.exercise.slug}`} className="block truncate text-sm font-bold text-ink hover:text-signal-soft">
                      {e.groupKey ? <span className="mr-1.5 font-condensed text-ink-3">{e.groupKey}</span> : null}
                      {e.exercise.name}
                    </Link>
                    {details.length ? <p className="mt-0.5 truncate text-[12px] font-medium text-ink-2">{details.join(" · ")}</p> : null}
                  </div>
                  <div className="text-right">
                    <span className="block font-semicondensed text-[18px] font-extrabold leading-tight text-ink tnum">{prescriptionLabel(e.prescription) || `${e.sets.length} sets`}</span>
                    {effort ? <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3 tnum">{effort}</span> : null}
                  </div>
                </li>
              );
            })}
          </ol>
          {d.notes ? <p className="border-t border-line px-4 py-3 text-sm leading-relaxed text-ink-2">{d.notes}</p> : null}
        </article>
      ))}
    </div>
  );
}

export function WeekDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading week" className="grid gap-4 xl:grid-cols-2">
      {Array.from({ length: 2 }, (_, i) => (
        <Skeleton key={i} className="h-64" />
      ))}
    </div>
  );
}
