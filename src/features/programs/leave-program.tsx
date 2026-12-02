"use client";

import { useState, useTransition } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { leaveProgramAction } from "@/app/(app)/programs/actions";

export function LeaveProgramButton({ enrollmentId, programName }: { enrollmentId: string; programName: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function leave() {
    setError(null);
    startTransition(async () => {
      const res = await leaveProgramAction(enrollmentId);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setOpen(false);
      toast.push({ tone: "ok", title: `You left ${programName}`, body: "Your workout history is unchanged." });
    });
  }

  return (
    <>
      <Button variant="quiet" className="-ml-1 h-11 px-1 normal-case tracking-normal text-hint hover:bg-transparent" onClick={() => setOpen(true)} icon={<LogOut className="size-4" aria-hidden />}>
        Leave program
      </Button>
      <Sheet
        open={open}
        onClose={() => (pending ? undefined : setOpen(false))}
        title={`Leave ${programName}?`}
        description="The schedule stops and home asks you to pick a program."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Stay on program
            </Button>
            <Button variant="danger" onClick={leave} disabled={pending}>
              {pending ? "Leaving…" : "Leave program"}
            </Button>
          </div>
        }
      >
        <FormError message={error} />
        <p className="text-sm text-ink-2">
          Workouts you logged, personal records and progress charts stay. You can start this program again later, from week 1.
        </p>
      </Sheet>
    </>
  );
}
