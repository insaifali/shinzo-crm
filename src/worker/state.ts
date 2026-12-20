import { z } from "zod";
import type { Tx } from "@/server/modules/contacts/access";
import { followUpDate, localDate, addDays } from "@/core/business-time";
import { deadline } from "@/server/modules/tasks/time";
import type { OutboxEvent } from "@/generated/prisma/client";

export async function businessDate(tx: Tx, organizationId: string, start: Date, days?: number) {
  const org = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { timezone: true, workingDays: true, businessStart: true },
  });
  const holidays = await tx.holiday.findMany({ select: { date: true } });
  const n =
    days ??
    Number(
      (
        await tx.organizationSetting.findFirst({
          where: { key: "automation.quote_follow_up_days" },
        })
      )?.value ?? 3,
    );
  const date = followUpDate(start, org.timezone, n, {
    ...org,
    holidays: holidays.map((h) => h.date.toISOString().slice(0, 10)),
  });
  return deadline(date + "T" + org.businessStart, org.timezone);
}

// Only identifiers come from the event. Never trust a queued snapshot for eligibility.
export async function state(tx: Tx, event: OutboxEvent, trigger: string) {
  const { organizationId } = event;
  let id = event.aggregateId;
  if (event.eventType === "conversation.inquiry" && trigger === "inquiry.received") {
    const payload = z
      .strictObject({ leadId: z.uuid(), consentToContact: z.number(), marketingOptIn: z.number() })
      .safeParse(event.payload);
    if (!payload.success) return;
    id = payload.data.leadId;
  }
  const facts: Record<string, Record<string, unknown>> = {};
  let owner: string | null = null,
    leadId: string | undefined,
    dealId: string | undefined,
    conversationId: string | undefined,
    quoteId: string | undefined;
  let eligible = true;
  const now = new Date();
  if (trigger.startsWith("lead.") || trigger === "inquiry.received") {
    const lead = await tx.lead.findFirst({ where: { id } });
    if (!lead) return;
    leadId = id;
    owner = lead.ownerId;
    const response = await tx.task.findFirst({
      where: { leadId: id, occurrenceKey: "respond:" + id, status: "OPEN" },
    });
    const overdue = Boolean(response?.dueAt && response.dueAt <= now);
    facts.lead = { status: lead.status.toLowerCase(), owner_id: owner, overdue };
    if (trigger === "lead.untouched")
      eligible =
        overdue &&
        lead.status === "NEW" &&
        !(await tx.activity.findFirst({
          where: { leadId: id, type: { in: ["CALL", "MEETING", "EMAIL", "MESSAGE"] } },
        }));
  } else if (trigger.startsWith("quote.")) {
    const quote = await tx.quotation.findFirst({ where: { id } });
    if (!quote) return;
    quoteId = id;
    dealId = quote.dealId;
    const version = await tx.quotationVersion.findFirst({
      where: { quotationId: id, versionNumber: quote.currentVersionNumber },
    });
    if (!version) return;
    const deal = await tx.deal.findFirst({ where: { id: dealId } });
    const since = version.sentAt;
    // No quotation-specific reply FK yet. Suppress conservatively on inbound contact
    // messages, linked message activities or a missing contact.
    const replied =
      !since ||
      !deal?.contactId ||
      !!(await tx.message.findFirst({
        where: {
          direction: "INBOUND",
          createdAt: { gte: since },
          conversation: { organizationId, contactId: deal.contactId },
        },
        select: { id: true },
      })) ||
      !!(await tx.activity.findFirst({
        where: { dealId, type: "MESSAGE", occurredAt: { gte: since } },
      }));
    facts.quote = {
      response_received: replied,
      status: quote.status.toLowerCase(),
      revised: quote.currentVersionNumber > 1,
    };
    if (trigger === "quote.follow_up_due")
      eligible =
        !!since &&
        since <= event.createdAt &&
        version.status === "SENT" &&
        quote.status === "SENT" &&
        !replied &&
        deal?.outcome === "OPEN";
  } else if (trigger === "deal.won") dealId = id;
  else if (trigger === "membership.deactivated") {
    const member = await tx.membership.findFirst({ where: { id, status: "DEACTIVATED" } });
    if (!member) return;
    owner = id;
    facts.membership = { deactivated: true };
  } else if (trigger === "message.received" || trigger === "conversation.inquiry") {
    const conversation = await tx.conversation.findFirst({ where: { id } });
    if (!conversation) return;
    conversationId = id;
    owner = conversation.assignedUserId;
    facts.conversation = { assigned: !!owner, status: conversation.status.toLowerCase() };
  } else if (trigger === "contract.nearing_expiry") {
    const c = await tx.contract.findFirst({ where: { id, status: "ACTIVE" } });
    if (!c?.expiryDate) return;
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    });
    const day = localDate(now, org.timezone),
      expires = c.expiryDate.toISOString().slice(0, 10);
    eligible = day <= expires && expires <= addDays(day, c.renewalNoticeDays);
    facts.contract = { due: eligible };
    dealId = c.dealId;
  } else if (trigger === "payment.verified") {
    const payment = await tx.payment.findFirst({
      where: { id, status: "SUCCEEDED", invoiceId: { not: null } },
    });
    if (!payment) return;
    facts.payment = { verified: true };
  } else if (trigger === "integration.auth_failed") {
    const integration = await tx.integration.findFirst({
      where: { id, status: { in: ["DISCONNECTED", "REVOKED", "DEGRADED"] } },
    });
    if (!integration) return;
    facts.integration = { disconnected: true };
  } else if (trigger !== "schedule.month_end") return;
  if (dealId) {
    const deal = await tx.deal.findFirst({ where: { id: dealId } });
    if (!deal) return;
    owner = deal.ownerId;
    if (trigger === "deal.won" && deal.outcome !== "WON") return;
    const accepted =
      trigger === "deal.won" ? await billingVersion(tx, organizationId, deal.id) : null;
    facts.deal = {
      status: deal.outcome.toLowerCase(),
      owner_id: owner,
      billable:
        !!accepted && accepted.currency === deal.currency && accepted.total.equals(deal.value),
    };
  }
  if (eligible) return { facts, owner, leadId, dealId, conversationId, quoteId };
}
export async function billingVersion(tx: Tx, organizationId: string, dealId: string) {
  const q = await tx.quotation.findFirst({
    where: { dealId, status: "ACCEPTED" },
    orderBy: { updatedAt: "desc" },
  });
  if (!q) return null;
  return tx.quotationVersion.findFirst({
    where: {
      organizationId,
      quotationId: q.id,
      versionNumber: q.currentVersionNumber,
      status: "ACCEPTED",
      approvedAt: { not: null },
      total: { gt: 0 },
    },
  });
}
