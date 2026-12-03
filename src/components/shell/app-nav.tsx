"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Apple, BarChart3, Dumbbell, History, House, LayoutGrid, Library, Search, Settings, Shield, User, Bell, Activity } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "./logo";
import { DOCK, RAIL, TOPBAR, TOPBAR_ROW } from "./chrome";
import { GlassDock } from "@/components/ui/dock";
import { Sheet } from "@/components/ui/sheet";

const PRIMARY = [
  { href: "/", label: "Home", icon: House },
  { href: "/workout", label: "Workout", icon: Dumbbell },
  { href: "/programs", label: "Programs", icon: LayoutGrid },
  { href: "/exercises", label: "Exercises", icon: Library },
  { href: "/progress", label: "Progress", icon: BarChart3 },
  { href: "/nutrition", label: "Nutrition", icon: Apple },
  { href: "/history", label: "History", icon: History },
  { href: "/profile", label: "Profile", icon: User },
] as const;

const SECONDARY = [
  { href: "/search", label: "Search", icon: Search },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/body", label: "Body", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

const MOBILE = ["/", "/workout", "/programs", "/progress"];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/* Rail item: tracked caps in a soft row; the active one takes the hot fill. */
const railItem = (active: boolean) =>
  cn(
    "group flex h-11 items-center gap-3 rounded-soft px-3 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors",
    active ? "bg-hot text-ink" : "text-ink-2 hover:bg-surface hover:text-ink",
  );

/* Dock item: 85 %-width caps so five words sit in 390 px with room; the active one is lit. */
const dockItem = (active: boolean) =>
  cn(
    "flex h-[72px] w-full flex-col items-center justify-center gap-2 px-1 text-[11px] font-bold font-nav uppercase tracking-[0.04em] whitespace-nowrap short:h-14 short:gap-1.5",
    active ? "text-signal-strong" : "text-ink-2",
  );

/**
 * `onboarded={false}` is the first run: the wordmark alone, no destinations, so the person
 * answers the setup questions before they can wander into an empty app (design review D-11).
 */
export function AppNav({ isAdmin, unread, onboarded = true }: { isAdmin: boolean; unread: number; onboarded?: boolean }) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);

  if (!onboarded) {
    return (
      <>
        <aside className={RAIL}>
          <span className="mb-8 inline-flex h-11 items-center px-3">
            <Logo className="h-[22px]" />
          </span>
        </aside>
        <header className={TOPBAR}>
          <div className={TOPBAR_ROW}>
            <span className="inline-flex h-11 items-center">
              <Logo className="h-[22px]" />
            </span>
          </div>
        </header>
      </>
    );
  }

  return (
    <>
      {/* Desktop / tablet rail */}
      <aside className={RAIL}>
        <Link href="/" className="mb-8 inline-flex h-11 items-center px-3" aria-label="DATUM home">
          <Logo className="h-[22px]" />
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
          {PRIMARY.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={railItem(active)}>
                <Icon className={cn("size-[18px]", active ? "text-signal-strong" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={1.8} />
                {label}
              </Link>
            );
          })}
          <div className="my-3 border-t border-line" />
          {SECONDARY.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={railItem(active)}>
                <Icon className={cn("size-[18px]", active ? "text-signal-strong" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={1.8} />
                {label}
                {href === "/notifications" && unread > 0 ? (
                  <span className="ml-auto rounded-soft bg-signal px-1.5 py-0.5 text-[10px] font-black text-signal-ink tnum" aria-label={`${unread} unread`}>
                    {unread}
                  </span>
                ) : null}
              </Link>
            );
          })}
          {isAdmin ? (
            <Link href="/admin" aria-current={isActive(pathname, "/admin") ? "page" : undefined} className={railItem(isActive(pathname, "/admin"))}>
              <Shield className={cn("size-[18px]", isActive(pathname, "/admin") ? "text-signal-strong" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={1.8} /> Admin
            </Link>
          ) : null}
        </nav>
      </aside>

      {/* Mobile top bar: solid ground, the wordmark in a 44 px target, two quiet icons */}
      <header className={TOPBAR}>
        <div className={TOPBAR_ROW}>
          <Link href="/" aria-label="DATUM home" className="inline-flex h-11 items-center">
            <Logo className="h-[22px]" />
          </Link>
          <div className="-mr-2 flex items-center">
            <Link href="/search" aria-label="Search" className="inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink">
              <Search className="size-[22px]" strokeWidth={1.8} />
            </Link>
            <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative inline-flex size-11 items-center justify-center rounded-soft text-ink-2 hover:bg-surface-3 hover:text-ink">
              <Bell className="size-[22px]" strokeWidth={1.8} />
              {unread > 0 ? <span className="absolute right-2.5 top-2.5 size-2 bg-signal shadow-halo" aria-hidden /> : null}
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation: the glass dock, a lit bar above the active label, no icons */}
      <GlassDock as="nav" aria-label="Main" className={DOCK}>
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {PRIMARY.filter((p) => MOBILE.includes(p.href)).map(({ href, label }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? "page" : undefined} className={dockItem(active)}>
                  <span aria-hidden className={cn("h-[2px] w-[18px] rounded-bar", active ? "bg-signal shadow-halo" : "bg-transparent")} />
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMore(true)} className={dockItem(false)} aria-haspopup="dialog">
              <span aria-hidden className="h-[2px] w-[18px] bg-transparent" />
              More
            </button>
          </li>
        </ul>
      </GlassDock>

      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <ul className="grid grid-cols-2 gap-2 pb-2">
          {[
            { href: "/exercises", label: "Exercises", icon: Library },
            { href: "/nutrition", label: "Nutrition", icon: Apple },
            { href: "/history", label: "History", icon: History },
            { href: "/body", label: "Body", icon: Activity },
            { href: "/profile", label: "Profile", icon: User },
            { href: "/settings", label: "Settings", icon: Settings },
            ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: Shield }] : []),
          ].map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => setMore(false)}
                className="flex h-14 items-center gap-3 rounded-soft border border-line bg-surface px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:border-line-strong"
              >
                <Icon className="size-5 text-signal-strong" strokeWidth={1.8} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
