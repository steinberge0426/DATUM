import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/dal";
import { getSettings } from "@/server/services/settings";
import { getNutritionDay } from "@/server/services/nutrition";
import { addDays, formatDateLabel, todayInTz } from "@/domain/dates";
import { DEFAULT_MEALS, isISODate, MIN_LOG_DATE } from "@/domain/nutrition";
import { Skeleton } from "@/components/ui/primitives";
import { ScanScreen } from "@/features/nutrition/scan-screen";
import { nowDate } from "@/server/clock";

export const metadata: Metadata = { title: "Scan a barcode" };

/*
 * /nutrition/scan?date&meal&mealId&code — a focus screen (no app navigation) that reads a packaged
 * food's barcode and logs it into the meal it was opened from.
 */

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Scan({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const [sp, settings] = await Promise.all([searchParams, getSettings(user.id)]);
  const today = todayInTz(settings.timezone, await nowDate());
  const rawDate = first(sp.date);
  const date = isISODate(rawDate) && rawDate >= MIN_LOG_DATE && rawDate <= addDays(today, 1) ? rawDate : today;
  const rawMeal = (first(sp.meal) ?? "").trim().slice(0, 40);
  const mealName = rawMeal || DEFAULT_MEALS[3];
  const rawMealId = first(sp.mealId);
  const mealId = rawMealId && UUID.test(rawMealId) ? rawMealId : null;
  const code = (first(sp.code) ?? "").replace(/\D/g, "").slice(0, 14) || null;

  // The copy offer for this meal, the same one the nutrition page makes.
  const day = await getNutritionDay(user.id, date);
  const meal = day.meals.find((m) => m.name.trim().toLowerCase() === mealName.toLowerCase());
  const copyFrom = meal?.copyFrom
    ? { fromDate: meal.copyFrom.date, entries: meal.copyFrom.entries, calories: meal.copyFrom.calories, label: date === today ? "yesterday" : formatDateLabel(addDays(date, -1), { month: "short", day: "numeric" }) }
    : null;

  return <ScanScreen date={date} mealName={meal?.name ?? mealName} mealId={meal?.id ?? mealId} back={`/nutrition?date=${date}`} initialCode={code} copyFrom={copyFrom} />;
}

export default function ScanPage({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-5 pt-20" aria-busy="true">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="mt-4 h-20 w-56" />
          <Skeleton className="mt-8 h-[260px] w-full" />
        </div>
      }
    >
      <Scan searchParams={searchParams} />
    </Suspense>
  );
}
