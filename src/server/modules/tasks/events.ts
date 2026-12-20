import "server-only";
import { randomUUID } from "node:crypto";
import { occurrence, type Target } from "@/lib/validation/work";
import type { Tx, Ctx } from "../contacts/access";
import { responseDue } from "./time";
import { getSettingDef } from "@/core/settings-registry";

export function linked(target: Target, id: string) {
  return target === "contact"
    ? { contactId: id }
    : target === "deal"
      ? { dealId: id }
      : { leadId: id };
}
export async function recordWork(
  tx: Tx,
  org: string,
  actorId: string | null,
  action: string,
  id: string,
  metadata: Record<string, string> = {},
) {
  const correlationId = randomUUID(),
    targetType = action.split(".")[0]!;
  await tx.auditLog.create({
    data: {
      organizationId: org,
      actorId,
      actorType: actorId ? "USER" : "AUTOMATION",
      action,
      targetId: id,
      targetType,
      correlationId,
      metadata,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId: org,
      aggregateType: targetType,
      aggregateId: id,
      eventType: action,
      payload: metadata,
      correlationId,
    },
  });
}
export async function changed(
  tx: Tx,
  ctx: Ctx,
  target: Target,
  id: string,
  summary: string,
  type: "STAGE_CHANGE" | "STATUS_CHANGE" = "STATUS_CHANGE",
) {
  await tx.activity.create({
    data: {
      organizationId: ctx.organizationId,
      actorId: ctx.membershipId,
      ...linked(target, id),
      type,
      summary,
    },
  });
}
type Automatic = {
  title: string;
  description?: string;
  occurrenceKey: string;
  assigneeId?: string | null;
  createdById?: string;
  dueAt?: Date;
  priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  contactId?: string;
  leadId?: string;
  dealId?: string;
};
// Called inside the originating transaction with validated, tenant-scoped record IDs.
export async function automaticTask(tx: Tx, org: string, input: Automatic) {
  const occurrenceKey = occurrence.parse(input.occurrenceKey);
  const id = randomUUID();
  const created = await tx.task.createMany({
    data: [{ ...input, id, organizationId: org, source: "AUTOMATION", occurrenceKey }],
    skipDuplicates: true,
  });
  if (created.count) await recordWork(tx, org, null, "task.created", id, { source: "AUTOMATION" });
  return created.count === 1;
}
export async function firstResponse(tx: Tx, org: string, now: Date) {
  const company = await tx.organization.findUniqueOrThrow({
    where: { id: org },
    select: { timezone: true, workingDays: true, businessStart: true, businessEnd: true },
  });
  const holidays = await tx.holiday.findMany({
    where: { organizationId: org },
    select: { date: true },
  });
  const key = "automation.lead_response_hours";
  const saved = await tx.organizationSetting.findFirst({
    where: { organizationId: org, key },
    select: { value: true },
  });
  return responseDue(now, Number(saved?.value ?? getSettingDef(key)?.defaultValue), {
    ...company,
    holidays: holidays.map((h) => h.date.toISOString().slice(0, 10)),
  });
}
