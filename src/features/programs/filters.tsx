import Link from "next/link";
import { Suspense } from "react";
import { cn } from "@/lib/cn";
import { DAY_OPTIONS, DURATION_OPTIONS, EQUIPMENT_SETUP_OPTIONS, GOAL_OPTIONS, GOAL_SHORT, LEVEL_OPTIONS } from "./labels";
import { FiltersSheet } from "./filters-sheet";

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

/* Filter chip: a 44 px soft rectangle; chalk on black when on, a hairline box when off. */
const chip = (active: boolean, grow = false) =>
  cn(
    "inline-flex h-11 items-center justify-center whitespace-nowrap rounded-soft border text-[11px] font-extrabold uppercase font-cta transition-colors",
    grow ? "min-w-0 flex-1 px-1 tracking-[0.02em]" : "min-w-11 shrink-0 px-3.5 tracking-[0.04em]",
    active ? "border-chalk bg-chalk text-iron-950" : "border-line text-ink hover:border-line-strong",
  );

function Options({ current, group, grow }: { current: FilterValues; group: (typeof GROUPS)[number]; grow?: boolean }) {
  return (
    <>
      {[{ value: "", label: "All" }, ...group.options].map((o) => {
        const active = (current[group.key] ?? "") === o.value;
        return (
          <li key={o.value || "all"} className={grow && o.value ? "min-w-0 flex-1" : "shrink-0"}>
            <Link href={filterHref(current, group.key, o.value || null)} scroll={false} aria-current={active ? "true" : undefined} className={cn(chip(active, grow && Boolean(o.value)), grow && "w-full")}>
              {o.label}
            </Link>
          </li>
        );
      })}
    </>
  );
}

/** `tidy` lays each group on a two-column grid so the rail's chips share their edges instead of wrapping ragged (QA V-22). */
function Groups({ current, omit, tidy }: { current: FilterValues; omit?: FilterKey; tidy?: boolean }) {
  return (
    <div className="space-y-5">
      {GROUPS.filter((g) => g.key !== omit).map((g) => (
        <fieldset key={g.key} className="min-w-0">
          <legend className="mb-2 text-meta text-ink-2">{g.label}</legend>
          <ul className={tidy ? "grid grid-cols-2 gap-1.5 [&>li]:min-w-0 [&_a]:w-full [&_a]:px-2" : "flex flex-wrap gap-1.5"}>
            <Options current={current} group={g} />
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

/**
 * Link-based filters: every state is a URL, so filters survive reloads and work without JS.
 * On phones the goal chips sit under "More programs" with the rest behind a sheet; on desktop the
 * rail lists every group.
 */
export function ProgramFilters({ current, count, countLine }: { current: FilterValues; count: number; countLine: string }) {
  const n = activeFilterCount(current);
  const more = GROUPS.filter((g) => g.key !== "goal" && current[g.key]).length;
  return (
    <>
      <section aria-label="Filter programs" className="lg:hidden">
        <h2 className="mb-3 text-heading text-ink">More programs</h2>
        <ul role="group" aria-label="Goal" className="flex gap-0.5">
          <Options current={current} group={GROUPS[0]} grow />
        </ul>
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p aria-live="polite" className="text-meta text-ink-2 tnum">
            {countLine}
          </p>
          <Suspense fallback={null}>
            <FiltersSheet active={more} count={count}>
              <Groups current={current} omit="goal" />
              {n ? (
                <Link href="/programs" scroll={false} className="mt-5 inline-flex h-11 items-center text-hint text-ink-2 hover:text-ink">
                  Clear all filters
                </Link>
              ) : null}
            </FiltersSheet>
          </Suspense>
        </div>
      </section>
      <aside className="hidden lg:block" aria-label="Filter programs">
        <div className="sticky top-10">
          <div className="mb-4 flex h-6 items-center justify-between">
            <h2 className="text-heading text-ink">Filters</h2>
            {n ? (
              <Link href="/programs" scroll={false} className="text-hint text-ink-2 hover:text-ink">
                Clear all
              </Link>
            ) : null}
          </div>
          <Groups current={current} tidy />
        </div>
      </aside>
    </>
  );
}
