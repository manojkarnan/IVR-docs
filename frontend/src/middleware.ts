import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const backendOrigin = rawApiUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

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

  try {
    const res = await fetch(
      `${backendOrigin}/api/v1/section-access/check?section=${section}`,
      {
        method: "GET",
        headers: {
          cookie: request.headers.get("cookie") || "",
        },
        cache: "no-store",
      }
    );
    if (res.ok) {
      return NextResponse.next();
    }
  } catch {
    // Fail closed if backend verification is unavailable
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
