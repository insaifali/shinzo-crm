/** A rule check either passes or fails with a stable error code (shown to users via i18n later). */
export type RuleResult = { ok: true } | { ok: false; code: string; message: string };

export const ok = (): RuleResult => ({ ok: true });
export const fail = (code: string, message: string): RuleResult => ({ ok: false, code, message });

export type ActorKind = "USER" | "AUTOMATION" | "INTEGRATION" | "SYSTEM";
