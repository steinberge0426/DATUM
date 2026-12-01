import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type DB = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __strngClient?: Client; __strngDb?: DB };

function createDb(): DB {
  const url = process.env.DATABASE_URL ?? "file:./data/strng.db";
  const client =
    globalForDb.__strngClient ??
    createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
  globalForDb.__strngClient = client;
  if (url.startsWith("file:")) {
    // Local SQLite: enforce FKs and use WAL so reads do not block the autosave writer.
    void client.execute("PRAGMA foreign_keys = ON");
    void client.execute("PRAGMA journal_mode = WAL");
    void client.execute("PRAGMA busy_timeout = 5000");
  }
  return drizzle(client, { schema });
}

export const db: DB = globalForDb.__strngDb ?? (globalForDb.__strngDb = createDb());
export { schema };
