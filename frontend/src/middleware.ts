import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const backendOrigin = rawApiUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

const CRM_PROTECTED_PREFIXES = [
  "/dashboard",
  "/clients",
  "/leads",
  "/follow-ups",
  "/notifications",
  "/admin",
  "/security-settings",
];

function isCrmProtected(pathname: string): boolean {
  return CRM_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function buildRedirectUrl(request: NextRequest, pathname: string, search: string): URL {
  const host = request.headers.get("host") || request.headers.get("x-forwarded-host");
  const proto = (
    request.headers.get("x-forwarded-proto") ||
    request.nextUrl.protocol.replace(":", "") ||
    "http"
  )
    .split(",")[0]
    .trim();
  const base = host ? `${proto}://${host}` : request.url;
  const url = new URL(pathname, base);
  url.search = search;
  return url;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isUnexpiredAccessJwt(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number; type?: string };
    return (
      payload.type === "access" &&
      typeof payload.exp === "number" &&
      payload.exp * 1000 > Date.now() + 5000
    );
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const section =
    pathname === "/material-spec" || pathname.startsWith("/material-spec/")
      ? "material_spec"
      : pathname === "/petty-cash" || pathname.startsWith("/petty-cash/")
        ? "petty_cash"
        : pathname === "/payroll" || pathname.startsWith("/payroll/")
          ? "payroll"
          : null;

  if (section) {
    try {
      const res = await fetchWithTimeout(
        `${backendOrigin}/api/v1/section-access/check?section=${section}`,
        {
          method: "GET",
          headers: { cookie: request.headers.get("cookie") || "" },
          cache: "no-store",
        }
      );
      if (res.ok) {
        return NextResponse.next();
      }
    } catch {
      // Fail closed if backend verification is unavailable
    }

    const loginUrl = buildRedirectUrl(
      request,
      "/login",
      section === "payroll"
        ? "?portal=payroll"
        : `?expand=${encodeURIComponent(section)}`
    );
    return NextResponse.redirect(loginUrl);
  }

  if (!isCrmProtected(pathname)) {
    return NextResponse.next();
  }

  const accessCookie = request.cookies.get("leadflow_access_token")?.value;
  const refreshCookie = request.cookies.get("leadflow_refresh_token")?.value;
  const cookieHeader = request.headers.get("cookie") || "";

  if (!accessCookie && !refreshCookie) {
    const loginUrl = buildRedirectUrl(
      request,
      "/login",
      `?next=${encodeURIComponent(`${pathname}${search}`)}`
    );
    return NextResponse.redirect(loginUrl);
  }

  if (accessCookie && isUnexpiredAccessJwt(accessCookie)) {
    return NextResponse.next();
  }

  try {
    if (refreshCookie) {
      const refreshRes = await fetchWithTimeout(
        `${backendOrigin}/api/v1/auth/refresh`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: cookieHeader },
          body: JSON.stringify({ refresh_token: refreshCookie }),
          cache: "no-store",
        }
      );
      if (refreshRes.ok) {
        const nextRes = NextResponse.next();
        const setCookies =
          typeof refreshRes.headers.getSetCookie === "function"
            ? refreshRes.headers.getSetCookie()
            : ([refreshRes.headers.get("set-cookie")].filter(Boolean) as string[]);
        for (const cookieStr of setCookies) {
          nextRes.headers.append("set-cookie", cookieStr);
        }
        return nextRes;
      }
    }
  } catch {
    if (accessCookie || refreshCookie) {
      return NextResponse.next();
    }
  }

  const loginUrl = buildRedirectUrl(
    request,
    "/login",
    `?next=${encodeURIComponent(`${pathname}${search}`)}`
  );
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
    "/dashboard",
    "/dashboard/:path*",
    "/clients",
    "/clients/:path*",
    "/leads",
    "/leads/:path*",
    "/follow-ups",
    "/follow-ups/:path*",
    "/notifications",
    "/notifications/:path*",
    "/admin",
    "/admin/:path*",
    "/security-settings",
    "/security-settings/:path*",
  ],
};
