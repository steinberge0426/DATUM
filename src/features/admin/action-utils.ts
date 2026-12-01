/** Server-side helpers for admin Server Actions: error mapping only (no auth here). */
import "server-only";
import { z } from "zod";
import { AdminError, isUuid } from "@/server/services/admin-common";
import type { ActionResult } from "./types";

/** Convert expected failures (validation, conflicts, locks) into a result the UI can show. */
export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof AdminError) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of e.issues) {
        const key = issue.path.map(String).join(".") || "_";
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return { ok: false, error: e.issues[0]?.message ?? "Check the highlighted fields.", fieldErrors };
    }
    throw e;
  }
}

export const idSchema = z.string().refine(isUuid, "Not found.");
export const dirSchema = z.union([z.literal(-1), z.literal(1)]);
