import "server-only";
import type { z } from "zod";
import { tenantDb } from "@/server/db";
import { canAccessRecord, type Capability } from "@/core/permissions";
import { notFound } from "@/server/errors";
import type { pipelineQuery } from "@/lib/validation/pipeline";
import { ownership, scope, type Ctx } from "../contacts/access";
export async function pipeline(ctx: Ctx, id?: string) {
  const org = ctx.organizationId;
  const all = await tenantDb(org).pipeline.findMany({
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    include: { stages: { where: { organizationId: org }, orderBy: { sortOrder: "asc" } } },
  });
  const current = id ? all.find((p) => p.id === id) : all[0];
  if (!current) throw notFound();
  return { current, all };
}
export async function deals(
  ctx: Ctx,
  query: z.infer<typeof pipelineQuery>,
  pipelineId?: string,
  id?: string,
) {
  const organizationId = ctx.organizationId;
  const db = tenantDb(organizationId);
  const search = { contains: query.q, mode: "insensitive" as const };
  const [org, rows] = await Promise.all([
    db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true, defaultCurrency: true },
    }),
    db.deal.findMany({
      where: {
        id,
        pipelineId,
        stageId: query.stage || undefined,
        outcome: query.outcome || undefined,
        stage: { organizationId },
        pipeline: { organizationId },
        AND: [
          scope(ctx, "deals.read"),
          query.mine ? { ownerId: ctx.membershipId } : {},
          query.q
            ? {
                OR: [
                  { title: search },
                  { contact: { organizationId, firstName: search } },
                  { contact: { organizationId, lastName: search } },
                  { company: { organizationId, name: search } },
                ],
              }
            : {},
        ],
      },
      include: {
        ...ownership,
        contact: { select: { organizationId: true, firstName: true, lastName: true } },
        company: { select: { organizationId: true, name: true } },
        activities: {
          where: { organizationId },
          orderBy: { occurredAt: "desc" },
          take: 3,
          select: { id: true, occurredAt: true, summary: true },
        },
        tasks: {
          where: {
            organizationId,
            status: "OPEN",
            ...(ctx.grants.get("tasks.read") === "organization"
              ? {}
              : { assigneeId: ctx.membershipId }),
          },
          orderBy: { dueAt: "asc" },
          take: 3,
          select: { id: true, title: true, dueAt: true },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    }),
  ]);
  const now = Date.now();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: org.timezone }).format(now);
  return {
    currency: org.defaultCurrency,
    items: rows.map((d) => {
      const allowed = (cap: Capability) =>
        canAccessRecord(ctx.grants, cap, ctx, {
          ownerId: d.ownerId,
          ownerTeamId: d.owner?.teamId ?? null,
        });
      const date = d.expectedClose?.toISOString().slice(0, 10);
      const days = Math.floor(
        (now - Math.max(d.updatedAt.getTime(), d.activities[0]?.occurredAt.getTime() ?? 0)) /
          86400000,
      );
      const tasks = ctx.grants.has("tasks.read") ? d.tasks : [];
      return {
        id: d.id,
        title: d.title,
        stageId: d.stageId,
        pipelineId: d.pipelineId,
        version: d.version,
        value: d.value.toString(),
        currency: d.currency,
        outcome: d.outcome,
        owner: d.owner?.user.displayName ?? "Unassigned",
        date,
        contact:
          d.contact?.organizationId === organizationId
            ? [d.contact.firstName, d.contact.lastName].filter(Boolean).join(" ")
            : undefined,
        company: d.company?.organizationId === organizationId ? d.company.name : undefined,
        move: allowed("deals.write"),
        close: allowed("deals.close"),
        reopen: allowed("deals.reopen"),
        days,
        overdue:
          d.outcome === "OPEN" &&
          Boolean((date && date < today) || tasks.some((t) => t.dueAt && t.dueAt.getTime() < now)),
        activities: d.activities.map((a) => ({
          id: a.id,
          text: a.summary,
          date: a.occurredAt.toISOString().slice(0, 10),
        })),
        tasks: tasks.map((t) => ({
          id: t.id,
          text: t.title,
          date: t.dueAt?.toISOString().slice(0, 10),
        })),
        explanation: id ? (d.wonEvidence ?? d.lossReason) : null,
      };
    }),
  };
}
export type Item = Awaited<ReturnType<typeof deals>>["items"][number];
export type Stage = Awaited<ReturnType<typeof pipeline>>["current"]["stages"][number];
