import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { requireContext } from "@/server/auth/context";
import { tenantDb, rawDb } from "@/server/db";
import { configure, revision } from "@/server/modules/deals/service";
import { POST } from "@/app/api/v1/deals/[id]/[action]/route";
import { testDatabase } from "./database";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
vi.mock("@/server/auth/context", async (original) => ({
  ...(await original<typeof import("@/server/auth/context")>()),
  requireContext: vi.fn(),
}));
it("allows only one concurrent move and records authorized outcomes with history and events", async () => {
  vi.stubEnv("DATABASE_URL", testDatabase());
  const organizationId = randomUUID(),
    other = randomUUID(),
    users = [randomUUID(), randomUUID()],
    members = [randomUUID(), randomUUID()];
  const grants = (key: string) => mergeGrants(DEFAULT_ROLES.find((r) => r.key === key)!.grants);
  const ctx = {
    userId: users[0]!,
    membershipId: members[0]!,
    organizationId,
    teamId: null,
    isPlatformAdmin: false,
    grants: grants("admin"),
  };
  const auth = vi.mocked(requireContext);
  auth.mockResolvedValue(ctx);
  // rawDb: bootstrap and remove only this test's disposable organizations and employees.
  const root = rawDb(),
    db = tenantDb(organizationId);
  const ids = { in: [organizationId, other] },
    where = { organizationId: ids };
  try {
    await root.organization.createMany({
      data: ids.in.map((id) => ({ id, name: "Pipeline test", slug: "test-" + id })),
    });
    await root.user.createMany({
      data: users.map((id) => ({
        id,
        email: id + "@example.org",
        displayName: "Test",
        authProviderId: id,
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
    const { id: pipelineId } = await db.pipeline.create({
      data: { organizationId, name: "Test", isDefault: true },
    });
    const [a, b, c, won, lost] = Array.from({ length: 5 }, () => randomUUID()) as [
      string,
      string,
      string,
      string,
      string,
    ];
    await db.pipelineStage.createMany({
      data: [a, b, c, won, lost].map((id, i) => ({
        id,
        organizationId,
        pipelineId,
        name: "Stage " + i,
        sortOrder: i + 1,
        stageType:
          id === won ? ("WON" as const) : id === lost ? ("LOST" as const) : ("OPEN" as const),
      })),
    });
    const stages = await db.pipelineStage.findMany({ orderBy: { sortOrder: "asc" } });
    await configure(ctx, {
      id: c,
      pipelineId,
      name: "Negotiation",
      position: 2,
      probability: 65,
      revision: revision(stages),
    });
    expect(await db.pipelineStage.findFirst({ where: { id: c } })).toMatchObject({
      sortOrder: 2,
      probability: 65,
    });
    const { id } = await db.deal.create({
      data: {
        organizationId,
        pipelineId,
        stageId: a,
        title: "Test",
        currency: "LKR",
        ownerId: ctx.membershipId,
      },
    });
    const send = (action: string, body: object) =>
      POST(
        new Request("https://crm.example.org/api/v1/deals/" + id + "/" + action, {
          method: "POST",
          headers: {
            origin: process.env.APP_URL ?? "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      );
    auth.mockResolvedValueOnce({ ...ctx, organizationId: other });
    expect((await send("stage", { stageId: b, version: 1 })).status).toBe(404);
    expect((await send("stage", { stageId: won, version: 1 })).status).toBe(422);
    auth
      .mockResolvedValueOnce(ctx)
      .mockResolvedValueOnce({ ...ctx, userId: users[1]!, membershipId: members[1]! });
    const moves = await Promise.all(
      [b, c].map((stageId) => send("stage", { stageId, version: 1 })),
    );
    expect(moves.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.dealStageHistory.count()).toBe(1);
    for (const result of ["WON", "LOST"])
      expect((await send("close", { version: 2, result })).status).toBe(422);
    expect(
      (await send("close", { version: 2, result: "WON", wonEvidence: "Confirmed by email" }))
        .status,
    ).toBe(200);
    auth.mockResolvedValueOnce({ ...ctx, grants: grants("sales") });
    expect((await send("reopen", { version: 3, stageId: a })).status).toBe(403);
    expect((await send("reopen", { version: 3, stageId: a })).status).toBe(200);
    expect(
      (await send("close", { version: 4, result: "LOST", lossReason: "Budget changed" })).status,
    ).toBe(200);
    expect(await db.deal.findFirst({ where: { id } })).toMatchObject({
      stageId: lost,
      version: 5,
      outcome: "LOST",
    });
    expect(await db.dealStageHistory.count()).toBe(4);
    expect(await db.outboxEvent.count({ where: { eventType: "deal.stage_changed" } })).toBe(4);
    expect(
      await db.auditLog.count({
        where: { action: { in: ["deal.won", "deal.lost", "deal.reopened"] } },
      }),
    ).toBe(3);
  } finally {
    try {
      await root.$transaction(
        async (tx) => {
          await tx.dealStageHistory.deleteMany({ where });
          await tx.deal.deleteMany({ where });
          await tx.pipelineStage.deleteMany({ where });
          await tx.pipeline.deleteMany({ where });
          await tx.membership.deleteMany({ where });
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
}, 150000);
