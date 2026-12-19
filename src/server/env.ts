import "server-only";
import { z } from "zod";

/**
 * Server environment variables, validated. Values are NEVER logged or sent to the browser.
 * Only variables starting with NEXT_PUBLIC_ are public — never put a secret in one.
 */
const optionalUrl = z
  .string()
  .trim()
  .url()
  .optional()
  .or(z.literal("").transform(() => undefined));
const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().trim().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: optionalUrl,
  DIRECT_DATABASE_URL: optionalUrl,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: optional,
  CLERK_SECRET_KEY: optional,
  APP_ENCRYPTION_KEY: optional,
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only — never print values.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(
      `Invalid environment variables: ${names}. Check .env.local against .env.example.`,
    );
  }
  // Production databases must use TLS. A database on this same machine (localhost) is exempt.
  const dbUrl = parsed.data.DATABASE_URL;
  const isLocalDb = dbUrl
    ? ["localhost", "127.0.0.1", "[::1]"].includes(new URL(dbUrl).hostname)
    : false;
  if (
    parsed.data.NODE_ENV === "production" &&
    dbUrl &&
    !isLocalDb &&
    !/sslmode=(require|verify-full)/.test(dbUrl)
  ) {
    throw new Error("DATABASE_URL must use sslmode=require (or verify-full) in production.");
  }
  cached = parsed.data;
  return cached;
}

/** Which BOOTSTRAP values are configured (everything else lives in Settings) (booleans only — safe to show on the setup page). */
export function configurationStatus() {
  const env = serverEnv();
  return {
    database: Boolean(env.DATABASE_URL),
    migrations: Boolean(env.DIRECT_DATABASE_URL),
    auth: Boolean(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY),
    encryption: Boolean(env.APP_ENCRYPTION_KEY),
  };
}
