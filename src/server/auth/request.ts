import "server-only";
import type { z } from "zod";
import { invalid } from "../errors";
import { createMemoryRateLimiter, RATE_LIMITS } from "../rate-limit";

export const writeLimiter = createMemoryRateLimiter(RATE_LIMITS.write);

export async function parseAction<T>(req: Request, schema: z.ZodType<T>) {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 100000
  )
    throw invalid("INVALID_INPUT", "Use a smaller request in JSON format.");
  const result = schema.safeParse(await req.json().catch(() => null));
  if (!result.success) throw invalid("INVALID_INPUT", "Check the form fields and try again.");
  return result.data;
}
