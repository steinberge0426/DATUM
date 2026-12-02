import Link from "next/link";
import { Activity, BicepsFlexed, Dumbbell, Flame, Zap, type LucideIcon } from "lucide-react";
import type { Program } from "@/server/db/schema";
import { EQUIPMENT_LABEL, GOAL_LABEL, LEVEL_LABEL } from "@/lib/format";
import { Chip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

type CardProgram = Pick<Program, "slug" | "name" | "tagline" | "description" | "goal" | "difficulty" | "durationWeeks" | "daysPerWeek" | "equipment" | "accent">;

/** One-word goal, the way the library board tags a plan. Falls back to the full label. */
export const GOAL_SHORT: Record<string, string> = {
  get_stronger: "Strength",
  build_muscle: "Muscle",
  lose_fat: "Fat loss",
  general_fitness: "Fitness",
  athletic: "Athletic",
};

/** A small mark per goal, so the list scans by eye before it is read. */
export const GOAL_ICON: Record<string, LucideIcon> = {
  get_stronger: Dumbbell,
  build_muscle: BicepsFlexed,
  lose_fat: Flame,
  general_fitness: Activity,
  athletic: Zap,
};

const pad = (n: number) => String(n).padStart(2, "0");

export function ProgramCard({ program: p, coachName, isCurrent }: { program: CardProgram; coachName?: string | null; isCurrent?: boolean }) {
  const equipment = (p.equipment ?? []).filter((e) => e !== "bodyweight");
  const Icon = GOAL_ICON[p.goal] ?? Dumbbell;
  const hits = [GOAL_SHORT[p.goal] ?? GOAL_LABEL[p.goal] ?? p.goal, ...(equipment.length ? equipment.slice(0, 2).map((e) => EQUIPMENT_LABEL[e] ?? e) : ["Bodyweight only"])];
  return (
    <li className="min-w-0 border-b border-line">
      <Link
        href={`/programs/${p.slug}`}
        className={cn(
          "group -mx-3 grid grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-3.5 px-3 py-5 transition-colors hover:bg-surface",
          isCurrent && "bar-left bg-surface",
        )}
      >
        <span aria-hidden className="mt-0.5 grid size-12 place-items-center rounded-soft border border-line bg-surface text-ink">
          <Icon className="size-6" strokeWidth={1.8} />
        </span>
        <span className="min-w-0">
          <span className="block text-label text-ink-2">
            {isCurrent ? <span className="text-signal-soft">Current · </span> : null}
            {GOAL_LABEL[p.goal] ?? p.goal} · {LEVEL_LABEL[p.difficulty] ?? p.difficulty}
          </span>
          <span className="mt-1.5 block break-words text-display text-[36px] text-ink group-hover:text-signal-soft">{p.name}</span>
          {p.tagline ? <span className="mt-2 block text-[13px] leading-[1.45] text-ink-2">{p.tagline}</span> : null}
          <span className="mt-3 flex flex-wrap gap-1.5">
            {hits.map((h, i) => (
              <Chip key={h} tone={i === 0 ? "signal" : "neutral"}>
                {h}
              </Chip>
            ))}
            {coachName ? <Chip>Coach {coachName}</Chip> : null}
          </span>
        </span>
        <span className="whitespace-nowrap text-right">
          <span className="flex items-baseline justify-end gap-1">
            <span className="font-condensed text-[26px] font-black leading-none text-ink tnum">{pad(p.durationWeeks)}</span>
            <span className="text-[11px] font-bold uppercase text-ink-2">wk</span>
          </span>
          <span className="mt-1 flex items-baseline justify-end gap-1">
            <span className="font-condensed text-[26px] font-black leading-none text-ink tnum">{p.daysPerWeek}</span>
            <span className="text-[11px] font-bold uppercase text-ink-2">/wk</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
