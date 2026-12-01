/** Global search across exercises, published programs and the user's own workout history. */
import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { workouts } from "@/server/db/schema";
import { searchExercises } from "./exercises";
import { listPrograms } from "./programs";

export const SEARCH_LIMITS = { exercises: 12, programs: 8, workouts: 20 };

function tokens(q: string) {
  return q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
}

function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function searchEverything(userId: string, rawQuery: string) {
  const q = rawQuery.trim().slice(0, 100);
  if (!q) return null;
  const ts = tokens(q);

  const [exerciseRows, programRows, workoutRows] = await Promise.all([
    searchExercises(userId, { q }, 500),
    listPrograms(),
    db
      .select({
        id: workouts.id,
        name: workouts.name,
        completedAt: workouts.completedAt,
        startedAt: workouts.startedAt,
        totalSets: workouts.totalSets,
        totalVolumeKg: workouts.totalVolumeKg,
        prCount: workouts.prCount,
      })
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          eq(workouts.status, "completed"),
          isNull(workouts.deletedAt),
          ...ts.map((t) => sql`lower(${workouts.name}) like ${`%${likeEscape(t)}%`} escape '\\'`),
        ),
      )
      .orderBy(desc(workouts.completedAt))
      .limit(SEARCH_LIMITS.workouts + 1),
  ]);

  const programsMatched = programRows.filter(({ program: p }) => {
    const hay = `${p.name} ${p.tagline ?? ""} ${p.description ?? ""}`.toLowerCase();
    return ts.every((t) => hay.includes(t));
  });
  // Name matches first, then description-only matches.
  programsMatched.sort((a, b) => {
    const an = ts.every((t) => a.program.name.toLowerCase().includes(t)) ? 0 : 1;
    const bn = ts.every((t) => b.program.name.toLowerCase().includes(t)) ? 0 : 1;
    return an - bn || a.program.name.localeCompare(b.program.name);
  });

  return {
    q,
    exercises: { total: exerciseRows.length, items: exerciseRows.slice(0, SEARCH_LIMITS.exercises) },
    programs: { total: programsMatched.length, items: programsMatched.slice(0, SEARCH_LIMITS.programs) },
    workouts: {
      total: Math.min(workoutRows.length, SEARCH_LIMITS.workouts),
      more: workoutRows.length > SEARCH_LIMITS.workouts,
      items: workoutRows.slice(0, SEARCH_LIMITS.workouts),
    },
  };
}
