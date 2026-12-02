import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";
import { DAY_OPTIONS, DURATION_OPTIONS, EQUIPMENT_SETUP_OPTIONS, GOAL_OPTIONS, LEVEL_OPTIONS } from "./labels";
import { GOAL_SHORT } from "./program-card";

export type FilterKey = "goal" | "level" | "days" | "equipment" | "weeks";
export type FilterValues = Partial<Record<FilterKey, string>>;

const GROUPS: { key: FilterKey; label: string; options: { value: string; label: string }[] }[] = [
  { key: "goal", label: "Goal", options: GOAL_OPTIONS.map((o) => ({ value: o.value, label: GOAL_SHORT[o.value] ?? o.label })) },
  { key: "level", label: "Experience", options: LEVEL_OPTIONS },
  { key: "days", label: "Days per week", options: DAY_OPTIONS },
  { key: "equipment", label: "Equipment", options: EQUIPMENT_SETUP_OPTIONS },
  { key: "weeks", label: "Duration", options: DURATION_OPTIONS },
];

export function filterHref(current: FilterValues, key: FilterKey, value: string | null) {
  const params = new URLSearchParams();
  for (const g of GROUPS) {
    const v = g.key === key ? value : current[g.key];
    if (v) params.set(g.key, v);
  }
  const qs = params.toString();
  return qs ? `/programs?${qs}` : "/programs";
}

export function activeFilterCount(current: FilterValues) {
  return GROUPS.filter((g) => current[g.key]).length;
}

/* Filter chip: chalk on black when on, a hairline box when off. Never a pill. */
const chip = (active: boolean) =>
  cn(
    "inline-flex h-11 items-center whitespace-nowrap rounded-soft border px-3.5 text-[12px] font-extrabold uppercase tracking-[0.06em] transition-colors",
    active ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
  );

function Options({ current, group }: { current: FilterValues; group: (typeof GROUPS)[number] }) {
  return (
    <>
      {[{ value: "", label: "All" }, ...group.options].map((o) => {
        const active = (current[group.key] ?? "") === o.value;
        return (
          <li key={o.value || "all"} className="shrink-0">
            <Link href={filterHref(current, group.key, o.value || null)} scroll={false} aria-current={active ? "true" : undefined} className={chip(active)}>
              {o.label}
            </Link>
          </li>
        );
      })}
    </>
  );
}

function Groups({ current, layout, omit }: { current: FilterValues; layout: "stack" | "rows"; omit?: FilterKey }) {
  return (
    <div className={layout === "stack" ? "space-y-6" : "space-y-4"}>
      {GROUPS.filter((g) => g.key !== omit).map((g) => (
        <fieldset key={g.key} className="min-w-0">
          <legend className="mb-2 text-label text-ink-2">{g.label}</legend>
          <ul className={cn("flex gap-2", layout === "stack" ? "flex-wrap" : "scrollbar-none -mx-4 overflow-x-auto px-4")}>
            <Options current={current} group={g} />
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

/** Link-based filters: every state is a URL, so filters survive reloads and work without JS. */
export function ProgramFilters({ current }: { current: FilterValues }) {
  const n = activeFilterCount(current);
  const more = GROUPS.filter((g) => g.key !== "goal" && current[g.key]).length;
  return (
    <>
      <div className="lg:hidden">
        <nav aria-label="Filter by goal">
          <ul className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
            <Options current={current} group={GROUPS[0]} />
          </ul>
        </nav>
        <details className="group mb-6 mt-3 rounded-soft border border-line bg-surface" open={more > 0}>
          <summary className="flex h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-ink-2" aria-hidden />
              More filters{more ? <span className="font-bold text-ink-2 tnum"> · {more} active</span> : null}
            </span>
            <span className="text-label text-ink-2 group-open:hidden">Show</span>
            <span className="hidden text-label text-ink-2 group-open:inline">Hide</span>
          </summary>
          <div className="border-t border-line px-4 pb-4 pt-4">
            <Groups current={current} layout="rows" omit="goal" />
            {n ? (
              <Link href="/programs" scroll={false} className="mt-4 inline-flex h-11 items-center text-label text-ink-2 hover:text-ink">
                Clear all filters
              </Link>
            ) : null}
          </div>
        </details>
      </div>
      <aside className="hidden lg:block" aria-label="Filter programs">
        <div className="sticky top-10">
          <div className="mb-4 flex h-6 items-center justify-between">
            <h2 className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink">Filters</h2>
            {n ? (
              <Link href="/programs" scroll={false} className="text-label text-ink-2 hover:text-ink">
                Clear all
              </Link>
            ) : null}
          </div>
          <Groups current={current} layout="stack" />
        </div>
      </aside>
    </>
  );
}
