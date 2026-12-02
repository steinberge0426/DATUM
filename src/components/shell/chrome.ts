/*
 * Class strings shared by the real navigation (app-nav.tsx) and its Suspense fallback
 * (nav-shell.tsx), so a cold load never flashes a bar of a different size or colour.
 */
export const RAIL = "fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-app px-3 py-6 lg:flex";
export const TOPBAR = "pt-safe sticky top-0 z-30 border-b border-line bg-app lg:hidden";
export const TOPBAR_ROW = "flex h-14 items-center justify-between px-5";
export const DOCK = "fixed inset-x-0 bottom-0 z-30 lg:hidden";
export const DOCK_H = "h-[72px] short:h-14";
