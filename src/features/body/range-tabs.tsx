import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The range control on the Body board: equal cells in one soft rectangle, the active one chalk on
 * black. Links rather than a client tablist so the chosen range survives a reload (?range=).
 */
export function RangeTabs({ items, active, label }: { items: { key: string; label: string; long: string; href: string }[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="grid overflow-hidden rounded-soft border border-line" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it, i) => {
        const on = it.key === active;
        return (
          <Link
            key={it.key}
            href={it.href}
            aria-current={on ? "page" : undefined}
            aria-label={it.long}
            className={cn(
              "flex h-11 items-center justify-center whitespace-nowrap text-[11px] font-extrabold uppercase tracking-[0.06em] transition-colors focus-visible:outline-offset-[-3px]",
              i > 0 && "border-l border-line",
              on ? "bg-chalk text-iron-950" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
            )}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
