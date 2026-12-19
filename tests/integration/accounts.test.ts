import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { rawDb, tenantDb } from "@/server/db";
import { accountChange, changeMember, membersContext } from "@/server/auth/accounts";
import { companies, requireContext, requireUser } from "@/server/auth/context";
import { testDatabase } from "./database";

const clerk = vi.hoisted(() => ({ subject: "", email: "", company: "" }));
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: clerk.subject }),
  currentUser: async () => ({
    id: clerk.subject,
    primaryEmailAddress: { emailAddress: clerk.email, verification: { status: "verified" } },
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: clerk.company }) }),
}));
const owner = randomUUID(),
  sales = randomUUID();
function login(id: string) {
  clerk.subject = id;
  clerk.email = id + "@example.com";
}
let connected = false;
beforeAll(() => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  connected = true;
});
afterAll(async () => {
  if (!connected) return;
  // rawDb: remove only the organizations and identities created by this isolated bootstrap test.
  const db = rawDb();
  try {
    if (clerk.company) {
      const scoped = tenantDb(clerk.company);
      const where = { organizationId: clerk.company };
      await scoped.$transaction([
        scoped.task.deleteMany({ where }),
        scoped.memberInvitation.deleteMany({ where }),
        scoped.membership.deleteMany({ where }),
        scoped.role.deleteMany({ where }),
        scoped.team.deleteMany({ where }),
        scoped.pipelineStage.deleteMany({ where }),
        scoped.pipeline.deleteMany({ where }),
        scoped.leadSource.deleteMany({ where }),
        scoped.auditLog.deleteMany({ where }),
        scoped.outboxEvent.deleteMany({ where }),
      ]);
      await db.organization.delete({ where: { id: clerk.company } });
    }
    await db.user.deleteMany({ where: { authProviderId: { in: [owner, sales] } } });
  } finally {
    await db.$disconnect();
    vi.unstubAllEnvs();
  }
});
it("creates an account, enforces invitation ownership, and removes access with open work queued", async () => {
  login(owner);
  const admin = await requireUser();
  expect(await companies(admin.id)).toEqual([]);
  const result = await accountChange(admin, {
    action: "create",
    requestId: randomUUID(),
    name: "Integration test",
    country: "LK",
    currency: "LKR",
    timezone: "Asia/Colombo",
  });
  if (!result.organizationId) throw Error("Company missing");
  clerk.company = result.organizationId;
  expect(await companies(admin.id)).toMatchObject([
    { organization: { id: clerk.company, logoPng: null } },
  ]);
  const db = tenantDb(clerk.company);
  const ctx = await membersContext();
  expect(await db.role.count()).toBe(5);
  expect(await db.pipelineStage.count()).toBe(7);
  expect(await db.leadSource.count()).toBe(7);
  await expect(
    accountChange(admin, { action: "switch", organizationId: randomUUID() }),
  ).rejects.toMatchObject({ status: 404 });
  const role = await db.role.findFirstOrThrow({ where: { key: "sales" } });
  const input = { action: "invite" as const, email: sales + "@example.com", roleId: role.id };
  const { invitation } = await changeMember(ctx, input);
  if (!invitation) throw Error("Invitation missing");
  const accept = { action: "accept" as const, token: invitation.token };
  await expect(accountChange(admin, accept)).rejects.toMatchObject({ status: 404 });
  login(sales);
  const user = await requireUser();
  await db.memberInvitation.updateMany({
    where: { email: input.email },
    data: { expiresAt: new Date(0) },
  });
  await expect(accountChange(user, accept)).rejects.toMatchObject({ status: 404 });
  login(owner);
  const next = await changeMember(ctx, input);
  login(sales);
  const fresh = { ...accept, token: next.invitation!.token };
  await accountChange(user, fresh);
  await expect(accountChange(user, fresh)).rejects.toMatchObject({ status: 404 });
  await expect(membersContext()).rejects.toMatchObject({ status: 403 });
  const { membershipId } = await requireContext();
  login(owner);
  const team = await db.team.findFirstOrThrow();
  await changeMember(ctx, { action: "assign", membershipId, roleIds: [role.id], teamId: team.id });
  await db.task.create({
    data: { organizationId: clerk.company, assigneeId: membershipId, title: "Sample" },
  });
  await changeMember(ctx, { action: "deactivate", membershipId });
  expect(await db.task.count({ where: { assigneeId: null } })).toBe(1);
  expect(await db.auditLog.count({ where: { action: "membership.deactivated" } })).toBe(1);
  expect(await db.outboxEvent.count({ where: { eventType: "membership.deactivated" } })).toBe(1);
  login(sales);
  await expect(requireContext()).rejects.toMatchObject({ status: 404 });
}, 120000);
