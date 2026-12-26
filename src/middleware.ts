import { NextResponse, type NextRequest } from "next/server";

// Edge gate: only checks that a session cookie exists. The real checks (validity, expiry,
// suspension, RBAC, tenant scope) run server-side on every request in src/server/http.ts.
// "/" is the public company launcher; picking a company leads to /login?company=<slug>.
const PUBLIC_EXACT = ["/", "/icon.png", "/apple-icon.png"];
const PUBLIC_PREFIX = ["/login", "/signup", "/api/auth/login", "/api/auth/signup", "/api/mobile/login", "/brands/", "/_next", "/favicon"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_EXACT.includes(pathname) || PUBLIC_PREFIX.some((p) => pathname.startsWith(p))) return NextResponse.next();
  // The phone app authenticates with a bearer token; src/server/http.ts checks it like a cookie.
  const bearer = pathname.startsWith("/api/") && /^Bearer\s+\S+/.test(req.headers.get("authorization") ?? "");
  if (!req.cookies.get("cp_session") && !bearer) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    const company = /^\/c\/([a-z0-9-]+)/.exec(pathname)?.[1];
    url.search = `?${new URLSearchParams({ next: pathname, ...(company ? { company } : {}) })}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
