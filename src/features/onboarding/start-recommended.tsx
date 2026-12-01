"use client";

import { useTransition } from "react";
import { Play } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { startRecommendedAction } from "@/app/(app)/onboarding/actions";

export function StartRecommendedButton({
  programId,
  programName,
  variant = "primary",
  size = "lg",
  className,
}: {
  programId: string;
  programName: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={pending}
      icon={<Play className="size-4" fill="currentColor" strokeWidth={0} aria-hidden />}
      onClick={() =>
        startTransition(async () => {
          const res = await startRecommendedAction(programId);
          if (res?.error) toast.push({ tone: "bad", title: `Could not start ${programName}`, body: res.error });
        })
      }
    >
      {pending ? "Starting…" : `Start ${programName}`}
    </Button>
  );
}
