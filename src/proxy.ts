import { clerkMiddleware } from "@clerk/nextjs/server";
import { type NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { buildCsp, clerkOrigins } from "@/server/security/csp";
import { createMemoryRateLimiter, RATE_LIMITS } from "@/server/rate-limit";

const signIns = createMemoryRateLimiter(RATE_LIMITS.signIn);
const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const configured = Boolean(key && process.env.CLERK_SECRET_KEY);
const authPage = /^\/sign-(in|up)(?:\/|$)/;

async function respond(request: NextRequest, signedIn: boolean) {
  const path = request.nextUrl.pathname;
  const publicRoute =
    path === "/" ||
    authPage.test(path) ||
    path === "/api/v1/health" ||
    /^\/api\/v1\/(webhooks\/.+|forms\/[^/]+)$/.test(path);
  if (
    authPage.test(path) &&
    (request.method === "POST" || path === "/sign-in" || path === "/sign-up") &&
    !request.headers.has("rsc")
  ) {
    const ip =
      request.headers.get("x-real-ip") ??
      request.headers.get("x-forwarded-for")?.split(",")[0] ??
      "local";
    if (!(await signIns.check(ip)).allowed)
      return new NextResponse("Please try again in a minute.", { status: 429 });
  }
  if (!publicRoute && !signedIn) {
    if (path.startsWith("/api/"))
      return NextResponse.json(
        { error: { code: "UNAUTHENTICATED", message: "Please sign in." } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    https: process.env.APP_URL?.startsWith("https://"),
    extra: configured && key ? clerkOrigins(key) : {},
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

const withClerk = clerkMiddleware(
  async (auth, req) => respond(req, Boolean((await auth()).userId)),
  {
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
    authorizedParties: [new URL(process.env.APP_URL || "http://localhost:3000").origin],
  },
);
export function proxy(req: NextRequest, event: NextFetchEvent) {
  return configured ? withClerk(req, event) : respond(req, false);
}
export const config = {
  matcher: ["/((?!_next/static/|_next/image|favicon.ico|icon.svg).*)", "/api/:path*"],
};
