import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

function readFile(path: string) {
  return existsSync(path) ? parse(readFileSync(path)) : {};
}

function endpoint(value: string) {
  const url = URL.parse(value);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("Expected a PostgreSQL database URL.");
  }
  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/-pooler\./, ".");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(host);
  // Pooling, user, password, database name and options must not disguise a shared Neon branch.
  return { id: local ? "local:" + (url.port || "5432") : host, local, url };
}

export function testDatabase() {
  const value = process.env.TEST_DATABASE_URL || readFile(".env.test.local").TEST_DATABASE_URL;
  if (!value || process.env.NODE_ENV === "production") {
    throw new Error("Set TEST_DATABASE_URL for a separate test database in .env.test.local.");
  }
  const test = endpoint(value);
  const options = test.url.searchParams;
  if (/-pooler\./i.test(test.url.hostname)) {
    throw new Error("Use a direct test endpoint with pooling disabled.");
  }
  if (
    [...options.keys()].some((key) => !["sslmode", "channel_binding"].includes(key)) ||
    (!test.local && !["require", "verify-full"].includes(options.get("sslmode") ?? ""))
  ) {
    throw new Error("Use a direct test URL with TLS and no connection overrides.");
  }
  const development = [process.env, readFile(".env.local"), readFile(".env")]
    .flatMap((env) => [env.DATABASE_URL, env.DIRECT_DATABASE_URL])
    .filter((s): s is string => Boolean(s));
  if (!test.local && !development.length) {
    throw new Error("Configure the development endpoint before running remote tests.");
  }
  if (development.some((s) => endpoint(s).id === test.id)) {
    throw new Error("Integration tests require a separate database endpoint.");
  }
  return value;
}
