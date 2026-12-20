"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { automationRuleSchema } from "@/lib/validation/automation";
import { matches } from "@/server/modules/automation/rules";
import { requireCapability, requireContext, requireRecordAccess } from "@/server/auth/context";
import { writeLimiter } from "@/server/auth/request";
import { tenantDb } from "@/server/db";
import { invalid, notFound, conflict, rateLimited, toSafeError } from "@/server/errors";

const record = { id: z.uuid(), version: z.number().int().nonnegative() };
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("save"), ...record, rule: automationRuleSchema }),
  z.strictObject({ op: z.literal("disable"), ...record }),
  z.strictObject({ op: z.literal("retry"), id: z.uuid() }),
  z.strictObject({
    op: z.literal("preview"),
    rule: automationRuleSchema,
    samples: z.array(z.union([z.string().max(200), z.boolean(), z.number(), z.null()])).max(20),
  }),
]);
export async function manage(org: string, raw: unknown) {
  try {
    const ctx = await requireContext();
    if (ctx.organizationId !== org) throw notFound();
    requireCapability(ctx, "automation.manage");
    requireRecordAccess(ctx, "automation.manage", { ownerId: null, ownerTeamId: null });
    if (!(await writeLimiter.check("automation:" + ctx.membershipId)).allowed) throw rateLimited();
    const parsed = command.safeParse(raw);
    if (!parsed.success) throw invalid("RULE", "Check the name, conditions and action fields.");
    const input = parsed.data;
    if (input.op === "preview") {
      const facts: Record<string, Record<string, unknown>> = Object.create(null);
      input.rule.conditions.forEach((c, i) => {
        const [group, key] = c.field.split(".");
        if (group && key) (facts[group] ??= Object.create(null))[key] = input.samples[i];
      });
      return {
        message: matches(input.rule.conditions, facts)
          ? "Sample matches. Planned actions in order — " +
            input.rule.actions
              .map((a) => a.type.replaceAll("_", " ") + ("title" in a ? " · " + a.title : ""))
              .join(", ") +
            ". Live record checks still apply."
          : "Sample does not match. No actions planned.",
      };
    }
    const organizationId = org,
      id = input.id,
      correlationId = randomUUID();
    await tenantDb(org).$transaction(
      async (tx) => {
        if (input.op === "retry") {
          const run = await tx.automationRun.findFirst({
            where: { id, status: "NEEDS_REVIEW", errorCode: { in: ["TRANSIENT", "NO_RECIPIENT"] } },
          });
          if (
            !run ||
            !(await tx.automationRule.findFirst({
              where: { id: run.ruleId, enabled: true, version: run.ruleVersion },
            }))
          )
            throw notFound();
          if (
            !(
              await tx.automationRun.updateMany({
                where: { id, status: "NEEDS_REVIEW" },
                data: { status: "PENDING", retryCount: 0, finishedAt: null, errorCode: null },
              })
            ).count
          )
            throw conflict();
          await tx.outboxEvent.create({
            data: {
              organizationId,
              aggregateId: id,
              aggregateType: "automation_run",
              eventType: "automation.retry",
              payload: {},
              correlationId,
            },
          });
        } else if (input.op === "save" && !input.version) {
          await tx.automationRule.create({ data: { id, organizationId, ...input.rule } });
        } else {
          const result = await tx.automationRule.updateMany({
            where: { id, version: input.version },
            data: {
              ...(input.op === "save" ? input.rule : { enabled: false }),
              version: { increment: 1 },
            },
          });
          if (!result.count) throw notFound();
          await tx.automationRun.updateMany({
            where: {
              ruleId: id,
              ruleVersion: input.version,
              status: { in: ["PENDING", "FAILED"] },
            },
            data: { status: "SKIPPED", errorCode: "RULE_CHANGED", finishedAt: new Date() },
          });
        }
        await tx.auditLog.create({
          data: {
            organizationId,
            actorId: ctx.membershipId,
            actorType: "USER",
            action: "automation." + input.op,
            targetType: input.op === "retry" ? "automation_run" : "automation_rule",
            targetId: id,
            correlationId,
          },
        });
      },
      { maxWait: 15000, timeout: 30000 },
    );
    revalidatePath("/automations");
    revalidatePath("/automations/exceptions");
    return { message: input.op === "retry" ? "Retry queued" : "Saved", saved: true };
  } catch (error) {
    return { message: toSafeError(error, "automation").body.error.message };
  }
}
