"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus, Search } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { inputClass } from "@/components/ui/form";
import { apiFetch } from "@/lib/api-client";
import { EQUIPMENT_LABEL } from "@/lib/format";
import { MUSCLE_LABELS } from "@/domain/summary";
import { cn } from "@/lib/cn";
import type { LibraryHit } from "./types";

/**
 * Search sheet over published library exercises (admin-only API). With `keepOpen` the
 * sheet stays open after a pick so several exercises can be added in a row.
 */
export function ExercisePicker({
  open,
  onClose,
  onPick,
  title,
  description,
  excludeIds = [],
  keepOpen = false,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (hit: LibraryHit) => void;
  title: string;
  description?: string;
  excludeIds?: string[];
  keepOpen?: boolean;
  busy?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description} size="lg">
      {open ? <PickerBody onPick={(h) => { onPick(h); if (!keepOpen) onClose(); }} excludeIds={excludeIds} busy={busy} /> : null}
    </Sheet>
  );
}

function PickerBody({ onPick, excludeIds, busy }: { onPick: (hit: LibraryHit) => void; excludeIds: string[]; busy: boolean }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<LibraryHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const exclude = excludeIds.join(",");

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams({ q: q.slice(0, 80) });
      if (exclude) params.set("exclude", exclude);
      const r = await apiFetch<{ items: LibraryHit[] }>(`/api/admin/exercises/search?${params}`, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setLoading(false);
      if (r.ok) {
        setItems(r.data.items);
        setError(null);
      } else if (r.code !== "aborted") setError(r.error);
    }, 180);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [q, exclude]);

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Search exercises</span>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, e.g. incline press"
          className={cn(inputClass, "h-11 bg-app pl-10 text-[14px]")}
          autoComplete="off"
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : null}
      <div aria-live="polite" className="sr-only">
        {items ? `${items.length} results` : ""}
      </div>
      {items && items.length === 0 && !loading ? (
        <p className="py-6 text-sm text-ink-2">No published exercises match. Add it to the library first, then come back.</p>
      ) : null}
      <ul className={cn("divide-y divide-line rounded-soft border border-line", !items?.length && "hidden")}>
        {(items ?? []).map((h) => (
          <li key={h.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPick(h)}
              className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-surface-2 disabled:opacity-50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink">{h.name}</span>
                <span className="block truncate text-[12px] text-ink-2">
                  {EQUIPMENT_LABEL[h.equipment] ?? h.equipment}
                  {h.primaryMuscles.length ? ` · ${h.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(", ")}` : ""}
                </span>
              </span>
              <Plus className="size-4 shrink-0 text-ink-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {loading && !items ? (
        <p className="flex items-center gap-2 py-4 text-sm text-ink-3">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Loading exercises
        </p>
      ) : null}
    </div>
  );
}
