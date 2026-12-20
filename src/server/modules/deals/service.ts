import "server-only";
import { changed } from "../tasks/events";
import { randomUUID, createHash } from "node:crypto";
import type { z } from "zod";
import { checkStageMove, checkClose, checkReopen } from "@/core/deal-rules";
import { can } from "@/core/permissions";
import { requireCapability } from "@/server/auth/context";
import { tenantDb } from "@/server/db";
import { invalid, conflict, notFound } from "@/server/errors";
import type { DealRequest, newDeal, stageSettings } from "@/lib/validation/pipeline";
import { person, business, guard, ownership, type Ctx, type Tx } from "../contacts/access";

const options = { maxWait: 15000, timeout: 30000 };
export const capabilities = {
  stage: "deals.write",
  edit: "deals.write",
  close: "deals.close",
  reopen: "deals.reopen",
} as const;
async function log(
  tx: Tx,
  ctx: Ctx,
  action: string,
  targetId: string,
  metadata: Record<string, string | number>,
) {
  const organizationId = ctx.organizationId,
    correlationId = randomUUID(),
    targetType = action.split(".")[0]!;
  await tx.auditLog.create({
    data: {
      organizationId,
      actorType: "USER",
      actorId: ctx.membershipId,
      action,
      targetId,
      targetType,
      metadata,
      correlationId,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId,
      eventType: action,
      aggregateType: targetType,
      aggregateId: targetId,
      payload: metadata,
      correlationId,
    },
  });
}
export async function history(
  tx: Tx,
  ctx: Ctx,
  dealId: string,
  previousStageId: string | null,
  nextStageId: string,
) {
  await tx.dealStageHistory.create({
    data: {
      organizationId: ctx.organizationId,
      dealId,
      previousStageId,
      nextStageId,
      changedById: ctx.membershipId,
    },
  });
}
export async function mutate(ctx: Ctx, id: string, input: DealRequest) {
  const cap = capabilities[input.action];
  requireCapability(ctx, "deals.read");
  requireCapability(ctx, cap);
  return tenantDb(ctx.organizationId).$transaction(async (tx) => {
    const deal = await tx.deal.findFirst({
      where: { id, stage: { organizationId: ctx.organizationId } },
      include: { ...ownership, stage: true },
    });
    if (!deal) throw notFound();
    guard(ctx, deal, "deals.read");
    guard(ctx, deal, cap);
    const { version } = input.body;
    if (version !== deal.version) throw conflict();
    const where = { id, version };
    const bump = { increment: 1 };
    if (input.action === "edit") {
      if (deal.outcome !== "OPEN") throw conflict("Reopen this deal before editing it.");
      const { title, value, currency, expectedClose } = input.body;
      const saved = await tx.deal.updateMany({
        where,
        data: {
          title,
          value,
          currency,
          expectedClose: expectedClose ? new Date(expectedClose) : null,
          version: bump,
        },
      });
      if (!saved.count) throw conflict();
      await log(tx, ctx, "deal.updated", id, { version: version + 1 });
      return { version: version + 1 };
    }
    const next = await tx.pipelineStage.findFirst({
      where:
        input.action === "close"
          ? { pipelineId: deal.pipelineId, stageType: input.body.result }
          : { id: input.body.stageId },
    });
    if (!next || next.pipelineId !== deal.pipelineId) throw notFound();
    const rule =
      input.action === "close"
        ? checkClose({ ...input.body, outcome: deal.outcome, actor: "USER" })
        : input.action === "reopen"
          ? checkReopen({
              outcome: deal.outcome,
              hasReopenPermission: can(ctx.grants, "deals.reopen"),
            })
          : checkStageMove({ outcome: deal.outcome, from: deal.stage, to: next });
    if (!rule.ok) throw invalid(rule.code, rule.message);
    if (input.action === "reopen" && next.stageType !== "OPEN")
      throw invalid("OPEN_STAGE", "Choose an open stage.");
    const closing = input.action === "close";
    const saved = await tx.deal.updateMany({
      where,
      data: {
        stageId: next.id,
        version: bump,
        outcome: next.stageType,
        ...(closing
          ? {
              closedAt: new Date(),
              closedById: ctx.membershipId,
              wonEvidence: input.body.result === "WON" ? input.body.wonEvidence : null,
              lossReason: input.body.result === "LOST" ? input.body.lossReason : null,
            }
          : input.action === "reopen"
            ? { closedAt: null, closedById: null, lossReason: null, wonEvidence: null }
            : {}),
      },
    });
    if (!saved.count) throw conflict();
    await history(tx, ctx, id, deal.stageId, next.id);
    const verb = closing
      ? next.stageType === "WON"
        ? "Won"
        : "Lost"
      : input.action === "reopen"
        ? "Reopened"
        : "Stage changed";
    await changed(
      tx,
      ctx,
      "deal",
      id,
      verb + " · " + deal.stage.name + " → " + next.name,
      "STAGE_CHANGE",
    );
    const metadata = { previousStageId: deal.stageId, nextStageId: next.id, version: version + 1 };
    await log(tx, ctx, "deal.stage_changed", id, metadata);
    if (closing)
      await log(tx, ctx, input.body.result === "WON" ? "deal.won" : "deal.lost", id, metadata);
    if (input.action === "reopen") await log(tx, ctx, "deal.reopened", id, metadata);
    return { version: version + 1, stageId: next.id };
  }, options);
}
export async function create(ctx: Ctx, input: z.infer<typeof newDeal>) {
  requireCapability(ctx, "deals.write");
  requireCapability(ctx, "deals.read");
  requireCapability(ctx, "contacts.read");
  const { organizationId } = ctx;
  return tenantDb(organizationId).$transaction(async (tx) => {
    const { stageId, pipelineId, contactId, companyId, title, currency, value, expectedClose } =
      input.data;
    if (contactId) await person(tx, ctx, contactId);
    if (companyId) await business(tx, ctx, companyId);
    if (
      !(await tx.pipelineStage.findFirst({
        where: { id: stageId, pipelineId, stageType: "OPEN", pipeline: { organizationId } },
      }))
    )
      throw notFound();
    const id = input.requestId;
    await tx.deal.create({
      data: {
        id,
        organizationId,
        ownerId: ctx.membershipId,
        title,
        contactId,
        companyId,
        pipelineId,
        stageId,
        currency,
        value,
        expectedClose: expectedClose ? new Date(expectedClose) : null,
      },
    });
    await history(tx, ctx, id, null, stageId);
    await log(tx, ctx, "deal.created", id, { stageId });
    return id;
  }, options);
}
export function revision(
  stages: { id: string; name: string; sortOrder: number; probability: number; stageType: string }[],
) {
  return createHash("sha256")
    .update(
      JSON.stringify(stages.map((s) => [s.id, s.name, s.sortOrder, s.probability, s.stageType])),
    )
    .digest("hex");
}
export async function configure(ctx: Ctx, input: z.infer<typeof stageSettings>) {
  requireCapability(ctx, "org.settings.manage");
  const { pipelineId, id, name, position, probability } = input,
    organizationId = ctx.organizationId;
  await tenantDb(organizationId).$transaction(async (tx) => {
    // Serialize changes to stage ordering within this company's pipeline.
    const lock = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM pipelines WHERE id=${pipelineId}::uuid AND "organizationId"=${organizationId}::uuid FOR UPDATE`;
    if (!lock.length) throw notFound();
    const stages = await tx.pipelineStage.findMany({
      where: { pipelineId },
      orderBy: { sortOrder: "asc" },
    });
    if (input.revision !== revision(stages)) throw conflict();
    const current = stages.find((s) => s.id === id);
    if (id && !current) throw notFound();
    if (stages.some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase()))
      throw invalid("NAME", "Choose a different stage name.");
    const ordered = stages.filter((s) => s.id !== id);
    if (position > ordered.length + 1) throw invalid("ORDER", "Choose a position in the pipeline.");
    const stageType = current?.stageType ?? "OPEN";
    const item = {
      id: id ?? randomUUID(),
      name,
      organizationId,
      pipelineId,
      stageType,
      probability: stageType === "OPEN" ? probability : stageType === "WON" ? 100 : 0,
      sortOrder: position,
    };
    ordered.splice(position - 1, 0, item);
    // Free the unique sort positions before assigning the new order.
    await tx.pipelineStage.updateMany({
      where: { pipelineId },
      data: { sortOrder: { increment: Math.max(0, ...stages.map((s) => s.sortOrder)) + 1 } },
    });
    for (const [i, s] of ordered.entries()) {
      if (s.id === item.id && !id) await tx.pipelineStage.create({ data: item });
      else
        await tx.pipelineStage.update({
          where: { id: s.id },
          data: {
            sortOrder: i + 1,
            ...(s.id === id ? { name, probability: item.probability } : {}),
          },
        });
    }
    await log(tx, ctx, id ? "pipeline.stage_updated" : "pipeline.stage_added", pipelineId, {
      stageId: item.id,
      position,
      probability: item.probability,
    });
  }, options);
}
