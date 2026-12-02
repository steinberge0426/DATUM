import { cn } from "@/lib/cn";
import { GlassDock } from "@/components/ui/dock";
import { Logo } from "./logo";
import { DOCK, DOCK_H, RAIL, TOPBAR, TOPBAR_ROW } from "./chrome";

/** Static stand-in for the navigation while the session loads (no runtime hooks). Same chrome as AppNav. */
export function NavShell() {
  return (
    <>
      <aside aria-hidden className={RAIL}>
        <span className="mb-8 inline-flex h-11 items-center px-3">
          <Logo className="h-[22px]" />
        </span>
      </aside>
      <div aria-hidden className={TOPBAR}>
        <div className={TOPBAR_ROW}>
          <span className="inline-flex h-11 items-center">
            <Logo className="h-[22px]" />
          </span>
        </div>
      </div>
      <GlassDock aria-hidden className={cn(DOCK, DOCK_H)} />
    </>
  );
}
