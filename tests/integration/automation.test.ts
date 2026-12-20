import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { tenantDb, rawDb } from "@/server/db";
import { templates } from "@/server/modules/automation/rules";
import { dispatch, executeJob, type job } from "@/worker/engine";
import { testDatabase } from "./database";
import type { z } from "zod";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
it("isolates events, suppresses a delayed reminder after a reply, deduplicates and stops cascades", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  const organizationId = randomUUID(),
    other = randomUUID(),
    userId = randomUUID(),
    ids = { in: [organizationId, other] },
    where = { organizationId: ids };
  // rawDb only bootstraps and cleans up these disposable test tenants.
  const root = rawDb(),
    db = tenantDb(organizationId);
  try {
    await root.organization.createMany({
      data: ids.in.map((id) => ({ id, name: "Test", slug: "test-" + id })),
    });
    await root.user.create({
      data: {
        id: userId,
        email: userId + "@example.org",
        displayName: "Test",
        authProviderId: userId,
      },
    });
    const { id: ownerId } = await db.membership.create({
      data: { organizationId, userId, status: "ACTIVE" },
    });
    const { id: contactId } = await db.contact.create({
      data: { organizationId, firstName: "Test" },
    });
    const { id: pipelineId } = await db.pipeline.create({ data: { organizationId, name: "Test" } });
    const { id: stageId } = await db.pipelineStage.create({
      data: { organizationId, pipelineId, name: "Open", sortOrder: 1, stageType: "OPEN" },
    });
    const { id: dealId } = await db.deal.create({
      data: {
        organizationId,
        ownerId,
        contactId,
        pipelineId,
        stageId,
        title: "Test",
        currency: "LKR",
      },
    });
    const { id: quotationId } = await db.quotation.create({
      data: { organizationId, dealId, quoteNumber: "Q-2026-0001", status: "SENT" },
    });
    await db.quotationVersion.create({
      data: {
        organizationId,
        quotationId,
        versionNumber: 1,
        status: "SENT",
        sentAt: new Date("2020-01-01"),
        currency: "LKR",
        subtotal: 1,
        taxTotal: 0,
        discountTotal: 0,
        total: 1,
        validUntil: new Date("2030-01-01"),
        contentHash: "a".repeat(64),
        createdById: ownerId,
      },
    });
    const rule = templates.find((t) => t.trigger === "quote.follow_up_due")!;
    await db.automationRule.create({ data: { ...rule, organizationId, enabled: true } });
    const event = async (depth: number) => {
      const e = await db.outboxEvent.create({
        data: {
          organizationId,
          aggregateId: quotationId,
          aggregateType: "quote",
          eventType: "quote.sent",
          depth,
          payload: {},
          correlationId: randomUUID(),
        },
      });
      const jobs: z.infer<typeof job>[] = [];
      await dispatch({ org: organizationId, eventId: e.id }, async (j, delay) => {
        expect(delay).toBeGreaterThan(0);
        jobs.push(j);
      });
      return jobs;
    };
    expect(await event(3)).toHaveLength(0);
    const [first] = await event(2);
    expect(first).toBeDefined();
    await executeJob({ ...first, org: other });
    expect(await db.task.count()).toBe(0);
    await executeJob(first);
    await executeJob(first);
    expect(await db.task.count()).toBe(1);
    expect(await db.outboxEvent.count({ where: { depth: 3, eventType: "task.created" } })).toBe(1);
    const [withoutOwner] = await event(0);
    await db.deal.update({ where: { id: dealId }, data: { ownerId: null } });
    await executeJob(withoutOwner);
    expect(
      await db.automationRun.count({
        where: { status: "NEEDS_REVIEW", errorCode: "NO_RECIPIENT" },
      }),
    ).toBe(1);
    await db.deal.update({ where: { id: dealId }, data: { ownerId } });
    const [second] = await event(0);
    await db.activity.create({
      data: { organizationId, dealId, type: "MESSAGE", summary: "Reply" },
    });
    await executeJob(second);
    expect(await db.task.count()).toBe(1);
    expect(await db.automationRun.count({ where: { status: "SKIPPED" } })).toBe(1);
    const [stale] = await event(0);
    await db.automationRule.updateMany({ data: { enabled: false, version: { increment: 1 } } });
    await executeJob(stale);
    expect(await db.automationRun.count()).toBe(3);
  } finally {
    try {
      await root.$transaction(
        async (tx) => {
          await tx.automationRun.deleteMany({ where });
          await tx.automationRule.deleteMany({ where });
          await tx.task.deleteMany({ where });
          await tx.activity.deleteMany({ where });
          await tx.quotationVersion.deleteMany({ where });
          await tx.quotation.deleteMany({ where });
          await tx.deal.deleteMany({ where });
          await tx.pipelineStage.deleteMany({ where });
          await tx.pipeline.deleteMany({ where });
          await tx.contact.deleteMany({ where });
          await tx.membership.deleteMany({ where });
          await tx.auditLog.deleteMany({ where });
          await tx.outboxEvent.deleteMany({ where });
          await tx.organization.deleteMany({ where: { id: ids } });
          await tx.user.deleteMany({ where: { id: userId } });
        },
        { maxWait: 15000, timeout: 30000 },
      );
    } finally {
      await root.$disconnect();
      vi.unstubAllEnvs();
    }
  }
}, 120000);
