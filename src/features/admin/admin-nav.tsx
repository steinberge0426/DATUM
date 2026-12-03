import Link from "next/link";
import { cn } from "@/lib/cn";

const ITEMS = [
  { key: "overview", href: "/admin", label: "Overview" },
  { key: "programs", href: "/admin/programs", label: "Programs" },
  { key: "exercises", href: "/admin/exercises", label: "Exercises" },
  { key: "accounts", href: "/admin/accounts", label: "Accounts" },
] as const;

/** Sub-navigation for the admin area. Render it only after `requireAdmin()` passed; `accounts` only for role admin (coaches never see the list). */
export function AdminNav({ active, accounts = false }: { active: "overview" | "programs" | "exercises" | "accounts"; accounts?: boolean }) {
  return (
    <nav aria-label="Admin sections" className="mb-6 flex items-stretch border-b border-line">
      <div className="scrollbar-none -ml-px flex overflow-x-auto">
        {ITEMS.filter((it) => it.key !== "accounts" || accounts).map((it) => {
          const current = it.key === active;
          return (
            <Link
              key={it.key}
              href={it.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex h-11 shrink-0 items-center whitespace-nowrap px-5 text-[12px] font-extrabold uppercase tracking-[0.1em] transition-colors",
                current ? "bar-left bg-surface text-ink" : "text-ink-2 hover:bg-surface hover:text-ink",
              )}
            >
              {it.label}
            </Link>
          );
        })}
      </div>
      <Link href="/" className="ml-auto hidden h-11 shrink-0 items-center whitespace-nowrap px-5 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-2 hover:text-ink sm:flex">
        &larr; Back to app
      </Link>
    </nav>
  );
}
