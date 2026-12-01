import { Logo } from "./logo";

/** Static stand-in for the navigation while the session loads (no runtime hooks). */
export function NavShell() {
  return (
    <>
      <aside aria-hidden className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-app px-6 py-6 lg:block">
        <Logo />
      </aside>
      <div aria-hidden className="pt-safe sticky top-0 z-30 h-14 border-b border-line bg-app lg:hidden" />
      <div aria-hidden className="pb-safe fixed inset-x-0 bottom-0 z-30 h-[72px] border-t border-line bg-app lg:hidden" />
    </>
  );
}
