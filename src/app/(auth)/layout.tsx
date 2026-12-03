import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { Eyebrow } from "@/components/ui/primitives";

/*
 * Sign-in, sign-up and the password screens. Phones: the wordmark, then the form. Wide screens: the
 * form on the right, the wordmark and the strapline on the left (design review D-5: no stock photo).
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden border-r border-line lg:flex lg:min-h-dvh lg:flex-col lg:justify-between lg:p-12">
        <Link href="/" aria-label="DATUM home" className="inline-flex h-11 items-center self-start text-ink">
          <Logo className="h-[35px]" />
        </Link>
        <div className="max-w-md">
          <Eyebrow>Strength, measured</Eyebrow>
          <p className="mt-4 text-display text-[72px] text-ink">
            Open the app.
            <br />
            Lift what it says.
          </p>
          <p className="mt-6 max-w-[34ch] text-[15px] leading-relaxed text-ink-2">Structured programs, loads based on your last workout, and a log that never loses a set.</p>
        </div>
        <dl className="grid max-w-md grid-cols-3 gap-6 border-t border-line pt-5 text-[13px] leading-[1.45] text-ink-2">
          <div>
            <dt className="text-heading text-ink">Programmed</dt>
            <dd className="mt-1.5">Week by week, day by day.</dd>
          </div>
          <div>
            <dt className="text-heading text-ink">Progressive</dt>
            <dd className="mt-1.5">Weight goes up when you earn it.</dd>
          </div>
          <div>
            <dt className="text-heading text-ink">Offline-safe</dt>
            <dd className="mt-1.5">Every set autosaves.</dd>
          </div>
        </dl>
      </aside>
      <div className="flex flex-col px-5 pb-9 pt-[44px] sm:px-10 lg:pt-8">
        <Link href="/" className="-my-1 inline-flex h-11 items-center self-start text-ink lg:hidden" aria-label="DATUM home">
          <Logo className="h-[35px]" />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col pt-[30px] lg:justify-center lg:pt-0">{children}</div>
        <nav aria-label="Legal" className="mx-auto mt-6 flex w-full max-w-sm flex-wrap gap-x-5 text-[12px]">
          {[
            ["/privacy", "Privacy"],
            ["/terms", "Terms"],
            ["/credits", "Data & credits"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="inline-flex h-11 items-center text-ink-3 underline-offset-2 hover:text-ink hover:underline">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
