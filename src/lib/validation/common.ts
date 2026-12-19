/**
 * Shared Zod building blocks. Validate EVERY input on the server (OWASP A05).
 * Same schemas can be reused in forms for instant feedback — the server check is the one that counts.
 */
import { z } from "zod";

export const id = z.uuid({ message: "Invalid id" });

/** Plain text: trimmed, length-limited, control characters removed. Rendered as text, never HTML. */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `Must be ${max} characters or fewer` })
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim());

export const requiredText = (max: number) =>
  text(max).pipe(z.string().min(1, { message: "Required" }));

export const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((s) => (s ? s : undefined));

export const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, { message: "Use a 3-letter currency code, e.g. LKR" });

/** Money as a string with up to 4 decimals. Never a JS number. Max 15 integer digits (fits Decimal(19,4)). */
export const amount = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,4})?$/, { message: "Enter an amount like 50000 or 1250.50" });

export const percent = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, { message: "Enter a percentage like 10 or 12.5" })
  .refine((v) => Number(v) <= 100, { message: "Cannot be more than 100%" });

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .pipe(z.email({ message: "Enter a valid email" }));

/** Raw phone as typed; normalize with core/identity.normalizePhone before saving. */
export const phone = z
  .string()
  .trim()
  .max(32)
  .regex(/^[+\d][\d\s()-]{5,30}$/, { message: "Enter a valid phone number" });

export const isoDate = z.iso.date({ message: "Use YYYY-MM-DD" });

export const pagination = z
  .object({
    cursor: id.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

/** Idempotency key sent by the browser for "send"/"convert"/"pay" style actions. */
export const clientRequestId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{8,100}$/);
