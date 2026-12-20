import "server-only";
import { automaticTask, firstResponse, changed } from "../tasks/events";
import { history } from "../deals/service";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { can, mergeGrants, type Capability } from "@/core/permissions";
import { checkLeadTransition } from "@/core/lead-rules";
import { chooseAssignee, isEligible } from "@/core/routing";
import type { Change, manual, admin, filters } from "@/lib/validation/leads";
import { requireCapability } from "@/server/auth/context";
import { conflict, invalid, notFound } from "@/server/errors";
import { tenantDb } from "@/server/db";
import { generateToken } from "@/server/settings";
import { guard, scope, person, ownership, type Ctx, type Tx } from "../contacts/access";

export type Actor =
  | { organizationId: string; membershipId: string }
  | { organizationId: string; integrationId: string };
export async function locked<T>(org: string, run: (tx: Tx) => Promise<T>) {
  return tenantDb(org).$transaction(
    async (tx) => {
      // One row lock per company. Read committed gives the next waiter the committed cursor.
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM organizations WHERE id = ${org}::uuid AND status = 'ACTIVE' FOR UPDATE`;
      if (!rows.length) throw notFound();
      return run(tx);
    },
    { maxWait: 15000, timeout: 30000, isolationLevel: "ReadCommitted" },
  );
}
export async function event(
  tx: Tx,
  actor: Actor,
  action: string,
  targetId: string,
  metadata: Record<string, string | number | null> = {},
) {
  const { organizationId } = actor;
  const targetType = action.split(".")[0]!;
  const correlationId = randomUUID();
  await tx.auditLog.create({
    data: {
      organizationId,
      actorType: "membershipId" in actor ? "USER" : "INTEGRATION",
      actorId: "membershipId" in actor ? actor.membershipId : actor.integrationId,
      action,
      targetType,
      targetId,
      metadata,
      correlationId,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId,
      eventType: action,
      aggregateId: targetId,
      aggregateType: targetType,
      payload: metadata,
      correlationId,
    },
  });
}
export async function workers(tx: Tx, organizationId: string) {
  const list = await tx.membership.findMany({
    where: { status: "ACTIVE", user: { status: "ACTIVE" } },
    select: {
      id: true,
      teamId: true,
      status: true,
      available: true,
      capacity: true,
      user: { select: { displayName: true } },
      roles: {
        select: {
          role: {
            select: {
              organizationId: true,
              permissions: { select: { capability: true, scope: true } },
            },
          },
        },
      },
      _count: {
        select: {
          ownedLeads: {
            where: { organizationId, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } },
          },
        },
      },
    },
  });
  return list.map((m) => ({
    id: m.id,
    name: m.user.displayName,
    teamId: m.teamId,
    status: m.status,
    available: m.available,
    capacity: m.capacity,
    openLeadCount: m._count.ownedLeads,
    canWorkLeads: can(
      mergeGrants(
        m.roles.flatMap((r) =>
          r.role.organizationId === organizationId ? r.role.permissions : [],
        ),
      ),
      "leads.write",
    ),
  }));
}
export function assignable(ctx: Ctx, m: Awaited<ReturnType<typeof workers>>[number]) {
  return (
    isEligible(m) &&
    (ctx.grants.get("leads.assign") === "organization" ||
      m.id === ctx.membershipId ||
      (ctx.grants.get("leads.assign") === "team" && ctx.teamId !== null && ctx.teamId === m.teamId))
  );
}
export async function capture(
  tx: Tx,
  actor: Actor,
  contact: { id: string; ownerId: string | null },
  input: z.infer<typeof manual>["lead"],
  requestId?: string,
) {
  const { organizationId } = actor;
  const source = await tx.leadSource.findFirst({ where: { key: input.sourceKey, active: true } });
  if (!source) throw invalid("SOURCE", "Choose an active lead source.");
  const rules = await tx.routingRule.findMany({
    where: { enabled: true },
    include: { source: { select: { key: true } } },
  });
  const channel =
    (
      { website: "WEBSITE_FORM", email: "EMAIL", phone: "PHONE", whatsapp: "WHATSAPP" } as Record<
        string,
        string
      >
    )[source.key] ?? "OTHER";
  const decision = chooseAssignee({
    existingOwnerId: contact.ownerId,
    lead: { channel, sourceKey: source.key, serviceInterest: input.serviceInterest ?? null },
    members: await workers(tx, organizationId),
    rules: rules.map((r) => ({ ...r, sourceKey: r.source?.key ?? null })),
  });
  const ownerId = decision.assigneeId;
  if (decision.reason === "RULE_ROUND_ROBIN")
    await tx.routingRule.update({
      where: { id: decision.ruleId },
      data: { lastAssignedMemberId: ownerId },
    });
  const { serviceInterest, budget, budgetCurrency, campaign, priority } = input;
  const lead = await tx.lead.create({
    data: {
      id: requestId,
      organizationId,
      sourceId: source.id,
      contactId: contact.id,
      ownerId,
      serviceInterest,
      budget,
      budgetCurrency,
      campaign,
      priority,
    },
  });
  if (!contact.ownerId && ownerId)
    await tx.contact.updateMany({
      where: { id: contact.id, ownerId: null },
      data: { ownerId, version: { increment: 1 } },
    });
  await automaticTask(tx, organizationId, {
    title: "Respond to inquiry",
    dueAt: await firstResponse(tx, organizationId, lead.createdAt),
    leadId: lead.id,
    contactId: contact.id,
    assigneeId: ownerId,
    occurrenceKey: "respond:" + lead.id,
    priority,
  });
  await event(tx, actor, "lead.created", lead.id, {
    ownerId,
    reason: decision.reason,
    ruleId: "ruleId" in decision ? decision.ruleId : null,
  });
  return lead;
}
export async function create(ctx: Ctx, input: z.infer<typeof manual>) {
  requireCapability(ctx, "leads.write");
  requireCapability(ctx, "contacts.read");
  return locked(ctx.organizationId, async (tx) => {
    const contact = await person(tx, ctx, input.lead.contactId);
    const previous = await tx.lead.findFirst({ where: { id: input.requestId } });
    if (previous) {
      if (previous.contactId !== contact.id) throw conflict();
      return previous.id;
    }
    return (await capture(tx, ctx, contact, input.lead, input.requestId)).id;
  });
}
export async function list(ctx: Ctx, f: z.infer<typeof filters>, queue = false) {
  const visible = scope(ctx, "leads.read");
  if (queue) requireCapability(ctx, "leads.assign");
  return tenantDb(ctx.organizationId).lead.findMany({
    where: {
      AND: [visible, { ownerId: queue ? null : f.owner === "mine" ? ctx.membershipId : undefined }],
      sourceId: f.source || undefined,
      status: f.status || (queue ? { in: ["NEW", "CONTACTED", "QUALIFIED"] } : undefined),
      contact: { organizationId: ctx.organizationId },
      ...(f.q
        ? {
            OR: [
              { contact: { firstName: { contains: f.q, mode: "insensitive" } } },
              { contact: { lastName: { contains: f.q, mode: "insensitive" } } },
              { serviceInterest: { contains: f.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      status: true,
      priority: true,
      serviceInterest: true,
      createdAt: true,
      contact: { select: { firstName: true, lastName: true } },
      source: { select: { name: true, key: true } },
      ...ownership,
    },
    take: 21,
    skip: (f.page - 1) * 20,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
}
export async function detail(tx: Tx, ctx: Ctx, id: string, cap: Capability = "leads.read") {
  const lead = await tx.lead.findFirst({
    where: { id, contact: { organizationId: ctx.organizationId } },
    include: {
      ...ownership,
      contact: {
        select: { firstName: true, lastName: true, companyId: true, ownerId: true, ...ownership },
      },
      source: { select: { name: true, key: true } },
      deal: { select: { id: true, organizationId: true } },
    },
  });
  if (!lead) throw notFound();
  guard(ctx, lead, "leads.read");
  guard(ctx, lead, cap);
  return lead;
}
export const permissions = {
  assign: "leads.assign",
  qualify: "leads.qualify",
  disqualify: "leads.qualify",
  convert: "leads.qualify",
  contacted: "leads.write",
} as const;
export async function change(ctx: Ctx, id: string, input: Change) {
  const cap = permissions[input.op];
  requireCapability(ctx, cap);
  if (input.op === "convert") requireCapability(ctx, "deals.write");
  const { organizationId } = ctx;
  return locked(organizationId, async (tx) => {
    const lead = await detail(tx, ctx, id, cap);
    if (input.op === "convert") {
      guard(ctx, lead, "deals.write");
      if (lead.status === "CONVERTED" && lead.deal?.organizationId === organizationId)
        return { dealId: lead.deal.id };
    }
    if (input.version !== lead.version) throw conflict();
    const where = { id, version: input.version };
    const version = { increment: 1 };
    const task = { leadId: id, occurrenceKey: "respond:" + id, status: "OPEN" as const };
    if (input.op === "assign") {
      if (!["NEW", "CONTACTED", "QUALIFIED"].includes(lead.status))
        throw conflict("This lead is closed.");
      const ownerId = input.ownerId;
      const member = (await workers(tx, organizationId)).find((m) => m.id === ownerId);
      if (!member || !assignable(ctx, member))
        throw invalid("OWNER", "Choose an available employee within your scope.");
      await tx.lead.update({ where, data: { ownerId, version } });
      await tx.task.updateMany({ where: task, data: { assigneeId: ownerId } });
      if (lead.source.key === "website") {
        await tx.conversation.updateMany({
          where: {
            contactId: lead.contactId,
            channel: "WEBSITE_FORM",
            assignedUserId: lead.ownerId,
            status: "OPEN",
          },
          data: { assignedUserId: ownerId },
        });
      }
      if (!lead.contact.ownerId)
        await tx.contact.updateMany({
          where: { id: lead.contactId, ownerId: null },
          data: { ownerId, version },
        });
      await event(tx, ctx, "lead.assigned", id, { previous: lead.ownerId, ownerId });
      return { id };
    }
    const status = (
      {
        qualify: "QUALIFIED",
        disqualify: "DISQUALIFIED",
        convert: "CONVERTED",
        contacted: "CONTACTED",
      } as const
    )[input.op];
    const check = checkLeadTransition({
      from: lead.status,
      to: status,
      actor: "USER",
      reason: input.op === "disqualify" ? input.reason : null,
    });
    if (!check.ok) throw invalid(check.code, check.message);
    let dealId: string | undefined;
    if (input.op === "convert") {
      const stage = await tx.pipelineStage.findFirst({
        where: { pipeline: { organizationId, isDefault: true }, stageType: "OPEN" },
        orderBy: { sortOrder: "asc" },
      });
      if (!stage) throw conflict("The default pipeline needs an open stage.");
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { defaultCurrency: true },
      });
      const deal = await tx.deal.create({
        data: {
          organizationId,
          leadId: id,
          contactId: lead.contactId,
          companyId: lead.contact.companyId,
          ownerId: lead.ownerId,
          title: (
            lead.serviceInterest || [lead.contact.firstName, lead.contact.lastName].join(" ").trim()
          ).slice(0, 200),
          pipelineId: stage.pipelineId,
          stageId: stage.id,
          currency: lead.budgetCurrency ?? org.defaultCurrency,
          value: lead.estimatedValue ?? 0,
        },
      });
      dealId = deal.id;
      await history(tx, ctx, deal.id, null, stage.id);
      await event(tx, ctx, "deal.created", deal.id, { leadId: id });
    }
    await tx.lead.update({
      where,
      data: {
        status,
        version,
        ...(input.op === "qualify"
          ? {
              qualifiedAt: new Date(),
              qualifiedById: ctx.membershipId,
              qualificationNotes: input.notes,
            }
          : input.op === "disqualify"
            ? { disqualifyReason: input.reason }
            : input.op === "contacted"
              ? { firstContactedAt: lead.firstContactedAt ?? new Date() }
              : {}),
      },
    });
    if (input.op === "contacted" || input.op === "disqualify")
      await tx.task.updateMany({
        where: task,
        data:
          input.op === "contacted"
            ? { status: "DONE", completedAt: new Date() }
            : { status: "CANCELLED" },
      });
    await changed(
      tx,
      ctx,
      "lead",
      id,
      "Lead status changed from " + lead.status.toLowerCase() + " to " + status.toLowerCase(),
    );
    await event(tx, ctx, "lead." + status.toLowerCase(), id, dealId ? { dealId } : {});
    return { id, dealId };
  });
}
export async function configure(ctx: Ctx, input: z.infer<typeof admin>) {
  requireCapability(ctx, input.op === "form" ? "integrations.manage" : "org.settings.manage");
  const { organizationId } = ctx;
  await locked(organizationId, async (tx) => {
    if (input.op === "form") {
      const webhookKey = generateToken();
      const existing = await tx.integration.findFirst({
        where: { provider: "WEBSITE_FORM", externalAccountId: "default" },
      });
      if ((existing?.webhookKey ?? null) !== input.previous) throw conflict();
      const row = existing
        ? await tx.integration.update({
            where: { id: existing.id },
            data: { webhookKey, status: "CONNECTED" },
          })
        : await tx.integration.create({
            data: {
              organizationId,
              provider: "WEBSITE_FORM",
              externalAccountId: "default",
              webhookKey,
              displayName: "Website form",
              status: "CONNECTED",
              scopes: [],
            },
          });
      await event(tx, ctx, existing ? "integration.rotated" : "integration.enabled", row.id);
    } else if (input.op === "toggle") {
      if (
        !(
          await tx.routingRule.updateMany({
            where: { id: input.id, enabled: !input.enabled },
            data: { enabled: input.enabled },
          })
        ).count
      )
        throw conflict();
      await event(tx, ctx, input.enabled ? "routing.enabled" : "routing.disabled", input.id);
    } else {
      const {
        requestId: id,
        name,
        priority,
        channel,
        sourceId,
        teamId,
        strategy,
        serviceInterest,
      } = input;
      if (teamId && !(await tx.team.findFirst({ where: { id: teamId } }))) throw notFound();
      if (sourceId && !(await tx.leadSource.findFirst({ where: { id: sourceId, active: true } })))
        throw notFound();
      await tx.routingRule.create({
        data: {
          organizationId,
          id,
          name,
          priority,
          channel,
          sourceId,
          teamId,
          strategy,
          serviceInterest,
        },
      });
      await event(tx, ctx, "routing.created", id);
    }
  });
}
