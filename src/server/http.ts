/**
 * Route-handler helpers: authentication, same-origin (CSRF) enforcement for mutations,
 * JSON parsing with size limits, and uniform error responses.
 */
import "server-only";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import type { ZodType } from "zod";
import { apiUser } from "@/server/auth/dal";
import type { SessionUser } from "@/server/auth/session";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "error") {
    super(message);
  }
}

/** Reject cross-site state-changing requests. Cookies are SameSite=Lax as a second layer. */
export function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) throw new HttpError(403, "Missing origin.", "csrf");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Bad origin.", "csrf");
  }
  if (originHost !== host) throw new HttpError(403, "Cross-site request blocked.", "csrf");
}

export async function readJson<T>(req: Request, schema: ZodType<T>, maxBytes = 256_000): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Request too large.", "too_large");
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > maxBytes) throw new HttpError(413, "Request too large.", "too_large");
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "Invalid JSON.", "bad_json");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(422, parsed.error.issues[0]?.message ?? "Invalid request.", "invalid");
  return parsed.data;
}

type Handler<C> = (ctx: { req: Request; user: SessionUser; params: C }) => Promise<unknown>;

/** Wrap a handler with auth + CSRF + error mapping. */
export function route<C = Record<string, string>>(handler: Handler<C>, opts: { admin?: boolean } = {}) {
  return async (req: Request, ctx: { params: Promise<C> }) => {
    try {
      assertSameOrigin(req);
      const user = await apiUser();
      if (!user) throw new HttpError(401, "Sign in to continue.", "unauthenticated");
      if (opts.admin && user.role !== "admin" && user.role !== "coach") throw new HttpError(404, "Not found.", "not_found");
      const params = (await ctx.params) as C;
      const result = await handler({ req, user, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      // Let Next.js handle its own control-flow errors (prerender bail-outs, redirects).
      unstable_rethrow(e);
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  const anyE = e as { code?: string; message?: string; name?: string };
  if (anyE?.name === "WorkoutError" || (anyE && ["not_found", "invalid", "conflict"].includes(anyE.code ?? ""))) {
    const status = anyE.code === "not_found" ? 404 : anyE.code === "conflict" ? 409 : 422;
    return NextResponse.json({ error: anyE.message, code: anyE.code }, { status });
  }
  // Unexpected: log server-side, return a generic message.
  console.error("[api] unhandled error", e);
  return NextResponse.json({ error: "Something went wrong on our side. Try again.", code: "server_error" }, { status: 500 });
}
