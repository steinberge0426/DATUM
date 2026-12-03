"use client";

import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { Check, CloudOff, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { Input, Select } from "@/components/ui/form";
import { Segmented } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { ONE_RM_FORMULAS, type OneRmFormula } from "@/domain/one-rm";
import { restLabel } from "@/lib/format";
import type { UnitSystem } from "@/domain/units";
import type { NotificationPrefs, ProgressionPrefs } from "@/server/db/schema";
import { updateSettingsAction, type SettingsPatchInput } from "@/app/(app)/settings/actions";
import { RadioList, Row, Switch } from "./controls";

export type PreferencesInitial = {
  units: UnitSystem;
  restTimerDefaultSec: number;
  restTimerAutoStart: boolean;
  restTimerSound: boolean;
  effortScale: "rir" | "rpe";
  oneRmFormula: OneRmFormula;
  theme: "dark" | "light" | "system";
  weekStartsOn: number;
  timezone: string;
  notificationPrefs: NotificationPrefs;
  progressionPrefs: ProgressionPrefs;
  profileVisibility: "private" | "followers" | "public";
};

const REST_PRESETS = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

type Status = "idle" | "saving" | "saved" | "error";

export function PreferencesForm({ initial, timezones }: { initial: PreferencesInitial; timezones: string[] }) {
  const [s, setS] = useState(initial);
  const [status, setStatus] = useState<Status>("idle");
  const [, startTransition] = useTransition();
  const toast = useToast();
  const [detectedTz, setDetectedTz] = useState<string | null>(null);
  const unit = s.units === "imperial" ? "lb" : "kg";

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tz && tz !== initial.timezone && timezones.includes(tz)) setDetectedTz(tz);
  }, [initial.timezone, timezones]);

  function save(patch: SettingsPatchInput, revert: () => void) {
    setStatus("saving");
    startTransition(async () => {
      const res = await updateSettingsAction(patch);
      if (res?.error) {
        revert();
        setStatus("error");
        toast.push({ tone: "bad", title: "Could not save that setting", body: res.error });
      } else {
        setStatus("saved");
      }
    });
  }

  function set<K extends keyof PreferencesInitial>(key: K, value: PreferencesInitial[K]) {
    const prev = s[key];
    setS((x) => ({ ...x, [key]: value }));
    save({ [key]: value } as SettingsPatchInput, () => setS((x) => ({ ...x, [key]: prev })));
  }

  function setNotif<K extends keyof NotificationPrefs>(key: K, value: NotificationPrefs[K]) {
    const prev = s.notificationPrefs[key];
    setS((x) => ({ ...x, notificationPrefs: { ...x.notificationPrefs, [key]: value } }));
    save({ notificationPrefs: { [key]: value } }, () => setS((x) => ({ ...x, notificationPrefs: { ...x.notificationPrefs, [key]: prev } })));
  }

  function setProg<K extends keyof ProgressionPrefs>(key: K, value: ProgressionPrefs[K]) {
    const prev = s.progressionPrefs[key];
    setS((x) => ({ ...x, progressionPrefs: { ...x.progressionPrefs, [key]: value } }));
    save({ progressionPrefs: { [key]: value } }, () => setS((x) => ({ ...x, progressionPrefs: { ...x.progressionPrefs, [key]: prev } })));
  }

  const restOptions = REST_PRESETS.includes(s.restTimerDefaultSec) ? REST_PRESETS : [...REST_PRESETS, s.restTimerDefaultSec].sort((a, b) => a - b);

  return (
    <div className="space-y-8">
      <SaveStatus status={status} />

      <Group id="general" title="General">
        <Row title="Units" description="Weights, volume, bodyweight and height everywhere in the app.">
          <Segmented
            label="Units"
            value={s.units}
            onChange={(v) => set("units", v)}
            options={[
              { value: "metric", label: "Metric (kg)" },
              { value: "imperial", label: "Imperial (lb)" },
            ]}
          />
        </Row>
        <Row title="Week starts on" description="Sets where each program week and your streak begin.">
          <Segmented
            label="Week starts on"
            value={String(s.weekStartsOn) as "0" | "1"}
            onChange={(v) => set("weekStartsOn", Number(v))}
            options={[
              { value: "1", label: "Monday" },
              { value: "0", label: "Sunday" },
            ]}
          />
        </Row>
        <Row title="Time zone" htmlFor="set-tz" description="Decides which day counts as today for your schedule." stack>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select id="set-tz" value={s.timezone} onChange={(e) => set("timezone", e.target.value)} className="sm:max-w-sm">
              {timezones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replaceAll("_", " ")}
                </option>
              ))}
            </Select>
            {detectedTz && detectedTz !== s.timezone ? (
              <Button variant="ghost" onClick={() => set("timezone", detectedTz)}>
                Use this device: {detectedTz.replaceAll("_", " ")}
              </Button>
            ) : null}
          </div>
        </Row>
      </Group>

      <Group id="workout" title="Workout">
        <Row title="Default rest" htmlFor="set-rest" description="Used when a program does not set its own rest.">
          <Select id="set-rest" value={String(s.restTimerDefaultSec)} onChange={(e) => set("restTimerDefaultSec", Number(e.target.value))} className="w-40 tnum">
            {restOptions.map((sec) => (
              <option key={sec} value={sec}>
                {restLabel(sec)}
              </option>
            ))}
          </Select>
        </Row>
        <Row title="Start rest timer automatically" description="Starts when you complete a set.">
          <Switch label="Start rest timer automatically" checked={s.restTimerAutoStart} onChange={(v) => set("restTimerAutoStart", v)} />
        </Row>
        <Row title="Timer sound" description="A short tone when rest is over.">
          <Switch label="Timer sound" checked={s.restTimerSound} onChange={(v) => set("restTimerSound", v)} />
        </Row>
        <Row title="Effort scale" description={s.effortScale === "rir" ? "Reps in reserve: how many more reps you could have done. 0 is failure." : "Rate of perceived exertion: 10 is failure, 8 is two reps left."}>
          <Segmented
            label="Effort scale"
            value={s.effortScale}
            onChange={(v) => set("effortScale", v)}
            options={[
              { value: "rir", label: "RIR" },
              { value: "rpe", label: "RPE" },
            ]}
          />
        </Row>
        <Row title="Estimated 1RM formula" description="Used for e1RM, records and starting loads." stack>
          <RadioList
            name="oneRmFormula"
            legend="Estimated 1RM formula"
            value={s.oneRmFormula}
            onChange={(v) => set("oneRmFormula", v)}
            options={(Object.keys(ONE_RM_FORMULAS) as OneRmFormula[]).map((k) => ({
              value: k,
              title: ONE_RM_FORMULAS[k].label,
              description: <span className="font-mono text-[13px]">{ONE_RM_FORMULAS[k].describe}</span>,
            }))}
          />
        </Row>
      </Group>

      <Group id="progression" title="Progression">
        <Row title="Progression style" description="How quickly recommended loads go up." stack>
          <RadioList
            name="progressionStyle"
            legend="Progression style"
            value={s.progressionPrefs.style}
            onChange={(v) => setProg("style", v)}
            options={[
              { value: "conservative", title: "Conservative", description: "Adds load only after every set hits the top of the range at the target effort." },
              { value: "standard", title: "Standard", description: "Adds load once the range is hit. Recommended for most lifters." },
              { value: "aggressive", title: "Aggressive", description: "Adds load sooner and takes bigger jumps when sets feel easy." },
            ]}
          />
        </Row>
        <IncrementRow key={`upper-${s.units}`} title="Upper-body barbell increment" description="Bench, overhead press, rows." unit={unit} value={s.progressionPrefs.upperIncrement} onSave={(v) => setProg("upperIncrement", v)} />
        <IncrementRow key={`lower-${s.units}`} title="Lower-body barbell increment" description="Squat, deadlift, hip thrust." unit={unit} value={s.progressionPrefs.lowerIncrement} onSave={(v) => setProg("lowerIncrement", v)} />
        <IncrementRow key={`acc-${s.units}`} title="Dumbbell and machine increment" description="Accessories and isolation work." unit={unit} value={s.progressionPrefs.accessoryIncrement} onSave={(v) => setProg("accessoryIncrement", v)} />
      </Group>

      <Group id="notifications" title="Notifications" sub="Shown in your notification inbox.">
        <Row title="Workout reminders" description="A nudge on training days.">
          <Switch label="Workout reminders" checked={s.notificationPrefs.workoutReminders} onChange={(v) => setNotif("workoutReminders", v)} />
        </Row>
        {s.notificationPrefs.workoutReminders ? (
          <Row title="Reminder time" htmlFor="set-remind">
            <Input
              id="set-remind"
              type="time"
              value={s.notificationPrefs.reminderTime}
              onChange={(e) => {
                if (/^\d{2}:\d{2}$/.test(e.target.value)) setNotif("reminderTime", e.target.value);
              }}
              className="w-36 tnum"
            />
          </Row>
        ) : null}
        <Row title="Program milestones" description="Finished weeks and completed programs.">
          <Switch label="Program milestones" checked={s.notificationPrefs.programMilestones} onChange={(v) => setNotif("programMilestones", v)} />
        </Row>
        <Row title="Personal records" description="When a workout sets a new best.">
          <Switch label="Personal records" checked={s.notificationPrefs.personalRecords} onChange={(v) => setNotif("personalRecords", v)} />
        </Row>
        <Row title="Streak reminders" description="When your weekly streak is at risk.">
          <Switch label="Streak reminders" checked={s.notificationPrefs.streakReminders} onChange={(v) => setNotif("streakReminders", v)} />
        </Row>
        <Row title="Program updates" description="When a coach changes a program you follow.">
          <Switch label="Program updates" checked={s.notificationPrefs.programUpdates} onChange={(v) => setNotif("programUpdates", v)} />
        </Row>
      </Group>

      <Group id="privacy" title="Privacy">
        <Row title="Profile visibility" description="Who can see your profile and shared workouts." stack>
          <RadioList
            name="profileVisibility"
            legend="Profile visibility"
            value={s.profileVisibility}
            onChange={(v) => set("profileVisibility", v)}
            options={[
              { value: "private", title: "Only me", description: "Nobody else can see your profile." },
              { value: "followers", title: "Followers", description: "People you approve can see it." },
              { value: "public", title: "Public", description: "Anyone with the link can see it." },
            ]}
          />
        </Row>
        <Row title="Policies" description="How DATUM handles your data, the rules and the health note, and where the food data and code come from.">
          <span className="flex flex-wrap gap-x-4 text-[13px]">
            <Link href="/privacy" className="inline-flex h-11 items-center text-ink underline underline-offset-2 hover:text-signal lg:h-9">
              Privacy
            </Link>
            <Link href="/terms" className="inline-flex h-11 items-center text-ink underline underline-offset-2 hover:text-signal lg:h-9">
              Terms
            </Link>
            <Link href="/credits" className="inline-flex h-11 items-center text-ink underline underline-offset-2 hover:text-signal lg:h-9">
              Data &amp; credits
            </Link>
          </span>
        </Row>
      </Group>
    </div>
  );
}

function Group({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`}>
      <div className="mb-2 flex items-baseline gap-2">
        <h2 id={`${id}-h`} className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-ink-2">
          {title}
        </h2>
        {sub ? <p className="text-[12px] font-medium text-ink-3">{sub}</p> : null}
      </div>
      <Card className="divide-y divide-line">{children}</Card>
    </section>
  );
}

function IncrementRow({ title, description, unit, value, onSave }: { title: string; description: string; unit: string; value: number; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  function commit() {
    const n = Number(text.replace(",", "."));
    if (!Number.isFinite(n) || n < 0.25 || n > 50) {
      setError(`Use a value from 0.25 to 50 ${unit}.`);
      return;
    }
    setError(null);
    const rounded = Math.round(n * 100) / 100;
    setText(String(rounded));
    if (rounded !== value) onSave(rounded);
  }

  return (
    <Row title={title} htmlFor={id} description={error ? <span className="text-bad" role="alert">{error}</span> : description}>
      <div className="relative w-36">
        <Input
          id={id}
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
          aria-invalid={!!error}
          className="pr-11 text-right tnum"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-ink-3">{unit}</span>
      </div>
    </Row>
  );
}

function SaveStatus({ status }: { status: Status }) {
  return (
    <p role="status" aria-live="polite" className="-mt-3 flex h-5 items-center gap-1.5 text-[12px] font-semibold text-ink-2">
      {status === "saving" ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden /> Saving…
        </>
      ) : status === "saved" ? (
        <>
          <Check className="size-4 text-ok" aria-hidden /> All changes saved
        </>
      ) : status === "error" ? (
        <>
          <CloudOff className="size-4 text-bad" aria-hidden /> Last change was not saved
        </>
      ) : (
        "Changes save as you make them."
      )}
    </p>
  );
}
