"use client";

import { useState } from "react";
import type { Snapshot } from "../store";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

/** "Finish workout?" — confirms, warns about unsaved changes offline, offers discard. */
export function FinishSheet({ snap, doneSets, totalSets, onClose, onFinish, onDiscard }: { snap: Snapshot; doneSets: number; totalSets: number; onClose: () => void; onFinish: () => Promise<boolean>; onDiscard: () => void }) {
  const [pending, setPending] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const remaining = totalSets - doneSets;
  return (
    <Sheet open onClose={onClose} title="Finish workout?" description={remaining > 0 ? `${remaining} planned set${remaining === 1 ? "" : "s"} not logged. They will not count.` : "Every planned set is logged."}>
      {snap.outbox.length ? (
        <p className="mb-4 rounded-soft border border-line bg-surface-2 p-3.5 text-sm text-ink-2">
          {snap.status === "offline" ? `You are offline with ${snap.outbox.length} unsaved change${snap.outbox.length === 1 ? "" : "s"}. Finishing needs a connection.` : "Saving your last changes first."}
        </p>
      ) : null}
      <Button
        variant="primary"
        size="xl"
        className="w-full"
        disabled={pending || doneSets === 0}
        onClick={async () => {
          setPending(true);
          const ok = await onFinish();
          if (!ok) setPending(false);
        }}
      >
        {pending ? "Saving workout…" : "Finish workout"}
      </Button>
      {doneSets === 0 ? <p className="mt-2.5 text-center text-sm text-ink-3">Log at least one set to finish, or discard this workout.</p> : null}
      <div className="mt-4 flex justify-center">
        {confirmDiscard ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-2">Discard this workout?</span>
            <Button variant="danger" size="sm" onClick={onDiscard}>
              Discard
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDiscard(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button variant="quiet" size="sm" onClick={() => setConfirmDiscard(true)}>
            Discard workout
          </Button>
        )}
      </div>
    </Sheet>
  );
}
