import type { Metadata } from "next";
import Form from "next/form";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { requireAdmin } from "@/server/auth/dal";
import { listAccounts, type AdminAccount } from "@/server/services/admin-accounts";
import { getSettings } from "@/server/services/settings";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Card, Chip, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";
import { AdminNav } from "@/features/admin/admin-nav";
import { RoleSelect } from "@/features/admin/role-select";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Accounts · Admin" };

/* Table layout from 1400 px: below that (laptops with the side rail included) the columns plus the role menu do not fit.
 * The email column gets the largest share so typical addresses stay on one line. */
const COLS = "min-[1400px]:grid-cols-[minmax(120px,1fr)_minmax(180px,2fr)_6.5rem_5rem_minmax(110px,1fr)_5rem_7rem_7.5rem]";
const ROLE_LABEL = { admin: "Admin", coach: "Coach", user: "Member" } as const;

export default function AdminAccountsPage(props: PageProps<"/admin/accounts">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Accounts {...props} />
    </Suspense>
  );
}

async function Accounts({ searchParams }: PageProps<"/admin/accounts">) {
  // Email addresses are personal data: admins only, not coaches (who can edit content).
  const admin = await requireAdmin();
  if (admin.role !== "admin") notFound();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").slice(0, 80);
  const [rows, settings] = await Promise.all([listAccounts({ q }), getSettings(admin.id)]);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: settings.timezone });
  const when = (d: Date | null) => (d ? date.format(d) : null);
  const confirmed = rows.filter((r) => r.emailConfirmed).length;

  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        eyebrow={
          <span className="tnum">
            {rows.length} {rows.length === 1 ? "account" : "accounts"}, {confirmed} with a confirmed email{q ? ", filtered" : ""}
          </span>
        }
        title="Accounts"
        className="border-b border-line pb-6 [&_h1]:text-[56px]"
      />
      <AdminNav active="accounts" accounts />

      <Form role="search" action="/admin/accounts" className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1 sm:max-w-[420px]">
          <span className="sr-only">Search accounts</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-2" aria-hidden />
          <input type="search" name="q" defaultValue={q} placeholder="Search by name or email" className={cn(inputClass, "h-10 pl-9 text-[14px]")} />
        </label>
        <button type="submit" className={buttonClass("secondary", "sm", "h-10 px-4 text-[12px] sm:ml-auto")}>
          Search
        </button>
      </Form>

      {rows.length === 0 ? (
        <EmptyState
          title={q ? "No accounts match" : "No accounts yet"}
          body={q ? "Try part of a name or an email address." : "People appear here as soon as they sign up."}
          action={
            q ? (
              <ButtonLink href="/admin/accounts" variant="secondary">
                Clear search
              </ButtonLink>
            ) : undefined
          }
        />
      ) : (
        <Card aria-label="Accounts" className="overflow-hidden">
          <div className={`hidden gap-3 border-b border-line px-6 py-3.5 text-label text-ink-2 min-[1400px]:grid ${COLS}`}>
            <span>Name</span>
            <span>Email</span>
            <span>Signed up</span>
            <span>Confirmed</span>
            <span>Program</span>
            <span className="text-right">Workouts</span>
            <span>Last sign-in</span>
            <span>Role</span>
          </div>
          <ul>
            {rows.map((a) => (
              <AccountRow key={a.id} a={a} when={when} self={a.id === admin.id} />
            ))}
          </ul>
          <p className="px-6 py-3.5 text-[12px] text-ink-2 tnum">
            Showing {rows.length}, newest sign-ups first{q ? ", matching name or email" : ""}. Changing a role takes effect straight away.
          </p>
        </Card>
      )}
    </div>
  );
}

function AccountRow({ a, when, self }: { a: AdminAccount; when: (d: Date | null) => string | null; self: boolean }) {
  const workouts = `${a.workoutsDone} ${a.workoutsDone === 1 ? "workout" : "workouts"}`;
  // Phones and tablets: one sentence instead of the columns.
  const summary = [
    `Signed up ${when(a.signedUpAt)}.`,
    a.emailConfirmed ? "Email confirmed." : "Email not confirmed.",
    a.program ? `On ${a.program}.` : a.onboarded ? "No program." : "Setup not finished.",
    `${workouts} done.`,
    a.lastSignInAt ? `Last signed in ${when(a.lastSignInAt)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li className={`grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line px-5 py-3 sm:px-6 min-[1400px]:py-2.5 ${COLS}`}>
      <span className="min-w-0">
        <span className="block text-[14px] font-bold tracking-[0.01em] text-ink [overflow-wrap:anywhere]">{a.name}</span>
        <span className="mt-0.5 block text-[13px] text-ink-2 [overflow-wrap:anywhere] min-[1400px]:hidden">{a.email}</span>
        <span className="mt-1 block text-[12px] leading-snug text-ink-3 min-[1400px]:hidden">{summary}</span>
      </span>
      <span className="self-start justify-self-end min-[1400px]:order-last min-[1400px]:self-center min-[1400px]:justify-self-start">
        {/* Members and coaches can be switched here; admins (and your own row) only show the label. */}
        {a.role === "admin" || self ? (
          <Chip tone={a.role === "admin" ? "signal" : "neutral"}>{ROLE_LABEL[a.role]}</Chip>
        ) : (
          <RoleSelect accountId={a.id} name={a.name} role={a.role} />
        )}
      </span>
      <span className="hidden text-[13px] text-ink [overflow-wrap:anywhere] min-[1400px]:block">{a.email}</span>
      <span className="hidden text-[13px] text-ink-2 tnum min-[1400px]:block">{when(a.signedUpAt)}</span>
      <span className={cn("hidden text-[13px] min-[1400px]:block", a.emailConfirmed ? "text-ink-2" : "text-ink-3")}>{a.emailConfirmed ? "Yes" : "No"}</span>
      <span className="hidden text-[13px] text-ink-2 min-[1400px]:block">{a.program ?? <span className="text-ink-3">{a.onboarded ? "None" : "Setup not finished"}</span>}</span>
      <span className="hidden text-right font-semicondensed text-[18px] font-extrabold text-ink tnum min-[1400px]:block">{a.workoutsDone}</span>
      <span className="hidden text-[13px] text-ink-2 tnum min-[1400px]:block">{when(a.lastSignInAt) ?? <span className="text-ink-3">Never</span>}</span>
    </li>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading accounts">
      <Skeleton className="h-3 w-56" />
      <Skeleton className="mt-4 h-12 w-64" />
      <Skeleton className="mt-8 h-11 w-full" />
      <Skeleton className="mt-6 h-10 w-full" />
      <Skeleton className="mt-5 h-[24rem]" />
    </div>
  );
}
