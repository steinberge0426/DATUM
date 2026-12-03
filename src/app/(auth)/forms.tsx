"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { PlasmaBlob } from "@/components/ui/plasma";
import { Check, X } from "lucide-react";
import {
  forgotPasswordAction,
  loginAction,
  resetPasswordAction,
  signupAction,
  verifyEmailAction,
  type FormState,
} from "./actions";

function fe(state: FormState, k: string) {
  return state?.fieldErrors?.[k]?.[0];
}

/** Drop any pages cached for a previous user on this device. */
function useClearUserCache() {
  useEffect(() => {
    navigator.serviceWorker?.controller?.postMessage({ type: "clear-user-cache" });
  }, []);
}

/** Message box after an action succeeded: a card with the accent bar on its left edge. */
const statusBox = "rounded-soft border border-line bg-surface px-[18px] py-4 text-[13px] leading-relaxed text-ink-2 shadow-[inset_3px_0_0_var(--color-signal),var(--shadow-raise)]";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  useClearUserCache();
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next ?? "/"} />
      <FormError message={state?.error} />
      <Field label="Email" htmlFor="email" error={fe(state, "email")}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required aria-invalid={!!fe(state, "email")} className="h-14" />
      </Field>
      <div className="relative">
        <Field label="Password" htmlFor="password" error={fe(state, "password")}>
          <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fe(state, "password")} className="relative z-10 h-14" />
        </Field>
        {/* Sits in the label row; the input above is raised so it wins any overlap. */}
        <Link href="/forgot-password" className="absolute -right-2 -top-3.5 inline-flex h-11 items-center px-2 text-[12px] font-bold text-ink-2 hover:text-ink">
          Forgot?
        </Link>
      </div>
      {/* The one blue thing on the screen emits the light: a field drifts under the button. */}
      <div className="relative mt-2">
        <PlasmaBlob style={{ left: 40, top: -50, width: 270, height: 170 }} />
        <Button type="submit" variant="primary" size="xl" className="relative w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </div>
    </form>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, undefined);
  const [tz, setTz] = useState("UTC");
  useEffect(() => {
    // Timezone decides which calendar day "today" is for the program schedule.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  }, []);
  if (state?.ok) {
    // Shown when the address already has an account (the mail says so; the page never says it here),
    // and, with confirm-first sign-up (X-8), for a new address too: the same words either way.
    return (
      <div className="flex flex-col gap-5">
        <div role="status" className={statusBox}>
          {state.message}
        </div>
        <ButtonLink href="/login" variant="primary" size="xl" className="w-full">
          Go to sign in
        </ButtonLink>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="timezone" value={tz} />
      <FormError message={state?.error} />
      <Field label="Name" htmlFor="name" error={fe(state, "name")}>
        <Input id="name" name="name" autoComplete="name" required aria-invalid={!!fe(state, "name")} className="h-14" />
      </Field>
      <Field label="Email" htmlFor="email" error={fe(state, "email")}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required aria-invalid={!!fe(state, "email")} className="h-14" />
      </Field>
      <Field label="Password" htmlFor="password" error={fe(state, "password")} hint="At least 8 characters. Stored hashed, never in plain text.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} aria-invalid={!!fe(state, "password")} className="h-14" />
      </Field>
      <Button type="submit" variant="primary" size="xl" className="mt-2 w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, undefined);
  if (state?.ok) {
    return (
      <div role="status" className={statusBox}>
        {state.message}
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormError message={state?.error} />
      <Field label="Email" htmlFor="email" error={fe(state, "email")}>
        <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fe(state, "email")} className="h-14" />
      </Field>
      <Button type="submit" variant="primary" size="xl" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}

/**
 * The email-verification link lands here; the token is only consumed when the person presses
 * Confirm (a POST), never by the GET that renders the page (X-11).
 */
export function VerifyEmailForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(verifyEmailAction, undefined);
  if (state?.ok || state?.error) {
    const ok = Boolean(state.ok);
    return (
      <div className="flex flex-col items-start gap-6">
        <span
          aria-hidden
          className={ok ? "grid size-[72px] place-items-center rounded-soft bg-signal text-signal-ink shadow-cta" : "grid size-[72px] place-items-center rounded-soft border border-bad/40 bg-bad/8 text-bad"}
        >
          {ok ? <Check className="size-10" strokeWidth={3.2} /> : <X className="size-10" strokeWidth={3.2} />}
        </span>
        <p role="status" className={ok ? "max-w-[30ch] text-[17px] font-bold leading-snug text-ink" : "max-w-[30ch] text-[17px] font-bold leading-snug text-bad"}>
          {ok ? state.message : state.error}
        </p>
        <ButtonLink href="/" variant="primary" size="xl" className="mt-2 w-full">
          {ok ? "Continue to DATUM" : "Back to DATUM"}
        </ButtonLink>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <p className="max-w-[32ch] text-[14px] leading-relaxed text-ink-2">Press the button to confirm this address belongs to you.</p>
      <Button type="submit" variant="primary" size="xl" className="w-full" disabled={pending}>
        {pending ? "Confirming…" : "Confirm email"}
      </Button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, undefined);
  if (state?.ok) {
    return (
      <div className="flex flex-col gap-5">
        <div role="status" className={statusBox}>
          {state.message}
        </div>
        <ButtonLink href="/login" variant="primary" size="xl" className="w-full">
          Go to sign in
        </ButtonLink>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      <FormError message={state?.error ?? fe(state, "token")} />
      <Field label="New password" htmlFor="password" error={fe(state, "password")}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required aria-invalid={!!fe(state, "password")} className="h-14" />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={fe(state, "confirm")}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={!!fe(state, "confirm")} className="h-14" />
      </Field>
      <Button type="submit" variant="primary" size="xl" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}
