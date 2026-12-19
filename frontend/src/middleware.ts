import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const backendOrigin = rawApiUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

const SECTION_COOKIES: Record<string, string> = {
  material_spec: "lf_material_spec_access",
  petty_cash: "lf_petty_cash_access",
  payroll: "lf_payroll_access",
};

// Short-lived in-memory cache so repeated navigations skip backend round-trips.
// Safe if empty after serverless/edge isolate recycle.
const ACCESS_CACHE_TTL_MS = 60_000;
const ACCESS_CACHE_MAX_SIZE = 500;
const accessCache = new Map<string, number>();

function isJwtUnexpiredLocally(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

function getCachedAccess(cacheKey: string): boolean {
  const expiresAt = accessCache.get(cacheKey);
  if (!expiresAt) return false;
  if (Date.now() >= expiresAt) {
    accessCache.delete(cacheKey);
    return false;
  }
  return true;
}

function setCachedAccess(cacheKey: string) {
  if (accessCache.size >= ACCESS_CACHE_MAX_SIZE) {
    const firstKey = accessCache.keys().next().value;
    if (firstKey !== undefined) accessCache.delete(firstKey);
  }
  accessCache.set(cacheKey, Date.now() + ACCESS_CACHE_TTL_MS);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const section =
    pathname === "/material-spec" || pathname.startsWith("/material-spec/")
      ? "material_spec"
      : pathname === "/petty-cash" || pathname.startsWith("/petty-cash/")
        ? "petty_cash"
        : pathname === "/payroll" || pathname.startsWith("/payroll/")
          ? "payroll"
          : null;

  if (!section) {
    return NextResponse.next();
  }

  const cookieName = SECTION_COOKIES[section];
  const token = request.cookies.get(cookieName)?.value || "";

  // Fast local check: redirect immediately if cookie is missing, malformed, or expired.
  if (token && isJwtUnexpiredLocally(token)) {
    const cacheKey = `${section}:${token}`;
    if (getCachedAccess(cacheKey)) {
      return NextResponse.next();
    }

    try {
      const res = await fetch(
        `${backendOrigin}/api/v1/section-access/check?section=${section}`,
        {
          method: "GET",
          headers: {
            cookie: `${cookieName}=${token}`,
          },
          cache: "no-store",
        }
      );
      if (res.ok) {
        setCachedAccess(cacheKey);
        return NextResponse.next();
      }
    } catch {
      // Fail closed if backend verification is unavailable
    }
  }

  const loginUrl =
    section === "payroll"
      ? new URL("/login?portal=payroll", request.url)
      : new URL(`/login?expand=${section}`, request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/petty-cash",
    "/petty-cash/:path*",
    "/material-spec",
    "/material-spec/:path*",
    "/payroll",
    "/payroll/:path*",
  ],
};
