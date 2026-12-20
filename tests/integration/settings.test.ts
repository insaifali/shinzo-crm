import { randomUUID, randomBytes } from "node:crypto";
import { it, expect, vi } from "vitest";
import { rawDb, tenantDb } from "@/server/db";
import { companyEdit, webhookTarget } from "@/server/settings-admin";
import {
  listOrganizationSettings,
  readOrganizationSetting,
  setOrganizationSetting,
} from "@/server/settings";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { testDatabase } from "./database";
vi.mock("server-only", () => ({}));
it("keeps settings and rotated webhook URLs separate between two companies", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  const a = randomUUID(),
    b = randomUUID();
  const ctx = {
    organizationId: a,
    userId: randomUUID(),
    membershipId: randomUUID(),
    isPlatformAdmin: false,
    teamId: null,
    grants: mergeGrants(DEFAULT_ROLES.find((r) => r.key === "admin")!.grants),
  };
  // rawDb: bootstrap only these isolated test companies and remove their fixtures.
  const db = rawDb();
  try {
    await db.organization.createMany({
      data: [a, b].map((id) => ({ id, name: "Settings test", slug: "test-" + id })),
    });
    const secret = "sk_test_12345678901234567890";
    await setOrganizationSetting(ctx, "stripe.secret_key", secret);
    expect(await readOrganizationSetting(a, "stripe.secret_key")).toBe(secret);
    expect(await readOrganizationSetting(b, "stripe.secret_key")).toBeUndefined();
    expect(JSON.stringify(await listOrganizationSettings(ctx, "stripe"))).not.toContain(secret);
    await companyEdit(ctx, { op: "hook", provider: "stripe", previous: null });
    const { webhookKey } = await tenantDb(a).integration.findFirstOrThrow();
    expect((await webhookTarget("stripe", webhookKey)).organizationId).toBe(a);
    const rotate = { op: "hook", provider: "stripe", previous: webhookKey } as const;
    await expect(companyEdit({ ...ctx, organizationId: b }, rotate)).rejects.toMatchObject({
      status: 409,
    });
    await companyEdit(ctx, rotate);
    await expect(webhookTarget("stripe", webhookKey)).rejects.toMatchObject({ status: 404 });
    expect(await tenantDb(b).integration.count()).toBe(0);
  } finally {
    const where = { organizationId: { in: [a, b] } };
    try {
      await db.$transaction([
        db.organizationSetting.deleteMany({ where }),
        db.integration.deleteMany({ where }),
        db.outboxEvent.deleteMany({ where }),
        db.auditLog.deleteMany({ where }),
        db.organization.deleteMany({ where: { id: where.organizationId } }),
      ]);
    } finally {
      await db.$disconnect();
      vi.unstubAllEnvs();
    }
  }
});
