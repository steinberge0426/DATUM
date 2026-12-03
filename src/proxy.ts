/**
 * Optimistic routing only: redirects based on the presence of the session cookie.
 * Real authentication and authorization happen in the Data Access Layer on every
 * request (src/server/auth/dal.ts) — this file is never the security boundary.
 */
import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "datum_session";
// /dev/mail is deliberately not public: it lists live tokens, so it needs a session (and the page needs admin).
const PUBLIC_PREFIXES = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/offline", "/api/cron", "/privacy", "/terms", "/credits"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Development-only routes do not exist in production. Answer before the session check so the
  // status is a real 404 for everyone: the page's own notFound() runs inside a prerendered shell
  // and would stream the not-found UI into a 200 (X-10, round 2).
  if (process.env.NODE_ENV === "production" && (pathname === "/dev" || pathname.startsWith("/dev/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/__dev_route_not_in_production";
    url.search = "";
    return NextResponse.rewrite(url);
  }
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!hasSession && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  // Signed-in users visiting /login are redirected by the page itself after the session is
  // validated; doing it here would loop on a stale cookie.
  return NextResponse.next();
}

export const config = {
  // /api/uploads is excluded: Proxy buffers request bodies (10 MB cap), which would
  // truncate video uploads. That route authenticates itself via route().
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|icons/|licenses/|vendor/|sw.js|manifest.webmanifest|robots.txt|api/uploads$).*)"],
};
