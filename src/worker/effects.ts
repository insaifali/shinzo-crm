import type { Tx } from "@/server/modules/contacts/access";
import type { AutomationRuleInput } from "@/lib/validation/automation";
import type { OutboxEvent } from "@/generated/prisma/client";
import { chooseAssignee } from "@/core/routing";
import { formatDocumentNumber, nextSequence } from "@/core/numbering";
import { localDate } from "@/core/business-time";
import { workers } from "@/server/modules/leads/service";
import { businessDate, billingVersion, type state } from "./state";

type Snapshot = NonNullable<Awaited<ReturnType<typeof state>>>;
export class Review extends Error {}
async function recipient(tx: Tx, organizationId: string, s: Snapshot, path: string) {
  let id =
    path === "deal.owner_id" ? s.dealId && s.owner : (s.leadId || s.conversationId) && s.owner;
  if (path === "team.manager_id") {
    const member = s.owner
      ? await tx.membership.findFirst({ where: { id: s.owner }, select: { teamId: true } })
      : null;
    const team = member?.teamId ? await tx.team.findFirst({ where: { id: member.teamId } }) : null;
    id = team?.managerId;
    if (!id)
      id = (
        await tx.membership.findFirst({
          where: {
            status: "ACTIVE",
            user: { status: "ACTIVE" },
            roles: { some: { role: { organizationId, key: "admin" } } },
          },
          orderBy: { id: "asc" },
        })
      )?.id;
  }
  if (
    !id ||
    !(await tx.membership.findFirst({
      where: { id, status: "ACTIVE", user: { status: "ACTIVE" } },
    }))
  )
    throw new Review("NO_RECIPIENT");
  return id;
}
export async function apply(
  tx: Tx,
  event: OutboxEvent,
  s: Snapshot,
  a: AutomationRuleInput["actions"][number],
  key: string,
) {
  const { organizationId, correlationId } = event;
  const { leadId, dealId, quoteId, conversationId } = s;
  let aggregateId = event.aggregateId;
  let action: string;
  if (a.type === "notify") {
    const recipientId = await recipient(tx, organizationId, s, a.recipient);
    const n = await tx.notification.create({
      data: { organizationId, recipientId, category: "automation", title: a.title, dedupeKey: key },
    });
    aggregateId = n.id;
    action = "notification.created";
  } else if (a.type === "create_task") {
    if (!dealId && !leadId) throw new Review("NO_RECORD");
    const assigneeId = await recipient(tx, organizationId, s, a.assignee);
    const dueAt = a.dueInBusinessDays
      ? await businessDate(tx, organizationId, new Date(), a.dueInBusinessDays)
      : new Date();
    const priority = ({ low: "LOW", normal: "NORMAL", high: "HIGH", urgent: "URGENT" } as const)[
      a.priority
    ];
    const task = await tx.task.create({
      data: {
        organizationId,
        leadId,
        dealId,
        assigneeId,
        dueAt,
        source: "AUTOMATION",
        occurrenceKey: "rule:" + key,
        title: a.title,
        priority,
      },
    });
    aggregateId = task.id;
    action = "task.created";
  } else if (a.type === "assign_by_routing") {
    if (!leadId || s.owner) return false;
    const lead = await tx.lead.findFirst({
      where: { id: leadId, ownerId: null, status: "NEW" },
      include: { source: true, contact: true },
    });
    if (
      !lead ||
      lead.source.organizationId !== organizationId ||
      lead.contact.organizationId !== organizationId
    )
      return false;
    const rules = await tx.routingRule.findMany({
      where: { enabled: true },
      include: { source: true },
    });
    const sourceKey = lead.source.key;
    const channel =
      (
        { website: "WEBSITE_FORM", email: "EMAIL", phone: "PHONE", whatsapp: "WHATSAPP" } as Record<
          string,
          string
        >
      )[sourceKey] ?? "OTHER";
    const decision = chooseAssignee({
      existingOwnerId: lead.contact.ownerId,
      lead: { sourceKey, channel, serviceInterest: lead.serviceInterest },
      rules: rules.map((r) => ({ ...r, sourceKey: r.source?.key ?? null })),
      members: await workers(tx, organizationId),
    });
    const ownerId = decision.assigneeId;
    if (!ownerId) return false;
    if (
      !(
        await tx.lead.updateMany({
          where: { id: leadId, ownerId: null, version: lead.version },
          data: { ownerId, version: { increment: 1 } },
        })
      ).count
    )
      return false;
    if (decision.reason === "RULE_ROUND_ROBIN")
      await tx.routingRule.update({
        where: { id: decision.ruleId },
        data: { lastAssignedMemberId: ownerId },
      });
    await tx.task.updateMany({
      where: { leadId, assigneeId: null, status: "OPEN", occurrenceKey: "respond:" + leadId },
      data: { assigneeId: ownerId },
    });
    aggregateId = leadId;
    action = "lead.assigned";
  } else if (a.type === "reopen_conversation") {
    if (
      !conversationId ||
      !s.owner ||
      !(
        await tx.conversation.updateMany({
          where: { id: conversationId, status: "RESOLVED", assignedUserId: s.owner },
          data: { status: "REOPENED" },
        })
      ).count
    )
      return false;
    action = "conversation.reopened";
  } else if (a.type === "require_new_approval") {
    if (!quoteId || !s.facts.quote?.revised) return false;
    const q = await tx.quotation.findFirst({
      where: { id: quoteId, status: { in: ["DRAFT", "APPROVED"] } },
    });
    if (!q) return false;
    const updated = await tx.quotationVersion.updateMany({
      where: {
        quotationId: quoteId,
        versionNumber: q.currentVersionNumber,
        sentAt: null,
        status: { in: ["DRAFT", "APPROVED"] },
      },
      data: { status: "PENDING_APPROVAL", approvedAt: null },
    });
    if (!updated.count) return false;
    await tx.quotation.update({
      where: { id: quoteId, currentVersionNumber: q.currentVersionNumber, status: q.status },
      data: { status: "PENDING_APPROVAL" },
    });
    action = "quote.approval_requested";
  } else {
    if (!dealId || !s.facts.deal?.billable || event.eventType !== "deal.won") return false;
    const version = await billingVersion(tx, organizationId, dealId);
    if (!version || (await tx.invoice.findFirst({ where: { dealId } }))) return false;
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    });
    const year = Number(localDate(new Date(), org.timezone).slice(0, 4));
    const last = await tx.invoice.findFirst({
      where: { invoiceNumber: { startsWith: "INV-" + year + "-" } },
      orderBy: { invoiceNumber: "desc" },
    });
    const invoice = await tx.invoice.create({
      data: {
        organizationId,
        dealId,
        quotationVersionId: version.id,
        invoiceNumber: formatDocumentNumber(
          "INV",
          year,
          nextSequence(last?.invoiceNumber ?? null, year),
        ),
        currency: version.currency,
        total: version.total,
        balance: version.total,
      },
    });
    aggregateId = invoice.id;
    action = "invoice.drafted";
  }
  const aggregateType = action.split(".")[0]!;
  await tx.auditLog.create({
    data: {
      organizationId,
      actorType: "AUTOMATION",
      action,
      targetType: aggregateType,
      targetId: aggregateId,
      correlationId,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId,
      aggregateId,
      aggregateType,
      eventType: action,
      correlationId,
      causationId: event.id,
      depth: event.depth + 1,
      payload: {},
    },
  });
  return true;
}
