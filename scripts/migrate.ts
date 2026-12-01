/* Apply pending SQL migrations from ./drizzle. Usage: npm run db:migrate */
import { mkdirSync } from "node:fs";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDatabase } from "../src/server/db/client";
import { loadEnv } from "./env";

export async function runMigrations() {
  loadEnv();
  const url = process.env.DATABASE_URL ?? "file:./data/strng.db";
  if (url.startsWith("file:")) mkdirSync("data", { recursive: true });
  const { db, client } = createDatabase(url);
  await client.execute("PRAGMA foreign_keys = ON");
  await migrate(db, { migrationsFolder: "./drizzle" });
  client.close();
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  runMigrations()
    .then(() => process.stdout.write("Migrations applied.\n"))
    .catch((e) => {
      process.stderr.write(String(e?.stack ?? e) + "\n");
      process.exit(1);
    });
}
