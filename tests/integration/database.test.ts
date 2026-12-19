import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { rawDb, tenantDb } from "@/server/db";
import { testDatabase } from "./database";

vi.mock("server-only", () => ({}));

const a = randomUUID();
const b = randomUUID();
const alice = randomUUID();
const bob = randomUUID();
let created = false;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  // Bootstrap the two test organizations before tenant-scoped queries are possible.
  const db = rawDb();
  await db.organization.createMany({
    data: [a, b].map((id) => ({ id, slug: "test-" + id, name: "Integration test" })),
  });
  created = true;
  for (const [organizationId, id] of [
    [a, alice],
    [b, bob],
  ] as const) {
    await tenantDb(organizationId).contact.create({
      data: { organizationId, id, firstName: "Sample" },
    });
  }
});

afterAll(async () => {
  // Never initialize a client if the URL guard failed.
  if (!created) return;
  // Only the test bootstrap client owns these two temporary organizations.
  const db = rawDb();
  try {
    for (const id of [a, b]) {
      const scoped = tenantDb(id);
      await scoped.$transaction([
        scoped.payment.deleteMany({ where: { organizationId: id } }),
        scoped.webhookEvent.deleteMany({ where: { organizationId: id } }),
        scoped.integration.deleteMany({ where: { organizationId: id } }),
        scoped.deal.deleteMany({ where: { organizationId: id } }),
        scoped.pipelineStage.deleteMany({ where: { organizationId: id } }),
        scoped.pipeline.deleteMany({ where: { organizationId: id } }),
        scoped.lead.deleteMany({ where: { organizationId: id } }),
        scoped.leadSource.deleteMany({ where: { organizationId: id } }),
        scoped.contact.deleteMany({ where: { organizationId: id } }),
      ]);
    }
    await db.organization.deleteMany({ where: { id: { in: [a, b] } } });
  } finally {
    await db.$disconnect();
    vi.unstubAllEnvs();
  }
});

it("limits lists and by-id reads to the active organization", async () => {
  const contacts = tenantDb(a).contact;
  expect(await contacts.findMany({ select: { id: true } })).toEqual([{ id: alice }]);
  expect(await contacts.findUnique({ where: { id: bob } })).toBeNull();
});

it("cannot update or delete another organization's contact", async () => {
  const contacts = tenantDb(a).contact;
  await expect(
    contacts.update({ where: { id: bob }, data: { firstName: "Changed" } }),
  ).rejects.toMatchObject({ code: "P2025" });
  await expect(contacts.delete({ where: { id: bob } })).rejects.toMatchObject({ code: "P2025" });
  expect(await tenantDb(b).contact.findUnique({ where: { id: bob } })).toMatchObject({
    firstName: "Sample",
  });
});

it("rejects a stale edit without overwriting the newer version", async () => {
  const contacts = tenantDb(a).contact;
  const { version } = await contacts.findUniqueOrThrow({ where: { id: alice } });
  const save = (firstName: string) =>
    contacts.update({
      where: { id: alice, version },
      data: { firstName, version: { increment: 1 } },
    });
  await save("New");
  await expect(save("Stale")).rejects.toMatchObject({ code: "P2025" });
  expect(await contacts.findUnique({ where: { id: alice } })).toMatchObject({
    version: version + 1,
    firstName: "New",
  });
});

it("converts a lead to a deal only once", async () => {
  const db = tenantDb(a);
  const source = await db.leadSource.create({
    data: { organizationId: a, key: "test", name: "Test" },
  });
  const lead = await db.lead.create({
    data: { organizationId: a, sourceId: source.id, contactId: alice },
  });
  const pipeline = await db.pipeline.create({ data: { organizationId: a, name: "Test" } });
  const stage = await db.pipelineStage.create({
    data: { organizationId: a, pipelineId: pipeline.id, name: "Open", sortOrder: 1 },
  });
  const data = {
    organizationId: a,
    pipelineId: pipeline.id,
    stageId: stage.id,
    leadId: lead.id,
    title: "Sample",
    currency: "LKR",
  };
  await db.deal.create({ data });
  await expect(db.deal.create({ data })).rejects.toMatchObject({ code: "P2002" });
});

it("rejects a repeated webhook event for the same integration", async () => {
  const db = tenantDb(a);
  const integration = await db.integration.create({
    data: {
      organizationId: a,
      provider: "STRIPE",
      displayName: "Sample",
      externalAccountId: "sample",
      webhookKey: randomUUID(),
    },
  });
  const data = {
    organizationId: a,
    integrationId: integration.id,
    externalEventId: "event",
    eventType: "test",
  };
  await db.webhookEvent.create({ data });
  await expect(db.webhookEvent.create({ data })).rejects.toMatchObject({ code: "P2002" });
});

it("counts a provider transaction only once per account", async () => {
  const db = tenantDb(a);
  const data = {
    organizationId: a,
    provider: "stripe",
    providerAccountId: "sample",
    providerTransactionId: "txn",
    currency: "LKR",
    amount: "10.00",
    receivedAt: new Date(),
  };
  // The same transaction ID is valid across accounts. Insert both in one round trip.
  await expect(
    db.payment.createMany({ data: [data, { ...data, providerAccountId: "other" }] }),
  ).resolves.toMatchObject({ count: 2 });
  await expect(db.payment.create({ data })).rejects.toMatchObject({ code: "P2002" });
});
