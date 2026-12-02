"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Play } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";

type Props =
  | { kind: "program"; enrollmentId: string; weekNumber: number; dayNumber: number; label?: string; size?: "lg" | "xl"; variant?: ButtonVariant; className?: string }
  | { kind: "empty"; name?: string; label?: string; size?: "lg" | "xl"; variant?: ButtonVariant; className?: string };

export function StartWorkoutButton(props: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    const workoutId = crypto.randomUUID();
    const body =
      props.kind === "program"
        ? { kind: "program", workoutId, enrollmentId: props.enrollmentId, weekNumber: props.weekNumber, dayNumber: props.dayNumber }
        : { kind: "empty", workoutId, name: props.name };
    const res = await apiFetch<{ id: string }>("/api/workouts", { method: "POST", body });
    if (!res.ok) {
      setPending(false);
      toast.push({ tone: "bad", title: "Could not start the workout", body: res.error, action: { label: "Retry", onClick: start } });
      return;
    }
    router.push(`/workout/${res.data.id}`);
  }

  return (
    <Button
      variant={props.variant ?? "primary"}
      size={props.size ?? "xl"}
      onClick={start}
      disabled={pending}
      className={props.className}
      icon={(props.variant ?? "primary") === "primary" ? <Play className="size-4 shrink-0" fill="currentColor" strokeWidth={0} /> : undefined}
    >
      {pending ? "Loading workout…" : props.label ?? "Start workout"}
    </Button>
  );
}
