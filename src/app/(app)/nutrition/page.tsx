import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles } from "@/server/db/schema";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { getLatestBodyweight, getNutritionDay, getNutritionWeek, getTargets } from "@/server/services/nutrition";
import { addDays, formatDateLabel, todayInTz } from "@/domain/dates";
import { estimateTargets, isISODate, MIN_LOG_DATE } from "@/domain/nutrition";
import { formatBodyweight } from "@/domain/units";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { DailySummary } from "@/features/nutrition/daily-summary";
import { DayNav } from "@/features/nutrition/day-nav";
import { MealLog } from "@/features/nutrition/meal-log";
import { WeekView } from "@/features/nutrition/week-view";
import { nowDate } from "@/server/clock";

export const metadata: Metadata = { title: "Nutrition" };

export default function NutritionPage(props: PageProps<"/nutrition">) {
  return (
    <Suspense fallback={<NutritionSkeleton />}>
      <Nutrition searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Nutrition({ searchParams }: { searchParams: PageProps<"/nutrition">["searchParams"] }) {
  const user = await requireUser();
  const [sp, settings] = await Promise.all([searchParams, getSettings(user.id)]);
  const today = todayInTz(settings.timezone, await nowDate());
  const raw = Array.isArray(sp.date) ? sp.date[0] : sp.date;
  // Invalid, too old or future dates fall back to today.
  const date = isISODate(raw) && raw >= MIN_LOG_DATE && raw <= today ? raw : today;
  const isToday = date === today;
  // ?add=Breakfast(&tab=quick) opens the add sheet on arrival (the scan screen's other ways to add).
  const addParam = Array.isArray(sp.add) ? sp.add[0] : sp.add;
  const initialAdd = addParam ? { mealName: addParam.slice(0, 40), tab: ((Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) === "quick" ? "quick" : "saved") as "saved" | "quick" } : null;

  const [day, targets, week, latestBw, profile] = await Promise.all([
    getNutritionDay(user.id, date),
    getTargets(user.id),
    getNutritionWeek(user.id, date),
    getLatestBodyweight(user.id),
    db.select({ goal: profiles.goal }).from(profiles).where(eq(profiles.userId, user.id)).limit(1).then((r) => r[0] ?? null),
  ]);

  const targetMacros = targets ? { calories: targets.calories, proteinG: targets.proteinG, carbsG: targets.carbsG, fatG: targets.fatG } : null;
  const estimate = latestBw
    ? {
        ...estimateTargets(latestBw.weightKg, targets?.calories ?? null, profile?.goal ?? null),
        weightLabel: formatBodyweight(latestBw.weightKg, settings.units),
        weighInLabel: formatDateLabel(latestBw.date, { month: "short", day: "numeric" }),
      }
    : null;

  const prev = addDays(date, -1);
  const previousLabel = isToday ? "yesterday" : formatDateLabel(prev, { month: "short", day: "numeric" });
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  // "Tuesday, December 1" (the year only when it is not this one).
  const eyebrow = formatDateLabel(date, { weekday: "long", month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });

  return (
    <div className="animate-[var(--animate-rise)]">
      <PageHeader
        title="Nutrition"
        eyebrow={eyebrow}
        action={
          <ButtonLink href="/nutrition/recipes" variant="secondary">
            Recipes
          </ButtonLink>
        }
      />
      <div className="mt-[18px]">
        <DayNav date={date} today={today} />
      </div>

      <div className="grid gap-6 pt-[18px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-10">
        <div className="lg:col-start-2 lg:row-start-1">
          <DailySummary totals={day.totals} targets={targetMacros} isToday={isToday} targetsSheet={{ targets: targetMacros, estimate }} />
        </div>
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <MealLog date={date} isToday={isToday} previousLabel={previousLabel} meals={day.meals} unassigned={day.unassigned} entryCount={day.entryCount} initialAdd={initialAdd} />
        </div>
        <div className="lg:col-start-2 lg:row-start-2">
          <WeekView
            start={week.start}
            end={week.end}
            days={week.days}
            targetCalories={targets?.calories ?? null}
            bodyweight={week.bodyweight}
            units={settings.units}
          />
        </div>
      </div>
      <p className="mt-8 border-t border-line-faint pt-4 text-[12px] leading-[1.5] text-ink-3">
        Targets and food values are estimates, not medical or dietary advice. Food data from USDA FoodData Central and Open Food Facts.{" "}
        <Link href="/credits" className="-my-3 inline-block py-3 text-ink-2 underline underline-offset-2 hover:text-ink">
          Data &amp; credits
        </Link>
        {" · "}
        <Link href="/terms#health" className="-my-3 inline-block py-3 text-ink-2 underline underline-offset-2 hover:text-ink">
          Health note
        </Link>
      </p>
    </div>
  );
}

function NutritionSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading nutrition">
      <div className="border-b border-line-faint pb-[22px] pt-1.5">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="mt-3.5 h-12 w-64" />
      </div>
      <Skeleton className="mt-[18px] h-11 w-44" />
      <div className="grid gap-6 pt-[18px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-10">
        <div className="lg:col-start-2 lg:row-start-1">
          <Skeleton className="h-80" />
        </div>
        <div className="space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-52" />
          <Skeleton className="h-44" />
          <Skeleton className="h-24" />
          <Skeleton className="h-44" />
        </div>
        <div className="lg:col-start-2 lg:row-start-2">
          <Skeleton className="h-96" />
        </div>
      </div>
    </div>
  );
}
