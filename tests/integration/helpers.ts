/**
 * Integration test harness: a fresh SQLite file per test file, migrated with the real
 * migrations, and the real services imported against it.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export async function setupDb() {
  const dir = mkdtempSync(path.join(tmpdir(), "strng-test-"));
  const file = path.join(dir, "test.db").replace(/\\/g, "/");
  process.env.DATABASE_URL = `file:${file}`;
  const g = globalThis as unknown as { __strngClient?: unknown; __strngDb?: unknown };
  delete g.__strngClient;
  delete g.__strngDb;
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const { db } = await import("@/server/db");
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../drizzle") });
  return {
    db,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        /* file may still be open on Windows */
      }
    },
  };
}

export const uid = () => crypto.randomUUID();

/** Minimal program: 2 weeks x 2 days, bench + row on day 1, squat on day 2. */
export async function seedContent() {
  const { db } = await import("@/server/db");
  const S = await import("@/server/db/schema");
  const ex = {
    bench: uid(),
    dbBench: uid(),
    row: uid(),
    squat: uid(),
  };
  await db.insert(S.exercises).values([
    { id: ex.bench, slug: "barbell-bench-press", name: "Barbell Bench Press", primaryMuscles: ["chest"], equipment: "barbell", bodyRegion: "upper", movementPattern: "horizontal_push" },
    { id: ex.dbBench, slug: "dumbbell-bench-press", name: "Dumbbell Bench Press", primaryMuscles: ["chest"], equipment: "dumbbell", bodyRegion: "upper", movementPattern: "horizontal_push" },
    { id: ex.row, slug: "barbell-row", name: "Barbell Row", primaryMuscles: ["back"], equipment: "barbell", bodyRegion: "upper", movementPattern: "horizontal_pull" },
    { id: ex.squat, slug: "back-squat", name: "Back Squat", primaryMuscles: ["quads"], equipment: "barbell", bodyRegion: "lower", movementPattern: "squat" },
  ]);
  await db.insert(S.exerciseSubstitutions).values({ id: uid(), exerciseId: ex.bench, substituteId: ex.dbBench, note: "Dumbbells" });
  const programId = uid();
  await db.insert(S.programs).values({
    id: programId,
    slug: "test-program",
    name: "Test Program",
    goal: "get_stronger",
    difficulty: "intermediate",
    durationWeeks: 2,
    daysPerWeek: 2,
    defaultWeekdays: [1, 4],
    equipment: ["barbell"],
    status: "published",
  });
  const days: Record<string, string> = {};
  for (const w of [1, 2]) {
    const weekId = uid();
    await db.insert(S.programWeeks).values({ id: weekId, programId, weekNumber: w });
    for (const d of [1, 2]) {
      const dayId = uid();
      days[`${w}:${d}`] = dayId;
      await db.insert(S.programDays).values({ id: dayId, programId, weekId, dayNumber: d, name: d === 1 ? "Upper" : "Lower" });
      const items = d === 1 ? [ex.bench, ex.row] : [ex.squat];
      let pos = 0;
      for (const exerciseId of items) {
        const pdeId = uid();
        await db.insert(S.programDayExercises).values({ id: pdeId, dayId, exerciseId, position: ++pos, restSec: 120 });
        await db.insert(S.programDaySets).values(
          [1, 2, 3].map((n) => ({ id: uid(), dayExerciseId: pdeId, setNumber: n, setType: "working" as const, targetRepsMin: 8, targetRepsMax: 8, targetRir: 2 })),
        );
      }
    }
  }
  return { ex, programId, days };
}

export async function makeUser(email: string) {
  const { registerUser } = await import("@/server/services/auth-service");
  return registerUser({ email, password: "correct horse battery", name: email.split("@")[0], timezone: "UTC" });
}
