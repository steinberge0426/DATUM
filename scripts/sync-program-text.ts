/**
 * Production: bring the library programs' wording up to date with scripts/seed-data/programs.ts.
 *
 *   npm run db:sync-program-text
 *
 * For every library program already in the database (matched by slug) it sets the name, tagline,
 * description and "Based on" credit from the seed data. Slugs, weeks, days, sets and enrollments
 * are not touched. It also removes the placeholder coach profile "Mara Okafor" (an invented
 * person; any account it was linked to is kept) and clears it from any program that pointed at it.
 * Safe to run more than once.
 */
import { loadEnv } from "./env";
import { runMigrations } from "./migrate";
import { PROGRAMS } from "./seed-data/programs";

loadEnv();

const PLACEHOLDER_COACH = "Mara Okafor";

async function main() {
  await runMigrations();
  const { db } = await import("../src/server/db/index");
  const S = await import("../src/server/db/schema");
  const { eq, inArray } = await import("drizzle-orm");

  let updated = 0;
  for (const p of PROGRAMS) {
    const r = await db
      .update(S.programs)
      .set({ name: p.name, tagline: p.tagline, description: p.description, basedOn: p.basedOn ?? null, updatedAt: new Date() })
      .where(eq(S.programs.slug, p.slug));
    updated += r.rowsAffected;
  }

  const fake = await db
    .select({ id: S.coaches.id })
    .from(S.coaches)
    .where(eq(S.coaches.name, PLACEHOLDER_COACH));
  let unlinked = 0;
  if (fake.length) {
    const ids = fake.map((c) => c.id);
    unlinked = (await db.update(S.programs).set({ coachId: null }).where(inArray(S.programs.coachId, ids))).rowsAffected;
    await db.delete(S.coaches).where(inArray(S.coaches.id, ids));
  }

  process.stdout.write(
    `Updated the wording of ${updated} programs. Removed ${fake.length} placeholder coach ${fake.length === 1 ? "profile" : "profiles"} ` +
      `(cleared from ${unlinked} programs). Workouts, enrollments and accounts were not touched.\n`,
  );
}

main().catch((e) => {
  process.stderr.write(String(e?.stack ?? e) + "\n");
  process.exit(1);
});
