"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Apple, BarChart3, Dumbbell, History, House, LayoutGrid, Library, Search, Settings, Shield, User, Bell, Activity } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "./logo";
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

/* Rail item: tracked caps, a 3px accent bar on the left when active (the "logged" mark). */
const railItem = (active: boolean) =>
  cn(
    "group flex h-11 items-center gap-3 rounded-xs px-3 text-[12px] font-extrabold uppercase tracking-[0.08em] transition-colors",
    active ? "bar-left bg-surface text-ink" : "text-ink-2 hover:bg-surface hover:text-ink",
  );

export function AppNav({ isAdmin, unread }: { isAdmin: boolean; unread: number }) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);

  return (
    <>
      {/* Desktop / tablet rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-app px-3 py-6 lg:flex">
        <Link href="/" className="mb-8 px-3" aria-label="DATUM home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
          {PRIMARY.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={railItem(active)}>
                <Icon className={cn("size-[18px]", active ? "text-signal" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={2} />
                {label}
              </Link>
            );
          })}
          <div className="my-3 border-t border-line" />
          {SECONDARY.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={railItem(active)}>
                <Icon className={cn("size-[18px]", active ? "text-signal" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={2} />
                {label}
                {href === "/notifications" && unread > 0 ? (
                  <span className="ml-auto rounded-xs bg-signal px-1.5 py-0.5 text-[10px] font-black text-signal-ink tnum" aria-label={`${unread} unread`}>
                    {unread}
                  </span>
                ) : null}
              </Link>
            );
          })}
          {isAdmin ? (
            <Link href="/admin" aria-current={isActive(pathname, "/admin") ? "page" : undefined} className={railItem(isActive(pathname, "/admin"))}>
              <Shield className={cn("size-[18px]", isActive(pathname, "/admin") ? "text-signal" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={2} /> Admin
            </Link>
          ) : null}
        </nav>
      </aside>

      {/* Mobile top bar */}
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-app lg:hidden">
        <div className="flex h-14 items-center justify-between px-5">
          <Link href="/" aria-label="DATUM home">
            <Logo />
          </Link>
          <div className="-mr-2 flex items-center">
            <Link href="/search" aria-label="Search" className="inline-flex size-11 items-center justify-center rounded-xs text-ink-2 hover:bg-surface-3 hover:text-ink">
              <Search className="size-5" />
            </Link>
            <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative inline-flex size-11 items-center justify-center rounded-xs text-ink-2 hover:bg-surface-3 hover:text-ink">
              <Bell className="size-5" />
              {unread > 0 ? <span className="absolute right-2.5 top-2.5 size-2 bg-signal" aria-hidden /> : null}
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation: a bar above the active label, no icons */}
      <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-app shadow-dock lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {PRIMARY.filter((p) => MOBILE.includes(p.href)).map(({ href, label }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-[72px] flex-col items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.06em]", active ? "text-signal" : "text-ink-2")}
                >
                  <span aria-hidden className={cn("h-[2px] w-[18px]", active ? "bg-signal" : "bg-transparent")} />
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMore(true)}
              className="flex h-[72px] w-full flex-col items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-2"
              aria-haspopup="dialog"
            >
              <span aria-hidden className="h-[2px] w-[18px] bg-transparent" />
              More
            </button>
          </li>
        </ul>
      </nav>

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
                className="flex h-14 items-center gap-3 rounded-xs border border-line px-4 text-[12px] font-extrabold uppercase tracking-[0.08em] text-ink hover:border-line-strong"
              >
                <Icon className="size-5 text-ink-2" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
