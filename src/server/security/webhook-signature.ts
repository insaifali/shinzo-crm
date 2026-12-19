/**
 * Generic HMAC webhook verification (OWASP A08). Each provider adapter must follow
 * that provider's documented scheme; this helper covers the common "hex HMAC of raw body" form.
 * ALWAYS verify against the RAW request body, before JSON parsing.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyHmacSignature(input: {
  rawBody: string | Buffer;
  /** Signature header value, e.g. "sha256=ab12…" or "ab12…" */
  signature: string | null | undefined;
  secret: string;
  algorithm?: "sha256" | "sha1";
  prefix?: string;
}): boolean {
  const { rawBody, signature, secret, algorithm = "sha256", prefix = "" } = input;
  if (!signature || !secret) return false;
  const provided = signature.startsWith(prefix) ? signature.slice(prefix.length) : signature;
  if (!/^[0-9a-f]+$/i.test(provided)) return false;
  const expected = createHmac(algorithm, secret).update(rawBody).digest("hex");
  const a = Buffer.from(provided.toLowerCase(), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reject events whose signed timestamp is too old or in the future (replay protection). */
export function isFreshTimestamp(
  timestampSeconds: number,
  nowMs: number,
  toleranceSeconds = 300,
): boolean {
  if (!Number.isFinite(timestampSeconds)) return false;
  return Math.abs(nowMs / 1000 - timestampSeconds) <= toleranceSeconds;
}
