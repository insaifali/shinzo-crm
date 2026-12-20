import "server-only";
import { randomUUID, randomBytes } from "node:crypto";
import { type Capability } from "@/core/permissions";
import {
  GROUP_INFO,
  type SettingDef,
  type SettingGroup,
  getSettingDef,
  maskedSecret,
  secretHint,
  settingAad,
  settingsFor,
  validateSettingValue,
} from "@/core/settings-registry";
import { type RequestContext, requireCapability, requirePlatformAdmin } from "./auth/context";
import { rawDb, tenantDb } from "./db";
import { invalid, notFound } from "./errors";
import { decryptSecret, encryptSecret, parseKey } from "./security/crypto";

/**
 * Settings service (SYSTEM.md §6.13). API keys, provider ids and webhook secrets live in the
 * database, configured from Settings pages. Rules:
 *  - Secrets are encrypted with APP_ENCRYPTION_KEY and NEVER returned to the browser.
 *  - Reading a decrypted secret is for server code that calls the provider (adapters, worker) only.
 *  - Every change is audit-logged WITHOUT the value.
 */

const key = () => parseKey(process.env.APP_ENCRYPTION_KEY);

/** Integration groups need integrations.manage; everything else org.settings.manage. */
const INTEGRATION_GROUPS = new Set<SettingGroup>([
  "email",
  "whatsapp",
  "meta",
  "website_form",
  "payhere",
  "stripe",
  "xero",
  "automation",
]);

function capabilityFor(def: SettingDef): Capability {
  return INTEGRATION_GROUPS.has(def.group) ? "integrations.manage" : "org.settings.manage";
}

export interface SettingView {
  key: string;
  label: string;
  kind: SettingDef["kind"];
  secret: boolean;
  generated: boolean;
  help: string;
  whereToGet?: string;
  options?: readonly string[];
  isSet: boolean;
  /** Plain value for non-secrets; masked text for secrets */
  display: string;
}

/** Safe to send to the browser: secrets are masked. */
export async function listOrganizationSettings(
  ctx: RequestContext,
  group: SettingGroup,
): Promise<SettingView[]> {
  if (GROUP_INFO[group].scope !== "organization") throw notFound();
  const defs = settingsFor("organization", group);
  requireCapability(ctx, capabilityFor(defs[0]!));
  const rows = await tenantDb(ctx.organizationId).organizationSetting.findMany({
    where: { key: { in: defs.map((d) => d.key) } },
    select: { key: true, value: true, secretHint: true, encryptedValue: true },
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return defs.map((d) => toView(d, byKey.get(d.key)));
}

export async function listPlatformSettings(
  ctx: Pick<RequestContext, "userId" | "isPlatformAdmin">,
  group: SettingGroup,
): Promise<SettingView[]> {
  requirePlatformAdmin(ctx);
  if (GROUP_INFO[group].scope !== "platform") throw notFound();
  const defs = settingsFor("platform", group);
  // rawDb: platform settings are not tenant data; access is limited to platform admins above.
  const rows = await rawDb().platformSetting.findMany({
    where: { key: { in: defs.map((d) => d.key) } },
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return defs.map((d) => toView(d, byKey.get(d.key)));
}

function toView(
  def: SettingDef,
  row:
    | { value: string | null; secretHint: string | null; encryptedValue: Uint8Array | null }
    | undefined,
): SettingView {
  const isSet = def.secret ? Boolean(row?.encryptedValue) : Boolean(row?.value);
  return {
    key: def.key,
    label: def.label,
    kind: def.kind,
    secret: Boolean(def.secret),
    generated: Boolean(def.generated),
    help: def.help,
    whereToGet: def.whereToGet,
    options: def.options,
    isSet,
    display: def.secret
      ? isSet
        ? maskedSecret(row?.secretHint)
        : ""
      : (row?.value ?? def.defaultValue ?? ""),
  };
}

function prepare(def: SettingDef, raw: string | null, aad: string) {
  if (raw === null) return { value: null, encryptedValue: null, secretHint: null };
  const result = validateSettingValue(def, raw);
  if (!result.ok) throw invalid("INVALID_SETTING", `${def.label}: ${result.message}`);
  if (!def.secret) return { value: result.value, encryptedValue: null, secretHint: null };
  return {
    value: null,
    encryptedValue: new Uint8Array(encryptSecret(result.value, key(), aad)),
    secretHint: secretHint(result.value),
  };
}

export type SettingsTx = Parameters<Parameters<ReturnType<typeof tenantDb>["$transaction"]>[0]>[0];
export async function changed(tx: SettingsTx, organizationId: string, eventType: string) {
  await tx.outboxEvent.create({
    data: {
      organizationId,
      eventType,
      aggregateType: "organization",
      aggregateId: organizationId,
      payload: {},
      correlationId: randomUUID(),
    },
  });
}
/** Set (or clear with null) one company setting. */
export async function setOrganizationSetting(
  ctx: RequestContext,
  settingKey: string,
  raw: string | null,
  transaction?: SettingsTx,
): Promise<void> {
  const def = getSettingDef(settingKey);
  if (!def || def.scope !== "organization") throw notFound();
  requireCapability(ctx, capabilityFor(def));
  if (def.generated && raw !== null)
    throw invalid("GENERATED_SETTING", `${def.label} is generated — use Regenerate`);
  const data = prepare(def, raw, settingAad("organization", def.key, ctx.organizationId));
  const save = async (tx: SettingsTx) => {
    // A write-only password must never follow a changed SMTP destination.
    if (def.key === "email.smtp_host") {
      const saved = await tx.organizationSetting.findFirst({
        where: { organizationId: ctx.organizationId, key: "email.password" },
        select: { encryptedValue: true },
      });
      if (saved?.encryptedValue)
        throw invalid(
          "SMTP_HOST",
          "Clear the SMTP password before changing the host, then enter it again.",
        );
    }
    await changed(tx, ctx.organizationId, "setting.changed");
    await tx.organizationSetting.upsert({
      where: { organizationId_key: { organizationId: ctx.organizationId, key: def.key } },
      create: {
        organizationId: ctx.organizationId,
        key: def.key,
        ...data,
        updatedById: ctx.membershipId,
      },
      update: { ...data, updatedById: ctx.membershipId },
    });
    await tx.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        actorType: "USER",
        actorId: ctx.membershipId,
        action: raw === null ? "setting.cleared" : "setting.updated",
        targetType: "setting",
        metadata: { key: def.key, secret: Boolean(def.secret) },
      },
    });
  };
  if (transaction) await save(transaction);
  else await tenantDb(ctx.organizationId).$transaction(save);
}

/** Create or replace a generated secret (webhook verify token). Returns it ONCE so the admin can copy it. */
export async function regenerateOrganizationSecret(
  ctx: RequestContext,
  settingKey: string,
): Promise<string> {
  const def = getSettingDef(settingKey);
  if (!def || def.scope !== "organization" || !def.generated) throw notFound();
  requireCapability(ctx, capabilityFor(def));
  const token = generateToken();
  const data = {
    value: null,
    encryptedValue: new Uint8Array(
      encryptSecret(token, key(), settingAad("organization", def.key, ctx.organizationId)),
    ),
    secretHint: secretHint(token),
  };
  await tenantDb(ctx.organizationId).$transaction(async (db) => {
    await changed(db, ctx.organizationId, "setting.regenerated");
    await db.organizationSetting.upsert({
      where: { organizationId_key: { organizationId: ctx.organizationId, key: def.key } },
      create: {
        organizationId: ctx.organizationId,
        key: def.key,
        ...data,
        updatedById: ctx.membershipId,
      },
      update: { ...data, updatedById: ctx.membershipId },
    });
    await db.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        actorType: "USER",
        actorId: ctx.membershipId,
        action: "setting.regenerated",
        targetType: "setting",
        metadata: { key: def.key },
      },
    });
  });
  return token;
}

export async function setPlatformSetting(
  ctx: Pick<RequestContext, "userId" | "isPlatformAdmin">,
  settingKey: string,
  raw: string | null,
): Promise<void> {
  requirePlatformAdmin(ctx);
  const def = getSettingDef(settingKey);
  if (!def || def.scope !== "platform") throw notFound();
  const data = prepare(def, raw, settingAad("platform", def.key));
  // rawDb: platform-level table; caller verified as platform admin.
  await rawDb().$transaction(async (tx) => {
    if (def.key === "system_email.smtp_host") {
      const saved = await tx.platformSetting.findUnique({
        where: { key: "system_email.password" },
        select: { encryptedValue: true },
      });
      if (saved?.encryptedValue)
        throw invalid(
          "SMTP_HOST",
          "Clear the SMTP password before changing the host, then enter it again.",
        );
    }
    await tx.platformSetting.upsert({
      where: { key: def.key },
      create: { key: def.key, ...data, updatedById: ctx.userId },
      update: { ...data, updatedById: ctx.userId },
    });
    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: ctx.userId,
        action: "platform_setting.updated",
        targetType: "platform_setting",
        metadata: { key: def.key },
      },
    });
  });
}

/**
 * SERVER-ONLY read of a decrypted value, for provider adapters and the worker.
 * Never pass the result to a client component, a log line or an error message.
 */
export async function readOrganizationSetting(
  organizationId: string,
  settingKey: string,
): Promise<string | undefined> {
  const def = getSettingDef(settingKey);
  if (!def || def.scope !== "organization")
    throw new Error(`Unknown organization setting ${settingKey}`);
  const row = await tenantDb(organizationId).organizationSetting.findUnique({
    where: { organizationId_key: { organizationId, key: def.key } },
  });
  if (!row) return def.defaultValue;
  if (def.secret) {
    return row.encryptedValue
      ? decryptSecret(
          Buffer.from(row.encryptedValue),
          key(),
          settingAad("organization", def.key, organizationId),
        )
      : undefined;
  }
  return row.value ?? def.defaultValue;
}

export async function readPlatformSetting(settingKey: string): Promise<string | undefined> {
  const def = getSettingDef(settingKey);
  if (!def || def.scope !== "platform") throw new Error(`Unknown platform setting ${settingKey}`);
  // rawDb: platform-level table, server-side read for adapters/worker.
  const row = await rawDb().platformSetting.findUnique({ where: { key: def.key } });
  if (!row) return def.defaultValue;
  if (def.secret) {
    return row.encryptedValue
      ? decryptSecret(Buffer.from(row.encryptedValue), key(), settingAad("platform", def.key))
      : undefined;
  }
  return row.value ?? def.defaultValue;
}

/** 256-bit URL-safe random token (webhook keys, verify tokens). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}
