/**
 * Safe errors (OWASP A10). Users get a stable code and a plain message.
 * Stack traces, SQL and provider responses stay in server logs only.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    /** Safe to show to the user */
    public readonly publicMessage: string,
    options?: { cause?: unknown },
  ) {
    super(publicMessage, options);
    this.name = "AppError";
  }
}

export const unauthenticated = () =>
  new AppError(401, "UNAUTHENTICATED", "Please sign in to continue.");
export const forbidden = () =>
  new AppError(403, "FORBIDDEN", "You don't have permission to do that.");
/** Use for records in another organization too — never reveal that they exist. */
export const notFound = () => new AppError(404, "NOT_FOUND", "We couldn't find that.");
export const conflict = (message = "Someone else changed this record. Reload and try again.") =>
  new AppError(409, "CONFLICT", message);
export const invalid = (code: string, message: string) => new AppError(422, code, message);
export const rateLimited = () =>
  new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a moment.");

export interface SafeErrorBody {
  error: { code: string; message: string; correlationId: string };
}

/** Convert ANY thrown value into a safe HTTP status + body. Unknown errors become a generic 500. */
export function toSafeError(
  err: unknown,
  correlationId: string,
): { status: number; body: SafeErrorBody } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: { error: { code: err.code, message: err.publicMessage, correlationId } },
    };
  }
  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message:
          "Something went wrong on our side. Please try again. If it keeps happening, share this reference with support.",
        correlationId,
      },
    },
  };
}
