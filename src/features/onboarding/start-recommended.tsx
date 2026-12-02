"use client";

import { useTransition, type ReactNode } from "react";
import { Play } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { startRecommendedAction } from "@/app/(app)/onboarding/actions";

/**
 * Starts a recommended program on its default days. The visible label can be short ("START PROGRAM",
 * "START"); the accessible name always says which program, so "Start Foundation Strength" is what
 * a screen reader (and the journey specs) hear.
 */
export function StartRecommendedButton({
  programId,
  programName,
  variant = "primary",
  size = "lg",
  className,
  children,
  icon = true,
}: {
  programId: string;
  programName: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children?: ReactNode;
  icon?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={pending}
      aria-label={pending ? `Starting ${programName}` : `Start ${programName}`}
      icon={icon ? <Play className="size-4" fill="currentColor" strokeWidth={0} aria-hidden /> : undefined}
      onClick={() =>
        startTransition(async () => {
          const res = await startRecommendedAction(programId);
          if (res?.error) toast.push({ tone: "bad", title: `Could not start ${programName}`, body: res.error });
        })
      }
    >
      {pending ? "Starting…" : (children ?? `Start ${programName}`)}
    </Button>
  );
}
