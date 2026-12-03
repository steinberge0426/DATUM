/**
 * Seeds the exercise library, programs, an admin account and a demo athlete with
 * ~5 weeks of realistic training history. History is produced by the real workout
 * services (start -> sync -> finish), so PRs, recommendations and activity are exactly
 * what the app itself would have produced.
 *
 * Usage: npm run db:seed   (destructive: recreates the local database)
 *        npm run db:seed:content   (production: exercise library, coach and programs only,
 *                                   into an EMPTY migrated database; never drops anything;
 *                                   make your own admin with scripts/make-admin.ts)
 *        npm run db:seed:add-missing   (production: adds library exercises, substitutions and
 *                                   programs whose slugs are not in the database yet; never
 *                                   edits or removes what is there, never creates accounts)
 */
import { mkdirSync } from "node:fs";
import { loadEnv } from "./env";
import { runMigrations } from "./migrate";
import { EXERCISES, SUBSTITUTIONS } from "./seed-data/exercises";
import { DEMO_START_KG, PROGRAMS, type ProgramTemplate } from "./seed-data/programs";

/** The demo athlete follows this program (4 days a week, 12 weeks; today falls in its week 6). */
const DEMO_PROGRAM = "five-three-one";

loadEnv();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const rand = rng(42);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

/** Drop every table (works even while the dev server holds the file open). */
async function resetDatabase() {
  const url = process.env.DATABASE_URL ?? "file:./data/strng.db";
  if (url.startsWith("file:")) mkdirSync("data", { recursive: true });
  const { createDatabase } = await import("../src/server/db/client");
  const { client } = createDatabase(url);
  await client.execute("PRAGMA foreign_keys = OFF");
  const tables = await client.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'");
  for (const row of tables.rows) await client.execute(`DROP TABLE IF EXISTS "${String(row.name).replace(/"/g, "")}"`);
  await client.execute("PRAGMA foreign_keys = ON");
  client.close();
}

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./data/strng.db";
  const addMissing = process.argv.includes("--add-missing");
  const contentOnly = addMissing || process.argv.includes("--content");
  if (addMissing) {
    // Production path for catalogue updates: migrate, then only add what is missing below.
    await runMigrations();
  } else if (contentOnly) {
    // Production path: additive only. Migrate, then refuse if any content is already there.
    await runMigrations();
    const { createDatabase } = await import("../src/server/db/client");
    const { client } = createDatabase(url);
    const n = Number((await client.execute("select count(*) as n from exercises")).rows[0]?.n ?? 0);
    client.close();
    if (n > 0) throw new Error(`Refusing --content seed: ${url.split("?")[0]} already has ${n} exercises. Content is seeded once, on an empty database.`);
  } else {
    if (!url.startsWith("file:") && !process.argv.includes("--force")) {
      throw new Error(`Refusing to seed ${url.split("?")[0]}: seeding drops every table. Use a local file: database, or pass --force if you really mean it.`);
    }
    await resetDatabase();
    await runMigrations();
  }

  // Import after env + migrations so the app's DB singleton points at the fresh file.
  const { db } = await import("../src/server/db/index");
  const S = await import("../src/server/db/schema");
  const { hashPassword } = await import("../src/server/auth/password");
  const { ensureUserRows } = await import("../src/server/services/settings");
  const { enroll } = await import("../src/server/services/programs");
  const W = await import("../src/server/services/workouts");
  const { getActiveEnrollment } = await import("../src/server/services/today");
  const { addDays, todayInTz, startOfWeek } = await import("../src/domain/dates");
  const { dateForSlot, slotKey } = await import("../src/domain/schedule");
  const { eq } = await import("drizzle-orm");
  const id = () => crypto.randomUUID();

  /* ---------------- Exercises ---------------- */
  const exId = new Map<string, string>();
  const { isNull, inArray } = await import("drizzle-orm");
  const added = { exercises: 0, substitutions: 0, programs: 0 };
  if (addMissing) {
    // Library exercises (no owner) already there keep their ids, so existing programs still point at them.
    const have = await db.select({ id: S.exercises.id, slug: S.exercises.slug }).from(S.exercises).where(isNull(S.exercises.ownerUserId));
    for (const r of have) exId.set(r.slug, r.id);
  }
  for (const e of EXERCISES) {
    if (exId.has(e.slug)) continue;
    added.exercises += 1;
    const eid = id();
    exId.set(e.slug, eid);
    await db.insert(S.exercises).values({
      id: eid,
      slug: e.slug,
      name: e.name,
      description: e.description,
      instructions: e.steps,
      formCues: e.cues,
      commonMistakes: e.mistakes,
      primaryMuscles: e.primary,
      secondaryMuscles: e.secondary ?? [],
      equipment: e.equipment,
      movementPattern: e.pattern,
      bodyRegion: e.region,
      difficulty: e.difficulty,
      trackingType: e.tracking ?? "weight_reps",
      isPublished: true,
    });
  }
  for (const [a, b, note] of SUBSTITUTIONS) {
    const ea = exId.get(a);
    const eb = exId.get(b);
    if (!ea || !eb) throw new Error(`Unknown substitution ${a} -> ${b}`);
    const r = await db.insert(S.exerciseSubstitutions).values({ id: id(), exerciseId: ea, substituteId: eb, note, rank: 0 }).onConflictDoNothing();
    added.substitutions += r.rowsAffected;
  }

  /* ---------------- Users ---------------- */
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  // The content seed ships the coach without an account (coaches.userId is nullable);
  // the owner creates their own admin with scripts/make-admin.ts.
  let adminId: string | null = null;
  if (!contentOnly) {
    adminId = id();
    await db.insert(S.users).values({
      id: adminId,
      email: (process.env.ADMIN_EMAIL ?? "coach@strng.test").toLowerCase(),
      name: "Mara Okafor",
      role: "admin",
      passwordHash: await hashPassword(process.env.ADMIN_PASSWORD ?? "programbuilder123"),
      emailVerifiedAt: new Date(),
    });
    await ensureUserRows(adminId, { units: "metric", timezone: tz });
    await db.update(S.profiles).set({ goal: "get_stronger", experience: "advanced", daysPerWeek: 4, onboardedAt: new Date() }).where(eq(S.profiles.userId, adminId));
  }
  const existingCoach = addMissing ? (await db.select({ id: S.coaches.id }).from(S.coaches).where(eq(S.coaches.name, "Mara Okafor")).limit(1))[0] : undefined;
  const coachId = existingCoach?.id ?? id();
  if (!existingCoach) await db.insert(S.coaches).values({
    id: coachId,
    userId: adminId,
    name: "Mara Okafor",
    bio: "Strength coach. Twelve years programming for lifters from first session to national meets.",
  });

  /* ---------------- Programs ---------------- */
  const programIds = new Map<string, string>();
  const haveSlugs = addMissing
    ? new Set((await db.select({ slug: S.programs.slug }).from(S.programs).where(inArray(S.programs.slug, PROGRAMS.map((p) => p.slug)))).map((r) => r.slug))
    : new Set<string>();
  for (const p of PROGRAMS) {
    if (haveSlugs.has(p.slug)) continue;
    added.programs += 1;
    programIds.set(p.slug, await insertProgram(p));
  }

  async function insertProgram(p: ProgramTemplate) {
    const pid = id();
    await db.insert(S.programs).values({
      id: pid,
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      description: p.description,
      goal: p.goal,
      difficulty: p.difficulty,
      durationWeeks: p.durationWeeks,
      daysPerWeek: p.days.length,
      defaultWeekdays: p.defaultWeekdays,
      equipment: p.equipment,
      location: p.location,
      coachId,
      accent: p.accent,
      status: p.status,
      publishedAt: p.status === "published" ? new Date() : null,
      createdBy: adminId,
    });
    for (let w = 1; w <= p.durationWeeks; w++) {
      const wk = p.weekName(w);
      const weekId = id();
      await db.insert(S.programWeeks).values({ id: weekId, programId: pid, weekNumber: w, name: wk.name, notes: wk.notes, isDeload: !!wk.deload });
      const weekDays = p.daysForWeek?.(w) ?? p.days;
      for (let d = 0; d < weekDays.length; d++) {
        const day = weekDays[d];
        const dayId = id();
        await db.insert(S.programDays).values({ id: dayId, programId: pid, weekId, dayNumber: d + 1, name: day.name, focus: day.focus, notes: day.notes });
        let pos = 0;
        for (const item of day.items) {
          const ex = EXERCISES.find((e) => e.slug === item.slug);
          if (!ex) throw new Error(`Unknown exercise ${item.slug}`);
          const tracking = ex.tracking ?? "weight_reps";
          const custom = item.custom?.(w);
          const sch = custom
            ? { sets: custom.sets.length, reps: custom.sets[0].reps, rir: custom.sets[0].rir ?? 2, rest: custom.rest, warmups: custom.warmups ?? 0, top: false }
            : item.fixed
              ? { ...item.fixed, rir: item.fixed.rir ?? 2, rest: item.fixed.rest ?? 60, warmups: 0, top: false }
              : p.scheme(item.role, w);
          const pdeId = id();
          pos += 1;
          await db.insert(S.programDayExercises).values({
            id: pdeId,
            dayId,
            exerciseId: exId.get(item.slug)!,
            position: pos,
            groupKey: item.group ?? null,
            groupType: item.groupType ?? "straight",
            restSec: sch.rest,
            tempo: item.tempo ?? null,
            technique: item.technique ?? "none",
            techniqueConfig: item.techniqueConfig ?? null,
            notes: item.notes ?? null,
          });
          const rows: (typeof S.programDaySets.$inferInsert)[] = [];
          let n = 0;
          if (tracking === "weight_reps") {
            for (let i = 0; i < (sch.warmups ?? 0); i++) {
              rows.push({ id: id(), dayExerciseId: pdeId, setNumber: ++n, setType: "warmup", targetRepsMin: i === 0 ? 8 : 5, targetRepsMax: i === 0 ? 8 : 5, restSec: 60 });
            }
          }
          if (custom) {
            for (const cs of custom.sets) {
              rows.push({ id: id(), dayExerciseId: pdeId, setNumber: ++n, restSec: custom.rest, setType: cs.type, targetRepsMin: cs.reps[0], targetRepsMax: cs.reps[1], targetRir: cs.rir ?? null, targetPercent1rm: cs.pct ?? null });
            }
          }
          for (let i = 0; i < (custom ? 0 : sch.sets); i++) {
            const isTop = sch.top && i === 0;
            const isBackoff = sch.top && i > 0;
            const base = {
              id: id(),
              dayExerciseId: pdeId,
              setNumber: ++n,
              restSec: sch.rest,
              targetRir: sch.rir,
            };
            if (tracking === "duration") rows.push({ ...base, setType: "working", targetDurationSec: item.fixed?.durationSec ?? 45 });
            else if (tracking === "calories") rows.push({ ...base, setType: "working", targetDurationSec: 30 });
            else if (tracking === "distance") rows.push({ ...base, setType: "working", targetDistanceM: item.fixed?.distanceM ?? 40 });
            else
              rows.push({
                ...base,
                setType: isTop ? "top" : isBackoff ? "backoff" : item.fixed?.setType ?? "working",
                targetRepsMin: isBackoff ? sch.reps[0] + 2 : sch.reps[0],
                targetRepsMax: isBackoff ? sch.reps[1] + 2 : sch.reps[1],
              });
          }
          await db.insert(S.programDaySets).values(rows);
        }
      }
    }
    return pid;
  }

  /* ---------------- Demo athlete ---------------- */
  if (addMissing) {
    process.stdout.write(`Added ${added.exercises} exercises, ${added.substitutions} substitutions, ${added.programs} programs. Nothing existing was changed; no accounts created.
`);
    return;
  }
  if (contentOnly) {
    process.stdout.write(`Content seeded: ${EXERCISES.length} exercises, ${SUBSTITUTIONS.length} substitutions, ${PROGRAMS.length} programs. No accounts created.\n`);
    return;
  }
  const demoId = id();
  await db.insert(S.users).values({
    id: demoId,
    email: (process.env.DEMO_EMAIL ?? "demo@strng.test").toLowerCase(),
    name: "Jordan Reyes",
    role: "user",
    passwordHash: await hashPassword(process.env.DEMO_PASSWORD ?? "liftheavy123"),
    emailVerifiedAt: new Date(),
  });
  await ensureUserRows(demoId, { units: "imperial", timezone: tz });
  await db
    .update(S.profiles)
    .set({ goal: "get_stronger", experience: "intermediate", daysPerWeek: 4, equipment: ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar"], location: "commercial_gym", heightCm: 180, onboardedAt: new Date() })
    .where(eq(S.profiles.userId, demoId));

  const today = todayInTz(tz);
  // Enrolled five weeks ago, so today falls in week 6 of the demo program.
  const weekStart = startOfWeek(today, 1);
  const startDate = addDays(weekStart, -35);
  const todayIso = ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  // Make sure today is a training day for the demo: shift the default pattern if needed.
  const base = [1, 2, 4, 5];
  const weekdays = base.includes(todayIso) ? base : [todayIso, ((todayIso) % 7) + 1, ((todayIso + 2) % 7) + 1, ((todayIso + 3) % 7) + 1].sort((a, b) => a - b);
  const demoProgramId = programIds.get(DEMO_PROGRAM)!;
  await enroll(demoId, demoProgramId, { startDate, trainingWeekdays: weekdays });
  await db.update(S.programEnrollments).set({ createdAt: new Date(`${startDate}T08:00:00Z`) }).where(eq(S.programEnrollments.userId, demoId));
  await db.update(S.activityEvents).set({ occurredAt: new Date(`${startDate}T08:00:00Z`) }).where(eq(S.activityEvents.userId, demoId));

  const active = (await getActiveEnrollment(demoId))!;
  const daysPerWeek = PROGRAMS.find((p) => p.slug === DEMO_PROGRAM)!.days.length;
  const skip = new Set([slotKey(3, 4)]); // one missed session in week 3 keeps the data honest
  let simulated = 0;

  for (let w = 1; w <= 6; w++) {
    for (let d = 1; d <= daysPerWeek; d++) {
      const date = dateForSlot(active.schedule, w, d);
      if (date >= today || date < startDate) continue;
      if (skip.has(slotKey(w, d))) continue;
      const start = new Date(`${date}T17:${10 + Math.floor(rand() * 40)}:00Z`).getTime();
      const workoutId = id();
      await W.startWorkout(demoId, { workoutId, kind: "program", enrollmentId: active.enrollment.id, weekNumber: w, dayNumber: d }, { now: start });
      const state = (await W.getWorkoutState(demoId, workoutId))!;
      let t = start + 6 * 60_000;
      const ops: import("../src/lib/workout-types").SyncOp[] = [];
      for (const ex of state.exercises) {
        const startKg = DEMO_START_KG[ex.exercise.slug];
        const working = ex.sets.filter((s) => s.setType !== "warmup");
        for (const s of ex.sets) {
          t += (s.setType === "warmup" ? 90 : 150 + Math.floor(rand() * 60)) * 1000;
          let weightKg = s.weightKg;
          if (weightKg == null && startKg != null) {
            // First exposure (no estimated max yet): the start load is a solid set of five. Ramps climb
            // to it, and sets of ten (the 5 × 10 work) run at about half of it.
            const idx = Math.min(working.indexOf(s), 2);
            const scale = s.setType === "warmup" ? 0.6 : (s.targetRepsMax ?? 5) >= 10 ? 0.55 : [0.8, 0.9, 1][idx < 0 ? 2 : idx];
            weightKg = Math.round(startKg * scale * 2) / 2;
          }
          let reps = s.reps ?? s.targetRepsMax ?? 8;
          let rir: number | null = null;
          let durationSec = s.durationSec;
          let calories: number | null = null;
          if (ex.exercise.trackingType === "weight_reps" && s.setType === "amrap" && weightKg && startKg != null) {
            // "As many reps as you can": what a lifter whose five-rep load is startKg gets at this weight,
            // one rep short of failure. A strong set raises the estimated max, as the program intends.
            const max = startKg * (1 + 5 / 30);
            reps = Math.max(s.targetRepsMin ?? 1, Math.min(15, Math.round(30 * (max / weightKg - 1)) - 1));
            rir = 1;
          } else if (ex.exercise.trackingType === "weight_reps" && s.setType !== "warmup") {
            // Mostly hit the target; occasionally beat it or fall one short on the last set.
            const roll = rand();
            const isLast = s.id === working[working.length - 1]?.id;
            // Real sessions are noisy: good days add a rep, tired days drop one or two.
            if (roll < 0.12 && s.targetRepsMax != null && reps < s.targetRepsMax) reps += 1;
            else if (roll > 0.55 && (isLast || roll > 0.8)) reps = Math.max(1, reps - (roll > 0.93 ? 2 : 1));
            rir = pick([1, 1, 2, 2, 2, 3]);
          }
          if (ex.exercise.trackingType === "bodyweight_reps") {
            weightKg = 0;
            reps = 6 + w + Math.floor(rand() * 2);
            rir = 2;
          }
          if (ex.exercise.trackingType === "reps") reps = 10 + Math.floor(rand() * 4);
          if (ex.exercise.trackingType === "duration") durationSec = (s.durationSec ?? 45) + w * 5;
          if (ex.exercise.trackingType === "calories") calories = 12 + Math.floor(rand() * 4);
          ops.push({
            opId: id(),
            ts: t,
            type: "set.upsert",
            workoutId,
            workoutExerciseId: ex.id,
            set: { ...s, weightKg, reps, rir, durationSec, calories, isCompleted: true, completedAt: t, clientUpdatedAt: t },
          });
        }
      }
      await W.applyOps(demoId, ops);
      await W.finishWorkout(demoId, workoutId, { now: t + 4 * 60_000 });
      simulated++;
    }
  }

  /* ---------------- Body metrics (90 days) ---------------- */
  for (let i = 90; i >= 0; i--) {
    if (i > 14 && rand() < 0.35) continue; // not every day, like real people
    const date = addDays(today, -i);
    const trend = 84.2 - (90 - i) * 0.028;
    const weightKg = Math.round((trend + (rand() - 0.5) * 0.9) * 10) / 10;
    await db.insert(S.bodyMetrics).values({
      id: id(),
      userId: demoId,
      date,
      weightKg,
      bodyFatPct: i % 14 === 0 ? Math.round((17.5 - (90 - i) * 0.02) * 10) / 10 : null,
      waistCm: i % 14 === 0 ? Math.round((86 - (90 - i) * 0.025) * 10) / 10 : null,
      armCm: i % 28 === 0 ? 38.5 + (90 - i) * 0.006 : null,
      chestCm: i % 28 === 0 ? 106 : null,
    });
  }
  await db.insert(S.activityEvents).values({ id: id(), userId: demoId, kind: "bodyweight_logged", title: "Bodyweight updated", detail: "Morning weigh-in", href: "/body", occurredAt: new Date(`${today}T07:05:00Z`) });

  /* ---------------- Nutrition (14 days) ---------------- */
  await db.insert(S.nutritionTargets).values({ userId: demoId, calories: 2600, proteinG: 200, carbsG: 275, fatG: 75 });
  const foods = [
    { name: "Greek yogurt, 0%", servingLabel: "250 g", calories: 145, proteinG: 25, carbsG: 9, fatG: 0.5 },
    { name: "Oats", servingLabel: "80 g", calories: 300, proteinG: 10, carbsG: 54, fatG: 5.5 },
    { name: "Banana", servingLabel: "1 medium", calories: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4 },
    { name: "Chicken breast, cooked", servingLabel: "200 g", calories: 330, proteinG: 62, carbsG: 0, fatG: 7 },
    { name: "Jasmine rice, cooked", servingLabel: "250 g", calories: 325, proteinG: 6.5, carbsG: 71, fatG: 0.7 },
    { name: "Olive oil", servingLabel: "1 tbsp", calories: 120, proteinG: 0, carbsG: 0, fatG: 14 },
    { name: "Salmon fillet", servingLabel: "180 g", calories: 370, proteinG: 40, carbsG: 0, fatG: 23 },
    { name: "Sweet potato", servingLabel: "300 g", calories: 260, proteinG: 4.8, carbsG: 60, fatG: 0.3 },
    { name: "Whey protein", servingLabel: "1 scoop", calories: 120, proteinG: 24, carbsG: 3, fatG: 1.5 },
    { name: "Eggs", servingLabel: "3 large", calories: 215, proteinG: 19, carbsG: 1, fatG: 15 },
    { name: "Sourdough toast", servingLabel: "2 slices", calories: 230, proteinG: 8, carbsG: 44, fatG: 1.5 },
    { name: "Lean beef mince 5%", servingLabel: "200 g", calories: 290, proteinG: 44, carbsG: 0, fatG: 12 },
    { name: "Pasta, cooked", servingLabel: "250 g", calories: 390, proteinG: 14, carbsG: 77, fatG: 2.3 },
    { name: "Mixed berries", servingLabel: "150 g", calories: 75, proteinG: 1, carbsG: 17, fatG: 0.4 },
    { name: "Almonds", servingLabel: "30 g", calories: 175, proteinG: 6, carbsG: 6, fatG: 15 },
  ];
  const foodIds = new Map<string, string>();
  for (const f of foods) {
    const fid = id();
    foodIds.set(f.name, fid);
    await db.insert(S.foods).values({ id: fid, ownerUserId: demoId, ...f, source: "manual" });
  }
  // A product once scanned by the demo (what the Scan board shows): stored per 100 g with the maker's serving.
  await db.insert(S.foods).values({
    id: id(),
    ownerUserId: demoId,
    name: "Greek yogurt, 0% fat",
    brand: null,
    servingLabel: "100 g",
    calories: 59,
    proteinG: 10.6,
    carbsG: 3.5,
    fatG: 0.2,
    barcode: "5000112637922",
    source: "barcode",
    externalRef: "5000112637922",
    productServingLabel: "1 pot (170 g)",
    productServingGrams: 170,
  });
  const plan: Record<string, string[][]> = {
    Breakfast: [["Oats", "Greek yogurt, 0%", "Banana"], ["Eggs", "Sourdough toast", "Mixed berries"]],
    Lunch: [["Chicken breast, cooked", "Jasmine rice, cooked", "Olive oil"], ["Lean beef mince 5%", "Pasta, cooked"]],
    Dinner: [["Salmon fillet", "Sweet potato"], ["Chicken breast, cooked", "Jasmine rice, cooked", "Olive oil"]],
    Snacks: [["Whey protein", "Almonds"], ["Whey protein", "Banana"], ["Greek yogurt, 0%", "Mixed berries"]],
  };
  for (let i = 13; i >= 0; i--) {
    const date = addDays(today, -i);
    let mpos = 0;
    for (const [mealName, options] of Object.entries(plan)) {
      if (i === 0 && (mealName === "Dinner")) continue; // today still in progress
      const mealId = id();
      await db.insert(S.meals).values({ id: mealId, userId: demoId, date, name: mealName, position: mpos++ });
      for (const fname of pick(options)) {
        const f = foods.find((x) => x.name === fname)!;
        const servings = pick([1, 1, 1, 1.5]);
        await db.insert(S.nutritionEntries).values({
          id: id(),
          userId: demoId,
          mealId,
          foodId: foodIds.get(fname)!,
          date,
          name: f.name,
          servings,
          calories: Math.round(f.calories * servings),
          proteinG: Math.round(f.proteinG * servings * 10) / 10,
          carbsG: Math.round(f.carbsG * servings * 10) / 10,
          fatG: Math.round(f.fatG * servings * 10) / 10,
          source: "food",
        });
      }
    }
  }

  await db.insert(S.notifications).values({
    id: id(),
    userId: demoId,
    kind: "workout_reminder",
    title: "Today: " + "your next session is ready",
    body: "Open DATUM to see today's workout and recommended loads.",
    href: "/",
  });

  process.stdout.write(
    `Seeded ${EXERCISES.length} exercises, ${PROGRAMS.length} programs, ${simulated} demo workouts.\n` +
      `Demo login: ${process.env.DEMO_EMAIL ?? "demo@strng.test"} (password in .env.local)\n` +
      `Admin login: ${process.env.ADMIN_EMAIL ?? "coach@strng.test"} (password in .env.local)\n`,
  );
}

main().catch((e) => {
  process.stderr.write(String(e?.stack ?? e) + "\n");
  process.exit(1);
});
