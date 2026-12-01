import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type DB = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __strngClient?: Client; __strngDb?: DB };

/*
 * SQLite allows one writer at a time. @libsql/client hands every transaction its own pooled
 * connection, and a connection that cannot take the write lock fails with SQLITE_BUSY instead of
 * waiting, so two overlapping autosaves (or two users finishing at once) would lose one write.
 * Two layers fix that: write transactions from this process are queued one after another, and a
 * transaction that still meets a busy database (another process) is retried with a short backoff.
 */
const inTransaction = new AsyncLocalStorage<true>();
let writeChain: Promise<unknown> = Promise.resolve();

function isBusy(e: unknown, depth = 0): boolean {
  if (!e || depth > 4) return false;
  const err = e as { code?: string; message?: string; cause?: unknown; rawCode?: number };
  const msg = `${err.code ?? ""} ${err.message ?? String(e)}`;
  if (/SQLITE_BUSY|database is locked/i.test(msg) || err.rawCode === 5) return true;
  return isBusy(err.cause, depth + 1);
}

async function withBusyRetry<T>(run: () => Promise<T>): Promise<T> {
  let delay = 40;
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (!isBusy(e) || attempt >= 6) throw e;
      await new Promise((r) => setTimeout(r, delay + Math.random() * delay));
      delay = Math.min(delay * 2, 800);
    }
  }
}

function serialiseTransactions(db: DB): DB {
  const original = db.transaction.bind(db) as DB["transaction"];
  const queued: DB["transaction"] = ((fn: Parameters<DB["transaction"]>[0], cfg?: Parameters<DB["transaction"]>[1]) => {
    // Re-entrant use (a transaction opened while another is running on this async path) runs
    // straight away rather than waiting on itself.
    if (inTransaction.getStore()) return original(fn, cfg);
    const run = () => inTransaction.run(true, () => withBusyRetry(() => original(fn, cfg)));
    const p = writeChain.then(run, run);
    writeChain = p.catch(() => undefined);
    return p;
  }) as DB["transaction"];
  db.transaction = queued;
  return db;
}

/** Single statements outside a transaction also meet the write lock: retry those too. */
function retryingClient(client: Client): Client {
  const execute = client.execute.bind(client) as Client["execute"];
  const batch = client.batch.bind(client) as Client["batch"];
  client.execute = ((...args: Parameters<Client["execute"]>) => withBusyRetry(() => execute(...args))) as Client["execute"];
  client.batch = ((...args: Parameters<Client["batch"]>) => withBusyRetry(() => batch(...args))) as Client["batch"];
  return client;
}

function createDb(): DB {
  const url = process.env.DATABASE_URL ?? "file:./data/strng.db";
  const client =
    globalForDb.__strngClient ??
    retryingClient(createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined }));
  globalForDb.__strngClient = client;
  if (url.startsWith("file:")) {
    // Local SQLite: enforce FKs and use WAL so reads do not block the autosave writer.
    void client.execute("PRAGMA foreign_keys = ON");
    void client.execute("PRAGMA journal_mode = WAL");
    void client.execute("PRAGMA busy_timeout = 5000");
  }
  return serialiseTransactions(drizzle(client, { schema }));
}

export const db: DB = globalForDb.__strngDb ?? (globalForDb.__strngDb = createDb());
export { schema };
