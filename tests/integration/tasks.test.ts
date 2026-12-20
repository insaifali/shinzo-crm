import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { tenantDb, rawDb } from "@/server/db";
import { automaticTask } from "@/server/modules/tasks/events";
import { execute, taskScope, timeline } from "@/server/modules/tasks/service";
import { workCommand } from "@/lib/validation/work";
import { testDatabase } from "./database";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
it("deduplicates automated work and restricts task and timeline access", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  const organizationId = randomUUID(),
    other = randomUUID(),
    users = [randomUUID(), randomUUID()],
    members = [randomUUID(), randomUUID()];
  const grants = (key: string) => mergeGrants(DEFAULT_ROLES.find((r) => r.key === key)!.grants);
  const ctx = {
    organizationId,
    userId: users[0]!,
    membershipId: members[0]!,
    teamId: null,
    isPlatformAdmin: false,
    grants: grants("admin"),
  };
  const sales = { ...ctx, userId: users[1]!, membershipId: members[1]!, grants: grants("sales") };
  // rawDb: bootstrap and clean up only this test's temporary accounts.
  const root = rawDb(),
    db = tenantDb(organizationId);
  const ids = { in: [organizationId, other] },
    where = { organizationId: ids };
  try {
    await root.organization.createMany({
      data: ids.in.map((id) => ({
        id,
        name: "Task test",
        slug: "test-" + id,
        timezone: "Asia/Colombo",
      })),
    });
    await root.user.createMany({
      data: users.map((id) => ({
        id,
        authProviderId: id,
        email: id + "@example.org",
        displayName: "Test",
      })),
    });
    await db.membership.createMany({
      data: members.map((id, i) => ({
        id,
        organizationId,
        userId: users[i]!,
        status: "ACTIVE" as const,
      })),
    });
    const { id: recordId } = await db.contact.create({
      data: { organizationId, firstName: "Sample", ownerId: ctx.membershipId },
    });
    const automatic = () =>
      db.$transaction(
        (tx) =>
          automaticTask(tx, organizationId, {
            title: "Review",
            assigneeId: ctx.membershipId,
            contactId: recordId,
            occurrenceKey: "review:" + recordId,
          }),
        { maxWait: 15000, timeout: 30000 },
      );
    expect((await Promise.all([automatic(), automatic()])).sort()).toEqual([false, true]);
    expect(await db.task.count()).toBe(1);
    expect(await db.outboxEvent.count({ where: { eventType: "task.created" } })).toBe(1);
    const { id } = await db.task.findFirstOrThrow();
    expect(await db.task.count({ where: taskScope(sales, "tasks.read") })).toBe(0);
    for (const op of ["complete", "cancel"] as const)
      await expect(execute(sales, { op, id })).rejects.toMatchObject({ status: 404 });
    await expect(
      execute({ ...ctx, organizationId: other }, { op: "complete", id }),
    ).rejects.toMatchObject({ status: 404 });
    await execute(ctx, { op: "complete", id });
    expect(await db.task.findUnique({ where: { id } })).toMatchObject({
      status: "DONE",
      completedAt: expect.any(Date),
    });
    await expect(execute(ctx, { op: "cancel", id })).rejects.toMatchObject({ status: 409 });
    const manualId = randomUUID();
    await execute(
      ctx,
      workCommand.parse({
        op: "create",
        target: "contact",
        recordId,
        requestId: manualId,
        title: "Call back",
        due: "2026-12-23T10:00",
        priority: "HIGH",
        assigneeId: ctx.membershipId,
      }),
    );
    expect(await db.task.findUnique({ where: { id: manualId } })).toMatchObject({
      dueAt: new Date("2026-12-23T04:30Z"),
      priority: "HIGH",
    });
    await execute(ctx, { op: "cancel", id: manualId });
    const summary = "<script>alert(1)</script>";
    const note = workCommand.parse({
      op: "log",
      target: "contact",
      recordId,
      requestId: randomUUID(),
      type: "NOTE",
      summary,
    });
    await expect(execute(sales, note)).rejects.toMatchObject({ status: 404 });
    await execute(ctx, note);
    await db.activity.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        organizationId,
        contactId: recordId,
        type: "CALL" as const,
        summary: "Old " + i,
        occurredAt: new Date(1000 * i),
      })),
    });
    const first = await timeline(ctx, "contact", recordId, 1);
    expect(first.activities).toHaveLength(11);
    expect(first.activities[0]?.summary).toBe(summary);
    expect((await timeline(ctx, "contact", recordId, 2)).activities).toHaveLength(3);
    await expect(timeline(sales, "contact", recordId, 1)).rejects.toMatchObject({ status: 404 });
  } finally {
    try {
      await root.$transaction(
        async (tx) => {
          await tx.activity.deleteMany({ where });
          await tx.task.deleteMany({ where });
          await tx.contact.deleteMany({ where });
          await tx.membership.deleteMany({ where });
          await tx.outboxEvent.deleteMany({ where });
          await tx.auditLog.deleteMany({ where });
          await tx.organization.deleteMany({ where: { id: ids } });
          await tx.user.deleteMany({ where: { id: { in: users } } });
        },
        { maxWait: 15000, timeout: 30000 },
      );
    } finally {
      await root.$disconnect();
      vi.unstubAllEnvs();
    }
  }
}, 120000);
