"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/dal";
import { enroll, leaveProgram } from "@/server/services/programs";
import { getProgramById } from "@/server/services/program-content";
import { getSettings } from "@/server/services/settings";
import { addDays, todayInTz } from "@/domain/dates";
import { isISODate } from "@/domain/nutrition";
import { nowDate } from "@/server/clock";

export type ActionResult = { ok?: boolean; error?: string } | undefined;

const startSchema = z.object({
  programId: z.uuid(),
  trainingWeekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  // A real calendar day, not just the shape: "2026-13-45" passes a regex, sorts inside the
  // 60-day window as a string and then rolls over to February 2027 in the schedule (X-15).
  startDate: z.string().refine(isISODate, "Choose a start date."),
});

export async function startProgramAction(input: z.input<typeof startSchema>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your choices and try again." };
  const { programId, startDate } = parsed.data;
  const weekdays = [...new Set(parsed.data.trainingWeekdays)];

  const program = await getProgramById(programId);
  if (!program || program.status !== "published") return { error: "This program is no longer available." };
  if (weekdays.length !== program.daysPerWeek) {
    return { error: `Pick exactly ${program.daysPerWeek} training days.` };
  }
  const settings = await getSettings(user.id);
  const today = todayInTz(settings.timezone, await nowDate());
  if (startDate < today || startDate > addDays(today, 60)) return { error: "Choose a start date between today and 60 days from now." };

  try {
    await enroll(user.id, program.id, { trainingWeekdays: weekdays, startDate });
  } catch {
    return { error: "Could not start the program. Try again." };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function leaveProgramAction(enrollmentId: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.uuid().safeParse(enrollmentId);
  if (!parsed.success) return { error: "That enrollment could not be found." };
  if (!(await leaveProgram(user.id, parsed.data))) return { error: "That enrollment could not be found." };
  revalidatePath("/", "layout");
  return { ok: true };
}
