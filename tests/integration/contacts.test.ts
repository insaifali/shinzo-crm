import { randomUUID } from "node:crypto";
import { it, vi, expect } from "vitest";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { tenantDb, rawDb } from "@/server/db";
import { execute } from "@/server/modules/contacts";
import { person, scope } from "@/server/modules/contacts/access";
import { command } from "@/lib/validation/people";
import { testDatabase } from "./database";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
it("scopes contacts, reviews conflicting identities and merges references only after confirmation", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  const organizationId = randomUUID(),
    other = randomUUID(),
    userId = randomUUID(),
    membershipId = randomUUID();
  const grants = (key: string) => mergeGrants(DEFAULT_ROLES.find((r) => r.key === key)!.grants);
  const admin = {
    organizationId,
    userId,
    membershipId,
    grants: grants("admin"),
    teamId: null,
    isPlatformAdmin: false,
  };
  const sales = { ...admin, grants: grants("sales") };
  const run = (data: unknown) => execute(admin, command.parse(data));
  // rawDb: bootstrap two temporary tenants and clean up only this test's generated IDs.
  const root = rawDb();
  const db = tenantDb(organizationId);
  const ids = { in: [organizationId, other] };
  const where = { organizationId: ids };
  try {
    await root.organization.createMany({
      data: ids.in.map((id) => ({ id, name: "Contact test", slug: "test-" + id })),
    });
    await root.user.create({
      data: {
        id: userId,
        authProviderId: userId,
        email: userId + "@example.org",
        displayName: "Test",
      },
    });
    await db.membership.create({
      data: { id: membershipId, organizationId, userId, status: "ACTIVE" },
    });
    const company = randomUUID();
    await run({ op: "company", requestId: company, name: "Test business" });
    const business = await db.company.findUniqueOrThrow({ where: { id: company } });
    await run({
      op: "editCompany",
      id: company,
      stamp: business.updatedAt.toISOString(),
      name: "Updated business",
      domain: "example.org",
    });
    expect(await db.company.findUnique({ where: { id: company } })).toMatchObject({
      name: "Updated business",
    });
    const foreign = await tenantDb(other).contact.create({
      data: { organizationId: other, firstName: "Other" },
    });
    await expect(person(db, admin, foreign.id)).rejects.toMatchObject({ status: 404 });
    const create = { op: "create", verified: "confirmed", firstName: "Sample" };
    const email = "sample@example.org",
      phone = "077 123 4567";
    await run({ ...create, email });
    await run({ ...create, phone });
    const people = await db.contact.findMany({ orderBy: { createdAt: "asc" } });
    expect(people).toHaveLength(2);
    const a = people[0]!.id,
      b = people[1]!.id;
    expect(await run({ ...create, email: email.toUpperCase() })).toMatchObject({ open: a });
    await db.contact.update({ where: { id: b }, data: { ownerId: null } });
    expect(await db.contact.findMany({ where: scope(sales), select: { id: true } })).toEqual([
      { id: a },
    ]);
    await expect(person(db, sales, b)).rejects.toMatchObject({ status: 404 });
    await run({ ...create, email, phone });
    expect(await db.identityConflict.count({ where: { status: "OPEN" } })).toBe(1);
    expect(await db.contact.count()).toBe(2);
    const review = await db.identityConflict.findFirstOrThrow();
    await run({ op: "separate", id: review.id, candidates: review.candidateIds });
    expect(await db.identityConflict.count({ where: { status: "RESOLVED_KEPT_SEPARATE" } })).toBe(
      1,
    );
    await run({ op: "identity", id: a, version: 1, verified: "confirmed", email, phone });
    expect(await db.identityConflict.count({ where: { status: "OPEN" } })).toBe(1);
    const source = await db.leadSource.create({
      data: { organizationId, name: "Sample", key: "sample" },
    });
    const linked = { organizationId, contactId: b };
    const lead = await db.lead.create({ data: { ...linked, sourceId: source.id } });
    const pipeline = await db.pipeline.create({ data: { organizationId, name: "Sample" } });
    const stage = await db.pipelineStage.create({
      data: { organizationId, pipelineId: pipeline.id, name: "Open", sortOrder: 1 },
    });
    await db.deal.create({
      data: {
        ...linked,
        leadId: lead.id,
        pipelineId: pipeline.id,
        stageId: stage.id,
        title: "Sample",
        currency: "LKR",
      },
    });
    await db.conversation.create({ data: { ...linked, channel: "PHONE" } });
    await db.task.create({ data: { ...linked, title: "Sample" } });
    const pref = {
      op: "consent",
      version: 1,
      channel: "EMAIL",
      purpose: "MARKETING",
      source: "test",
    };
    await run({ ...pref, id: a, status: "GRANTED" });
    await run({ ...pref, id: b, status: "WITHDRAWN" });
    const merge = command.parse({
      op: "merge",
      id: a,
      other: b,
      keep: a,
      version: 2,
      otherVersion: 2,
    });
    await expect(execute(sales, merge)).rejects.toMatchObject({ status: 403 });
    await execute(admin, merge);
    const moved = { where: { contactId: a } };
    expect(await db.contactIdentity.count(moved)).toBe(2);
    expect(await db.lead.count(moved)).toBe(1);
    expect(await db.deal.count(moved)).toBe(1);
    expect(await db.conversation.count(moved)).toBe(1);
    expect(await db.task.count(moved)).toBe(1);
    expect(await db.consentPreference.findFirst(moved)).toMatchObject({ status: "WITHDRAWN" });
    expect(await db.contact.findUnique({ where: { id: b } })).toMatchObject({ mergedIntoId: a });
    expect(await db.identityConflict.count({ where: { status: "RESOLVED_MERGED" } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "contact.merged" } })).toBe(1);
    const csv =
      "Name,Email\nNew,new@example.org\nDuplicate,sample@example.org\nBad,bad\nAgain,new@example.org";
    const mapping = { firstName: 0, email: 1 };
    expect(await run({ op: "preview", csv, mapping })).toMatchObject({
      preview: [{ ready: true }, { open: a }, { ready: false }, { ready: false }],
    });
    await run({ op: "import", csv, mapping, rows: [0], verified: "confirmed" });
    expect(await db.contact.count({ where: { archivedAt: null } })).toBe(2);
  } finally {
    try {
      await root.$transaction(
        async (tx) => {
          await tx.task.deleteMany({ where });
          await tx.conversation.deleteMany({ where });
          await tx.deal.deleteMany({ where });
          await tx.pipelineStage.deleteMany({ where });
          await tx.pipeline.deleteMany({ where });
          await tx.lead.deleteMany({ where });
          await tx.leadSource.deleteMany({ where });
          await tx.identityConflict.deleteMany({ where });
          await tx.contact.deleteMany({ where });
          await tx.company.deleteMany({ where });
          await tx.membership.deleteMany({ where });
          await tx.outboxEvent.deleteMany({ where });
          await tx.auditLog.deleteMany({ where });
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
}, 150000);
