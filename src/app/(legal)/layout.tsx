import Link from "next/link";
import { Logo } from "@/components/shell/logo";

/* Privacy, Terms and Data & credits: public pages, readable signed in or out. */
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto w-full max-w-[760px] px-5 pb-12 pt-[44px] sm:px-10 lg:pt-10">
      <Link href="/" className="-my-1 inline-flex h-11 items-center text-ink" aria-label="DATUM home">
        <Logo className="h-[35px]" />
      </Link>
      <main className="mt-8">{children}</main>
    </div>
  );
}
