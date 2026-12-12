import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page and API request:
 * - a per-request nonce-based Content Security Policy for pages;
 * - a same-origin check for state-changing API calls (CSRF defence in depth;
 *   the session cookie is also SameSite=Lax and server actions check origin);
 * - an optimistic redirect to /login when there is no session cookie.
 *   Real authorisation happens on the server in every page, action and route.
 */
const PUBLIC_PATHS = ["/", "/login", "/auth/verify", "/privacy", "/terms", "/about", "/offline"];
const SESSION_COOKIE = "mentor_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    const method = request.method.toUpperCase();
    if (!["GET", "HEAD", "OPTIONS"].includes(method) && !pathname.startsWith("/api/cron/")) {
      const origin = request.headers.get("origin");
      if (!origin || new URL(origin).host !== request.headers.get("host")) {
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  const isPublic = PUBLIC_PATHS.includes(pathname);
  if (!isPublic && !request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
