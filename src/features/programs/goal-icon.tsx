import { GOAL_ICON } from "./labels";
import { Tile } from "@/components/ui/rows";

/** The 22 px line icon for a program's goal (barbell, dumbbell, flame, pulse, bolt), as the boards draw it. */
export function GoalIcon({ goal, className }: { goal: string; className?: string }) {
  const icon = GOAL_ICON[goal] ?? GOAL_ICON.get_stronger;
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={icon.d} />
    </svg>
  );
}

/** A goal icon in its 40 px tile beside a program's name. Named after the goal for screen readers. */
export function GoalTile({ goal, line, className }: { goal: string; line?: "line" | "glass"; className?: string }) {
  const icon = GOAL_ICON[goal] ?? GOAL_ICON.get_stronger;
  return (
    <Tile label={icon.label} line={line} className={className}>
      <GoalIcon goal={goal} />
    </Tile>
  );
}
