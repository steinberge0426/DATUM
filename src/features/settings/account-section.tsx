"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, BadgeCheck, Download, LogOut, MailWarning, MonitorSmartphone } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Card } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { logoutAction, resendVerificationAction } from "@/app/(auth)/actions";
import { changePasswordAction, deleteAccountAction, signOutEverywhereAction, type SettingsResult } from "@/app/(app)/settings/actions";
import { Row } from "./controls";

function fe(state: SettingsResult, k: string) {
  return state?.fieldErrors?.[k]?.[0];
}

/** Drop pages cached for this account on this device (service worker). */
function clearUserCache() {
  navigator.serviceWorker?.controller?.postMessage({ type: "clear-user-cache" });
}

export function AccountSection({ email, emailVerified, hasPassword }: { email: string; emailVerified: boolean; hasPassword: boolean }) {
  const toast = useToast();
  const [resending, startResend] = useTransition();
  const [signingOut, startSignOut] = useTransition();
  const [everywhereOpen, setEverywhereOpen] = useState(false);

  return (
    <div className="space-y-8">
      <section aria-labelledby="account-h">
        <h2 id="account-h" className="mb-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink-2">
          Account
        </h2>
        <Card className="divide-y divide-line">
          <Row
            title="Email"
            description={
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-all text-[13px] text-ink">{email}</span>
                {emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-ok">
                    <BadgeCheck className="size-4" aria-hidden /> Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-warn">
                    <MailWarning className="size-4" aria-hidden /> Not verified
                  </span>
                )}
              </span>
            }
          >
            {!emailVerified ? (
              <Button
                variant="secondary"
                disabled={resending}
                onClick={() =>
                  startResend(async () => {
                    const res = await resendVerificationAction();
                    if (res?.error) toast.push({ tone: "bad", title: "Could not send the link", body: res.error });
                    else toast.push({ tone: "ok", title: "Check your inbox", body: res?.message });
                  })
                }
              >
                {resending ? "Sending…" : "Resend confirmation"}
              </Button>
            ) : null}
          </Row>
          {hasPassword ? <ChangePassword /> : null}
          <Row title="Sign out" description="Sign out on this device.">
            <Button
              variant="secondary"
              disabled={signingOut}
              icon={<LogOut className="size-4" aria-hidden />}
              onClick={() =>
                startSignOut(async () => {
                  clearUserCache();
                  await logoutAction();
                })
              }
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </Button>
          </Row>
          <Row title="Sign out of all devices" description="Ends every session, including this one. Use it if you lost a phone or signed in somewhere shared.">
            <Button variant="secondary" icon={<MonitorSmartphone className="size-4" aria-hidden />} onClick={() => setEverywhereOpen(true)}>
              Sign out everywhere
            </Button>
          </Row>
        </Card>
      </section>

      <section aria-labelledby="data-h">
        <h2 id="data-h" className="mb-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink-2">
          Your data
        </h2>
        <Card className="divide-y divide-line">
          <Row title="Export your data" description="A JSON file with your profile, settings, workouts with every set, records, body metrics, nutrition and programs.">
            <a href="/api/export" download className={buttonClass("secondary", "md")}>
              <Download className="size-4" aria-hidden /> Download export
            </a>
          </Row>
          {hasPassword ? <DeleteAccount /> : null}
        </Card>
      </section>

      <Sheet
        open={everywhereOpen}
        onClose={() => (signingOut ? undefined : setEverywhereOpen(false))}
        title="Sign out of all devices?"
        description="Every session ends, including this one. You will need your password to sign in again."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEverywhereOpen(false)} disabled={signingOut}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={signingOut}
              onClick={() =>
                startSignOut(async () => {
                  clearUserCache();
                  await signOutEverywhereAction();
                })
              }
            >
              {signingOut ? "Signing out…" : "Sign out everywhere"}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-2">Workouts that are still waiting to sync on other devices will upload after you sign in there again.</p>
      </Sheet>
    </div>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const last = useRef<SettingsResult>(undefined);

  useEffect(() => {
    if (state && state !== last.current && state.ok) {
      toast.push({ tone: "ok", title: state.message ?? "Password changed." });
      formRef.current?.reset();
      setOpen(false);
    }
    last.current = state;
  }, [state, toast]);

  return (
    <div>
      <Row title="Password" description="Change the password you sign in with.">
        <Button variant="secondary" aria-expanded={open} aria-controls="change-password" onClick={() => setOpen((o) => !o)}>
          {open ? "Cancel" : "Change password"}
        </Button>
      </Row>
      {open ? (
        <form id="change-password" ref={formRef} action={action} className="space-y-4 border-t border-line bg-surface-2 px-5 py-5" noValidate>
          <FormError message={state?.error} />
          <Field label="Current password" htmlFor="pw-current" error={fe(state, "current")}>
            <Input id="pw-current" name="current" type="password" autoComplete="current-password" required aria-invalid={!!fe(state, "current")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New password" htmlFor="pw-next" error={fe(state, "next")} hint="At least 8 characters.">
              <Input id="pw-next" name="next" type="password" autoComplete="new-password" required minLength={8} aria-invalid={!!fe(state, "next")} />
            </Field>
            <Field label="Confirm new password" htmlFor="pw-confirm" error={fe(state, "confirm")}>
              <Input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={!!fe(state, "confirm")} />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving…" : "Save new password"}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteAccountAction, undefined);
  return (
    <>
      <Row title="Delete account" description="Permanently removes your account and everything in it. This cannot be undone.">
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete account
        </Button>
      </Row>
      <Sheet open={open} onClose={() => (pending ? undefined : setOpen(false))} title="Delete your account?" description="Your workouts, records, body metrics, photos, nutrition logs and programs are erased for good.">
        <form
          action={action}
          onSubmit={() => clearUserCache()}
          className="space-y-4"
          noValidate
        >
          <p className="flex gap-2.5 rounded-soft border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-ink">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" aria-hidden />
            <span>
              There is no recovery. Download an export first if you want to keep a copy of your training history.
            </span>
          </p>
          <FormError message={state?.error} />
          <Field label="Type your password to confirm" htmlFor="delete-password" error={fe(state, "password")}>
            <Input id="delete-password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fe(state, "password")} />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" disabled={pending}>
              {pending ? "Deleting…" : "Delete everything"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
