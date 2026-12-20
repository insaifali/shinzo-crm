import "server-only";
import { requireCapability, requireRecordAccess } from "@/server/auth/context";
import { tenantDb } from "@/server/db";
import { notFound, conflict, invalid } from "@/server/errors";
import { canAccessRecord, type Capability } from "@/core/permissions";
import { createNoteSchema, createTaskSchema } from "@/lib/validation/task";
import type { Target, Work } from "@/lib/validation/work";
import { guard, ownership, type Ctx, type Tx } from "../contacts/access";
import { linked, recordWork, changed } from "./events";
import { deadline } from "./time";
export const paths = { contact: "contacts", lead: "leads", deal: "deals" } as const;
export const read = { contact: "contacts.read", lead: "leads.read", deal: "deals.read" } as const;
export const write = {
  contact: "contacts.write",
  lead: "leads.write",
  deal: "deals.write",
} as const;

export function taskScope(ctx: Ctx, cap: "tasks.read" | "tasks.write") {
  requireCapability(ctx, cap);
  const grant = ctx.grants.get(cap);
  if (grant === "organization") return {};
  const self = { assigneeId: ctx.membershipId };
  return grant === "team" && ctx.teamId
    ? { OR: [self, { assignee: { teamId: ctx.teamId, organizationId: ctx.organizationId } }] }
    : self;
}
export function canManage(
  ctx: Ctx,
  t: { assigneeId: string | null; assignee: { teamId: string | null } | null },
) {
  return canAccessRecord(ctx.grants, "tasks.write", ctx, {
    ownerId: t.assigneeId,
    ownerTeamId: t.assignee?.teamId ?? null,
  });
}
export async function access(
  tx: Tx,
  ctx: Ctx,
  target: Target,
  id: string,
  cap: Capability = read[target],
) {
  requireCapability(ctx, cap);
  const row =
    target === "contact"
      ? await tx.contact.findFirst({
          where: { id, archivedAt: null, mergedIntoId: null },
          select: { ownerId: true, ...ownership },
        })
      : target === "lead"
        ? await tx.lead.findFirst({ where: { id }, select: { ownerId: true, ...ownership } })
        : await tx.deal.findFirst({ where: { id }, select: { ownerId: true, ...ownership } });
  guard(ctx, row, read[target]);
  guard(ctx, row, cap);
  return row!;
}
export async function execute(ctx: Ctx, input: Work) {
  const organizationId = ctx.organizationId;
  if (input.op !== "log") {
    requireCapability(ctx, "tasks.read");
    requireCapability(ctx, "tasks.write");
  }
  return tenantDb(organizationId).$transaction(
    async (tx) => {
      if (input.op === "log" || input.op === "create") {
        const { target, recordId, requestId: id } = input;
        await access(tx, ctx, target, recordId, input.op === "log" ? write[target] : read[target]);
        const link = linked(target, recordId);
        if (input.op === "log") {
          const { summary } = createNoteSchema.parse({ ...link, summary: input.summary });
          await tx.activity.create({
            data: {
              id,
              organizationId,
              actorId: ctx.membershipId,
              type: input.type,
              summary,
              ...link,
            },
          });
          await recordWork(tx, organizationId, ctx.membershipId, "activity.logged", id, {
            target,
            recordId,
            type: input.type,
          });
        } else {
          const { assigneeId, title, description, priority } = input;
          const member = await tx.membership.findFirst({
            where: { id: assigneeId, status: "ACTIVE", user: { status: "ACTIVE" } },
            select: { teamId: true },
          });
          if (!member) throw notFound();
          requireRecordAccess(ctx, "tasks.write", {
            ownerId: assigneeId,
            ownerTeamId: member.teamId,
          });
          const org = await tx.organization.findUniqueOrThrow({
            where: { id: organizationId },
            select: { timezone: true },
          });
          const dueAt = deadline(input.due, org.timezone);
          const data = createTaskSchema.safeParse({
            ...link,
            assigneeId,
            title,
            description,
            priority,
            dueAt: dueAt.toISOString(),
          });
          if (!data.success) throw invalid("TASK", "Check the task fields and deadline.");
          await tx.task.create({
            data: { ...data.data, id, organizationId, createdById: ctx.membershipId },
          });
          await recordWork(tx, organizationId, ctx.membershipId, "task.created", id, {
            target,
            recordId,
          });
        }
        return;
      }
      const { id } = input;
      const task = await tx.task.findFirst({
        where: { id },
        include: { assignee: { select: { teamId: true } } },
      });
      if (!task || task.occurrenceKey?.startsWith("identity:")) throw notFound();
      const owner = { ownerId: task.assigneeId, ownerTeamId: task.assignee?.teamId ?? null };
      requireRecordAccess(ctx, "tasks.read", owner);
      requireRecordAccess(ctx, "tasks.write", owner);
      const done = input.op === "complete";
      const status = done ? "DONE" : "CANCELLED";
      if (task.status === status) return;
      const result = await tx.task.updateMany({
        where: { id, status: "OPEN", assigneeId: task.assigneeId, updatedAt: task.updatedAt },
        data: { status, completedAt: done ? new Date() : null },
      });
      if (!result.count) throw conflict();
      await recordWork(
        tx,
        organizationId,
        ctx.membershipId,
        done ? "task.completed" : "task.cancelled",
        id,
      );
      const summary = done ? "Linked task completed" : "Linked task cancelled";
      if (task.dealId) await changed(tx, ctx, "deal", task.dealId, summary);
      else if (task.leadId) await changed(tx, ctx, "lead", task.leadId, summary);
      else if (task.contactId) await changed(tx, ctx, "contact", task.contactId, summary);
    },
    { maxWait: 15000, timeout: 30000 },
  );
}
export async function timeline(ctx: Ctx, target: Target, id: string, page: number) {
  const tx = tenantDb(ctx.organizationId);
  const record = await access(tx, ctx, target, id);
  const writable = canAccessRecord(ctx.grants, write[target], ctx, {
    ownerId: record.ownerId,
    ownerTeamId: record.owner?.teamId ?? null,
  });
  const activities = await tx.activity.findMany({
    where: linked(target, id),
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 10,
    take: 11,
    select: {
      id: true,
      summary: true,
      type: true,
      occurredAt: true,
      actorType: true,
      actor: { select: { user: { select: { displayName: true } } } },
    },
  });
  return { activities, writable };
}
