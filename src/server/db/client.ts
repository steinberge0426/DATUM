/** Plain DB factory usable from scripts (seed / migrate) as well as the server. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

export function createDatabase(url = process.env.DATABASE_URL ?? "file:./data/strng.db") {
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
  return { client, db: drizzle(client, { schema }) };
}
