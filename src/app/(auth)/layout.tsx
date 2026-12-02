import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { PhotoPanel } from "@/components/ui/primitives";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <PhotoPanel label="Photo — rack, chalk, low light" className="hidden border-r border-line lg:block">
        <aside className="relative flex min-h-dvh flex-col justify-between p-12">
          <Link href="/" aria-label="DATUM home" className="text-ink">
            <Logo className="h-[35px]" />
          </Link>
          <div className="max-w-md">
            <p className="text-label text-signal">Strength, measured</p>
            <p className="text-display mt-4 text-[72px]">
              Open the app.
              <br />
              Lift what it says.
            </p>
            <p className="mt-6 max-w-[34ch] text-[15px] leading-relaxed text-ink-2">Structured programs, loads based on your last session, and a log that never loses a set.</p>
          </div>
          <dl className="grid max-w-md grid-cols-3 gap-6 border-t border-line pt-5 text-sm text-ink-2">
            <div>
              <dt className="text-label text-ink">Programmed</dt>
              <dd className="mt-1.5">Week by week, day by day.</dd>
            </div>
            <div>
              <dt className="text-label text-ink">Progressive</dt>
              <dd className="mt-1.5">Weight goes up when you earn it.</dd>
            </div>
            <div>
              <dt className="text-label text-ink">Offline-safe</dt>
              <dd className="mt-1.5">Every set autosaves.</dd>
            </div>
          </dl>
        </aside>
      </PhotoPanel>
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" className="mb-10 inline-flex text-ink lg:hidden" aria-label="DATUM home">
          <Logo className="h-[35px]" />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-10">{children}</div>
      </div>
    </div>
  );
}
