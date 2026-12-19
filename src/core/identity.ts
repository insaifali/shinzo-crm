/**
 * Contact identity matching (SYSTEM.md §6.7, spec §6.3).
 * Match ONLY on normalized email / E.164 phone / verified provider ids.
 * Display names are never used to match. Several candidates → a human decides.
 */
import { type CountryCode, parsePhoneNumberFromString } from "libphonenumber-js/max";

export type IdentityChannel =
  "EMAIL" | "PHONE" | "WHATSAPP" | "MESSENGER" | "INSTAGRAM" | "SMS" | "OTHER";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Trim + lower-case. We do NOT strip dots or "+tags": that would merge different people. */
export function normalizeEmail(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  return v.length <= 320 && EMAIL_RE.test(v) ? v : null;
}

/** Return E.164 ("+94771234567") or null if invalid. defaultCountry is the organization's country. */
export function normalizePhone(raw: string, defaultCountry: CountryCode = "LK"): string | null {
  const parsed = parsePhoneNumberFromString(raw.trim(), defaultCountry);
  return parsed && parsed.isValid() ? parsed.number : null;
}

export interface NormalizedIdentity {
  channel: IdentityChannel;
  value: string;
  /** "" if not specific to one provider account */
  providerAccountId?: string;
}

export interface KnownIdentity extends NormalizedIdentity {
  contactId: string;
  verified: boolean;
}

/** Phone-like channels share the same E.164 number space. */
function sameKey(a: NormalizedIdentity, b: NormalizedIdentity): boolean {
  const phoneLike = new Set<IdentityChannel>(["PHONE", "WHATSAPP", "SMS"]);
  const channelMatch =
    a.channel === b.channel || (phoneLike.has(a.channel) && phoneLike.has(b.channel));
  const providerMatch =
    a.channel === "MESSENGER" || a.channel === "INSTAGRAM" || a.channel === "OTHER"
      ? (a.providerAccountId ?? "") === (b.providerAccountId ?? "")
      : true;
  return channelMatch && providerMatch && a.value === b.value;
}

export type IdentityResolution =
  | { kind: "NEW" }
  | { kind: "MATCH"; contactId: string }
  | { kind: "AMBIGUOUS"; contactIds: string[] };

export function resolveIdentity(
  incoming: ReadonlyArray<NormalizedIdentity>,
  known: ReadonlyArray<KnownIdentity>,
): IdentityResolution {
  const ids = new Set<string>();
  for (const inc of incoming) {
    for (const k of known) {
      if (k.verified && sameKey(inc, k)) ids.add(k.contactId);
    }
  }
  if (ids.size === 0) return { kind: "NEW" };
  const list = [...ids].sort();
  if (list.length === 1) return { kind: "MATCH", contactId: list[0]! };
  return { kind: "AMBIGUOUS", contactIds: list };
}
