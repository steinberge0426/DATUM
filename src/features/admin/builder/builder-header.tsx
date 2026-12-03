"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Archive, Check, CircleAlert, CircleCheck, Copy, Eye, EyeOff, Lock, Trash2, Users } from "lucide-react";
import type { BuilderData } from "@/server/services/admin-programs";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/primitives";
import { deleteProgramAction, duplicateProgramAction, setProgramStatusAction } from "@/app/(app)/admin/programs/actions";
import { STATUS_LABEL } from "../options";
import type { ValidationIssue } from "../types";
import { ConfirmSheet, SaveStatus, useConfirm, useRunner } from "../ui";

const STATUS_CHIP = { draft: "neutral", published: "signal", archived: "neutral" } as const;

/* 40px hairline tool buttons, the way the board draws DUPLICATE / DELETE next to the 44px PUBLISH. */
const tool = "h-10 px-4 text-[12px] tracking-[0.06em]";

export function BuilderHeader({ data }: { data: BuilderData }) {
  const router = useRouter();
  const { run, pending } = useRunner();
  const { program, followers, structureLocked } = data;
  const [highlight, setHighlight] = useState(false);
  const del = useConfirm();
  const archive = useConfirm();

  const setStatus = async (status: "draft" | "published" | "archived", success: string) => {
    const r = await run(() => setProgramStatusAction(program.id, status), { success, errorTitle: status === "published" ? "Not published" : "Not changed" });
    if (r && !r.ok && r.issues) {
      setHighlight(true);
      document.getElementById("program-issues")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (r?.ok) setHighlight(false);
  };

  return (
    <header className="pb-5">
      <p className="text-label mb-2.5 text-ink-2">
        <Link href="/admin/programs" className="hover:text-ink">
          Programs
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink">{program.name}</span>
      </p>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-3.5">
            <h1 className="text-display text-[40px] text-ink sm:text-[48px]">{program.name}</h1>
            <Chip tone={STATUS_CHIP[program.status]} className={program.status === "archived" ? "text-ink-3" : undefined}>
              {STATUS_LABEL[program.status]}
            </Chip>
            {followers ? (
              <Chip>
                <Users className="size-3.5" aria-hidden /> {followers} following
              </Chip>
            ) : null}
          </div>
          <p className="mt-2 text-[12px] text-ink-3 tnum">
            {program.durationWeeks} {program.durationWeeks === 1 ? "week" : "weeks"} · {program.daysPerWeek} days a week · /{program.slug}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SaveStatus className="mr-2" />
          {program.status === "published" ? (
            <>
              <ButtonLink href={`/programs/${program.slug}`} variant="secondary" size="sm" className={tool} icon={<Eye className="size-4" />}>
                View
              </ButtonLink>
              {followers ? null : (
                <Button variant="secondary" size="sm" className={tool} icon={<EyeOff className="size-4" />} disabled={pending} onClick={() => setStatus("draft", "Moved back to draft")}>
                  Unpublish
                </Button>
              )}
              <Button variant="secondary" size="sm" className={tool} icon={<Archive className="size-4" />} disabled={pending} onClick={() => archive.ask(() => setStatus("archived", "Program archived"))}>
                Archive
              </Button>
            </>
          ) : program.status === "archived" && !followers ? (
            <Button variant="secondary" size="sm" className={tool} disabled={pending} onClick={() => setStatus("draft", "Moved back to draft")}>
              Restore as draft
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            className={tool}
            icon={<Copy className="size-4" />}
            disabled={pending}
            onClick={async () => {
              const r = await run(() => duplicateProgramAction(program.id), { success: "Copy created as a draft" });
              if (r?.ok) router.push(`/admin/programs/${r.data.id}`);
            }}
          >
            Duplicate
          </Button>
          <Button
            variant="danger"
            size="sm"
            className={tool}
            icon={<Trash2 className="size-4" />}
            disabled={pending || followers > 0}
            title={followers > 0 ? "People follow this program. Archive it instead." : undefined}
            onClick={() =>
              del.ask(() => run(() => deleteProgramAction(program.id)))
            }
          >
            Delete
          </Button>
          {program.status !== "published" ? (
            <Button variant="primary" size="md" className="ml-2 px-6" icon={<CircleCheck className="size-4" />} disabled={pending} onClick={() => setStatus("published", "Program published")}>
              Publish
            </Button>
          ) : null}
        </div>
      </div>

      {structureLocked ? (
        <Card className="mt-4 flex items-center gap-2.5 border-signal/40 px-3.5 py-2.5">
          <Lock className="size-4 shrink-0 text-info" aria-hidden />
          <p className="text-[13px] text-ink-2">
            <strong className="font-extrabold text-info">
              {followers} {followers === 1 ? "person follows" : "people follow"} this program.
            </strong>{" "}
            Weeks, training days and days per week are locked so their schedules keep working. Exercises, sets and notes stay editable, and changes reach them at their next session.
          </p>
        </Card>
      ) : program.status === "published" ? (
        <Card className="mt-4 flex items-center gap-2.5 border-ok/30 px-3.5 py-2.5">
          <CircleCheck className="size-4 shrink-0 text-ok" aria-hidden />
          <p className="text-[13px] text-ink-2">
            <strong className="font-extrabold text-ok">This program is live.</strong> Edits apply immediately. Anything that would leave it incomplete, like an empty day, is blocked until you unpublish.
          </p>
        </Card>
      ) : null}

      <IssuesPanel programId={program.id} issues={data.issues} status={program.status} highlighted={highlight} />

      <ConfirmSheet
        open={del.open}
        onClose={del.close}
        onConfirm={del.confirm}
        title={`Delete ${program.name}?`}
        body="The program leaves the admin list and the catalogue, and its slug becomes free again. Past workouts logged from it stay in people's history."
        confirmLabel="Delete program"
      />
      <ConfirmSheet
        open={archive.open}
        onClose={archive.close}
        onConfirm={archive.confirm}
        tone="primary"
        title={`Archive ${program.name}?`}
        body={
          followers
            ? `It leaves the catalogue so nobody new can start it. The ${followers} ${followers === 1 ? "person" : "people"} following it keep their schedule.`
            : "It leaves the catalogue so nobody can start it. You can restore it as a draft later."
        }
        confirmLabel="Archive program"
      />
    </header>
  );
}

function IssuesPanel({ programId, issues, status, highlighted }: { programId: string; issues: ValidationIssue[]; status: string; highlighted: boolean }) {
  const [all, setAll] = useState(false);
  if (!issues.length) {
    return status === "published" ? null : (
      <p id="program-issues" className="mt-4 flex items-center gap-2.5 rounded-soft border border-signal/40 bg-signal/8 px-3.5 py-2.5 text-[13px] text-ink">
        <Check className="size-4 shrink-0 text-signal-soft" aria-hidden strokeWidth={2.6} />
        <span>
          <strong className="font-extrabold text-signal-soft">Ready to publish:</strong> every week, day and exercise is complete.
        </span>
      </p>
    );
  }
  const shown = all ? issues : issues.slice(0, 5);
  return (
    <Card id="program-issues" className={`mt-4 px-3.5 py-3 ${highlighted ? "border-warn/50" : "border-warn/25"}`} role={highlighted ? "alert" : undefined}>
      <h2 className="flex items-center gap-2 text-[13px] font-extrabold text-ink">
        <CircleAlert className="size-4 text-warn" aria-hidden />
        {issues.length} {issues.length === 1 ? "thing" : "things"} to fix before publishing
      </h2>
      <ul className="mt-1">
        {shown.map((i, k) => (
          <li key={k} className="text-[13px] text-ink-2">
            {i.weekNumber ? (
              <Link href={`/admin/programs/${programId}?week=${i.weekNumber}`} scroll={false} className="inline-flex min-h-9 max-lg:min-h-11 items-center hover:text-ink hover:underline">
                {i.message}
              </Link>
            ) : (
              <Link href={`/admin/programs/${programId}?tab=details`} className="inline-flex min-h-9 max-lg:min-h-11 items-center hover:text-ink hover:underline">
                {i.message}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {issues.length > 5 ? (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-1 min-h-9 max-lg:min-h-11 text-[12px] font-bold text-ink hover:underline">
          {all ? "Show fewer" : `Show all ${issues.length}`}
        </button>
      ) : null}
    </Card>
  );
}
