import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { AppError, rateLimited, toSafeError } from "../errors";
import { logger } from "../logger";
import type { RateLimiter } from "../rate-limit";
import { isSameOrigin } from "./origin";

export interface RouteMeta {
  correlationId: string;
}

interface Options {
  /** Skip the Origin check (Signed webhooks or public forms that check their own allowed origins) */
  allowCrossOrigin?: boolean;
  rateLimiter?: RateLimiter;
  /** Default: hashed client IP + path */
  rateLimitKey?: (req: Request) => string;
}

export function clientIpHash(req: Request): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

/**
 * Wrap every /api route handler: correlation id, CSRF origin check, rate limit, safe errors.
 * Authentication + permissions happen INSIDE the handler via requireContext()/requireCapability().
 */
export function apiRoute(
  handler: (req: Request, meta: RouteMeta) => Promise<Response>,
  options: Options = {},
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    const correlationId = randomUUID();
    try {
      if (
        !options.allowCrossOrigin &&
        !isSameOrigin(
          req.method,
          req.headers.get("origin"),
          process.env.APP_URL ?? "http://localhost:3000",
        )
      ) {
        throw new AppError(403, "BAD_ORIGIN", "This request was blocked for your safety.");
      }
      if (options.rateLimiter) {
        const key =
          options.rateLimitKey?.(req) ?? `${clientIpHash(req)}:${new URL(req.url).pathname}`;
        if (!(await options.rateLimiter.check(key)).allowed) throw rateLimited();
      }
      const res = await handler(req, { correlationId });
      res.headers.set("x-correlation-id", correlationId);
      return res;
    } catch (err) {
      const { status, body } = toSafeError(err, correlationId);
      if (status >= 500)
        logger.error("api.unhandled_error", {
          correlationId,
          ...(/^\/api\/v1\/(webhooks|forms|leads|deals)\//.test(new URL(req.url).pathname)
            ? { path: "/api/v1/[redacted]" }
            : { path: new URL(req.url).pathname, error: err }),
        });
      else logger.info("api.rejected", { correlationId, status, code: body.error.code });
      return Response.json(body, {
        status,
        headers: { "x-correlation-id": correlationId, "cache-control": "no-store" },
      });
    }
  };
}
