import "server-only";
import { WEBHOOK_PROVIDERS, type WebhookProvider } from "@/core/settings-registry";
import type { Edit } from "@/lib/validation/settings";
import {
  requireCapability,
  requirePlatformAdmin,
  requireUser,
  type RequestContext,
} from "./auth/context";
import { rawDb, tenantDb } from "./db";
import { changed, generateToken, setOrganizationSetting, type SettingsTx } from "./settings";
import { conflict, invalid, notFound } from "./errors";
import { logoChange } from "./connections";
export const channels = {
  whatsapp: "WHATSAPP_CLOUD",
  meta: "MESSENGER",
  stripe: "STRIPE",
  payhere: "PAYHERE",
} as const;
export async function operator() {
  const user = await requireUser();
  requirePlatformAdmin(user);
  return { userId: user.id, isPlatformAdmin: user.isPlatformAdmin };
}
// rawDb: only the random key plus provider can establish webhook tenancy.
export async function webhookTarget(provider: WebhookProvider, webhookKey: string) {
  const row = await rawDb().integration.findFirst({
    where: {
      provider: channels[provider],
      webhookKey,
      status: { in: ["PENDING", "CONNECTED", "DEGRADED"] },
      organization: { status: "ACTIVE" },
    },
    select: { organizationId: true, id: true },
  });
  if (!row) throw notFound();
  return row;
}
async function record(tx: SettingsTx, organizationId: string, actorId: string, action: string) {
  await tx.auditLog.create({
    data: {
      organizationId,
      actorId,
      actorType: "USER",
      action,
      targetType: "organization",
      targetId: organizationId,
    },
  });
  await changed(tx, organizationId, action);
}
export async function suspend(user: Awaited<ReturnType<typeof operator>>, id: string) {
  requirePlatformAdmin(user);
  await tenantDb(id).$transaction(async (tx) => {
    const result = await tx.organization.updateMany({
      where: { id, status: "ACTIVE" },
      data: { status: "SUSPENDED" },
    });
    if (!result.count) throw conflict();
    await record(tx, id, user.userId, "organization.suspended");
  });
}
export async function companyEdit(
  ctx: RequestContext,
  input: Extract<Edit, { op: "hook" | "general" | "holiday" }>,
) {
  requireCapability(ctx, input.op === "hook" ? "integrations.manage" : "org.settings.manage");
  const organizationId = ctx.organizationId;
  if (input.op === "general" && input.businessStart >= input.businessEnd)
    throw invalid("HOURS", "Closing time must be after opening time.");
  const logo = input.op === "general" ? await logoChange(organizationId, input) : {};
  await tenantDb(organizationId).$transaction(
    async (tx) => {
      let action = "company.updated";
      if (input.op === "general") {
        const {
          name,
          timezone,
          defaultCurrency,
          countryCode,
          workingDays,
          businessStart,
          businessEnd,
        } = input;
        const result = await tx.organization.updateMany({
          where: { id: organizationId, updatedAt: new Date(input.version), status: "ACTIVE" },
          data: {
            name,
            timezone,
            defaultCurrency,
            countryCode,
            workingDays,
            businessStart,
            businessEnd,
            ...logo,
          },
        });
        if (!result.count) throw conflict();
        await setOrganizationSetting(ctx, "general.legal_name", input.legal || null, tx);
      } else if (input.op === "holiday") {
        const date = new Date(input.date);
        if (input.name)
          await tx.holiday.upsert({
            where: { organizationId_date: { organizationId, date } },
            create: { organizationId, date, name: input.name },
            update: { name: input.name },
          });
        else await tx.holiday.deleteMany({ where: { organizationId, date } });
        action = input.name ? "holiday.saved" : "holiday.removed";
      } else {
        const provider = channels[input.provider];
        const externalAccountId = "default";
        const webhookKey = generateToken();
        if (input.previous) {
          const result = await tx.integration.updateMany({
            where: { organizationId, provider, externalAccountId, webhookKey: input.previous },
            data: { webhookKey, status: "PENDING" },
          });
          if (!result.count) throw conflict();
        } else {
          const result = await tx.integration.createMany({
            data: [
              {
                organizationId,
                provider,
                externalAccountId,
                webhookKey,
                displayName: WEBHOOK_PROVIDERS[input.provider].label,
                scopes: [],
              },
            ],
            skipDuplicates: true,
          });
          if (!result.count) throw conflict();
        }
        action = "webhook." + input.provider + (input.previous ? ".rotated" : ".enabled");
      }
      await record(tx, organizationId, ctx.membershipId, action);
    },
    { timeout: 15000 },
  );
}
