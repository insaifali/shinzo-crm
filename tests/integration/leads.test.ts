import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { rawDb, tenantDb } from "@/server/db";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { change, configure, create, list } from "@/server/modules/leads/service";
import { POST } from "@/app/api/v1/forms/[formKey]/route";
import { testDatabase } from "./database";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
it("routes concurrent inquiries once, reuses a thread and converts only after human review", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  const organizationId = randomUUID(),
    other = randomUUID(),
    users = [randomUUID(), randomUUID()],
    members = [randomUUID(), randomUUID()];
  const ctx = {
    organizationId,
    userId: users[0]!,
    membershipId: members[0]!,
    teamId: null,
    isPlatformAdmin: false,
    grants: mergeGrants(DEFAULT_ROLES.find((r) => r.key === "admin")!.grants),
  };
  // rawDb: bootstrap and remove only the two temporary test companies and users.
  const root = rawDb();
  const db = tenantDb(organizationId);
  const ids = { in: [organizationId, other] };
  const where = { organizationId: ids };
  try {
    await root.organization.createMany({
      data: ids.in.map((id) => ({ id, slug: "test-" + id, name: "Lead test" })),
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
    const role = await db.role.create({ data: { organizationId, key: "sales", name: "Sales" } });
    await db.rolePermission.create({
      data: { roleId: role.id, capability: "leads.write", scope: "assigned" },
    });
    await db.membershipRole.createMany({
      data: members.map((membershipId) => ({ membershipId, roleId: role.id })),
    });
    await db.leadSource.create({ data: { organizationId, key: "website", name: "Website" } });
    const pipeline = await db.pipeline.create({
      data: { organizationId, name: "Sales", isDefault: true },
    });
    const stage = await db.pipelineStage.create({
      data: { organizationId, pipelineId: pipeline.id, name: "Start", sortOrder: 1 },
    });
    const origin = "https://example.org";
    await db.organizationSetting.create({
      data: { organizationId, key: "form.allowed_origins", value: origin },
    });
    await configure(ctx, {
      op: "rule",
      name: "All",
      priority: 1,
      requestId: randomUUID(),
      strategy: "ROUND_ROBIN",
      serviceInterest: undefined,
    });
    await configure(ctx, { op: "form", previous: null });
    const key = (await db.integration.findFirstOrThrow()).webhookKey;
    const send = (email: string, extra = {}, site = origin) =>
      POST(
        new Request("https://crm.example.org/api/v1/forms/" + key, {
          method: "POST",
          headers: { origin: site, "content-type": "application/json" },
          body: JSON.stringify({
            name: "Sample",
            email,
            message: "Hello",
            consentToContact: true,
            ...extra,
          }),
        }),
      );
    const email = "sample@example.org";
    expect((await send(email, { organizationId: other })).status).toBe(422);
    expect((await send(email, {}, "https://elsewhere.org")).status).toBe(403);
    expect((await send(email, { website: "bot" })).status).toBe(200);
    expect(await db.lead.count()).toBe(0);
    const responses = await Promise.all([send(email), send("second@example.org")]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const leads = await db.lead.findMany();
    expect(leads.map((l) => l.ownerId).sort()).toEqual([...members].sort());
    const html = await POST(
      new Request("https://crm.example.org/api/v1/forms/" + key, {
        method: "POST",
        headers: { origin, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          name: "Example",
          email: email.toUpperCase(),
          message: "Follow up",
          consentToContact: "true",
          website: "",
          phone: "",
        }),
      }),
    );
    expect(html.status).toBe(200);
    expect(await html.text()).not.toContain(email);
    expect(await db.contact.count()).toBe(2);
    expect(await db.lead.count()).toBe(2);
    expect(await db.conversation.count()).toBe(2);
    expect(await db.message.count()).toBe(3);
    expect(await db.consentPreference.count()).toBe(4);
    expect(await tenantDb(other).lead.count()).toBe(0);
    const lead = leads[0]!;
    expect(
      await db.task.count({
        where: { leadId: lead.id, assigneeId: lead.ownerId, title: "Respond to inquiry" },
      }),
    ).toBe(1);
    await expect(change(ctx, lead.id, { op: "convert", version: 1 })).rejects.toMatchObject({
      status: 422,
    });
    await change(ctx, lead.id, { op: "qualify", version: 1, notes: "Confirmed" });
    const convert = () => change(ctx, lead.id, { op: "convert", version: 2 });
    const [first, next] = await Promise.all([convert(), convert()]);
    expect(first.dealId).toBeTruthy();
    expect(first.dealId).toBe(next.dealId);
    expect(await db.deal.count({ where: { stageId: stage.id } })).toBe(1);
    const second = leads[1]!;
    await change(ctx, second.id, { op: "assign", version: 1, ownerId: lead.ownerId! });
    expect(await db.task.findFirst({ where: { leadId: second.id } })).toMatchObject({
      assigneeId: lead.ownerId,
    });
    expect(
      await db.auditLog.count({ where: { action: "lead.assigned", targetId: second.id } }),
    ).toBe(1);
    await change(ctx, second.id, { op: "disqualify", version: 2, reason: "Outside service area" });
    await db.routingRule.updateMany({ data: { enabled: false } });
    const unowned = await db.contact.create({ data: { organizationId, firstName: "New" } });
    const manual = {
      requestId: randomUUID(),
      lead: {
        contactId: unowned.id,
        sourceKey: "website",
        priority: "NORMAL" as const,
        serviceInterest: undefined,
        campaign: undefined,
      },
    };
    expect(await create(ctx, manual)).toBe(await create(ctx, manual));
    expect(await list(ctx, { page: 1, q: "" }, true)).toMatchObject([
      { id: manual.requestId, owner: null },
    ]);
    await configure(ctx, { op: "form", previous: key });
    expect((await send(email)).status).toBe(404);
  } finally {
    try {
      await root.$transaction(
        async (tx) => {
          await tx.message.deleteMany({ where });
          await tx.conversation.deleteMany({ where });
          await tx.task.deleteMany({ where });
          await tx.deal.deleteMany({ where });
          await tx.pipelineStage.deleteMany({ where });
          await tx.pipeline.deleteMany({ where });
          await tx.lead.deleteMany({ where });
          await tx.routingRule.deleteMany({ where });
          await tx.leadSource.deleteMany({ where });
          await tx.integration.deleteMany({ where });
          await tx.contact.deleteMany({ where });
          await tx.membership.deleteMany({ where });
          await tx.role.deleteMany({ where });
          await tx.organizationSetting.deleteMany({ where });
          await tx.auditLog.deleteMany({ where });
          await tx.outboxEvent.deleteMany({ where });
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
}, 180000);
