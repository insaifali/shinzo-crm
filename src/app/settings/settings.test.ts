import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi, beforeEach } from "vitest";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { requireContext, type RequestContext } from "@/server/auth/context";
import { listOrganizationSettings, generateToken } from "@/server/settings";
import { webhookTarget } from "@/server/settings-admin";
import { POST } from "../api/v1/webhooks/[provider]/[key]/route";
import { Group } from "./controls";
import { change } from "./actions";
import { Settings } from "./settings";
const mock = vi.hoisted(() => ({
  find: vi.fn(),
  upsert: vi.fn(),
  lookup: vi.fn(),
  record: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/components/shell/app-shell", () => ({ workspaceContext: () => requireContext() }));
vi.mock("@/server/auth/context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/auth/context")>()),
  requireContext: vi.fn(),
  requireUser: async () => ({ id: "user", isPlatformAdmin: false }),
}));
vi.mock("@/server/db", () => ({
  rawDb: () => ({ integration: { findFirst: mock.lookup } }),
  tenantDb: () => ({
    organizationSetting: { findMany: mock.find },
    $transaction: (f: (tx: unknown) => unknown) =>
      f({
        organizationSetting: { upsert: mock.upsert },
        auditLog: { create: mock.record },
        outboxEvent: { create: mock.record },
      }),
  }),
}));
const ctx: RequestContext = {
  userId: "user",
  organizationId: "a",
  membershipId: "member",
  teamId: null,
  isPlatformAdmin: false,
  grants: mergeGrants(DEFAULT_ROLES.find((r) => r.key === "admin")!.grants),
};
const value = "sk_test_abcdefghijklmnop4567";
const save = { op: "set", key: "stripe.secret_key", value };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.mocked(requireContext).mockResolvedValue(ctx);
});
for (const role of DEFAULT_ROLES.filter((r) => /Sales|Finance/.test(r.name))) {
  it(role.name + " cannot open or write settings", async () => {
    vi.mocked(requireContext).mockResolvedValue({ ...ctx, grants: mergeGrants(role.grants) });
    for (const tab of ["General", "Branding", "Integrations", "Platform"] as const)
      await expect(Settings({ tab })).rejects.toThrow(/404/);
    expect(await change("a", save)).toMatchObject({ status: 403 });
    expect(await change("a", { op: "test", group: "stripe" })).toMatchObject({ status: 403 });
    expect(await change("platform", save)).toMatchObject({ status: 404 });
    expect(mock.upsert).not.toHaveBeenCalled();
  });
}
it("keeps typed secrets out of the action response, database plaintext, events and HTML", async () => {
  const result = await change("a", save);
  expect(result.ok).toBe(true);
  const row = mock.upsert.mock.calls[0]![0].create;
  expect(row.value).toBeNull();
  expect(row.encryptedValue).toBeInstanceOf(Uint8Array);
  mock.find.mockResolvedValue([row]);
  const fields = await listOrganizationSettings(ctx, "stripe");
  const html = renderToStaticMarkup(
    createElement(Group, { fields, scope: "a", group: "stripe", index: 0 }),
  );
  expect(html).toContain("••••••••4567");
  expect(JSON.stringify([result, fields, html, mock.record.mock.calls])).not.toContain(value);
});
it("rejects stale company, malformed keys and extra fields without echoing input", async () => {
  expect(await change("b", save)).toMatchObject({ status: 404 });
  const r = await change("a", { ...save, value: "private nonsense" });
  expect(r).toMatchObject({ status: 422, message: expect.stringContaining("starts with") });
  expect(r.message).not.toContain("private");
  expect(await change("a", { ...save, organizationId: "b" })).toMatchObject({ status: 422 });
  expect(mock.upsert).not.toHaveBeenCalled();
});
it("binds a webhook to its provider and current tenant key, refusing forged POSTs and old URLs", async () => {
  const key = generateToken();
  mock.lookup.mockImplementation(({ where }) =>
    where.provider === "STRIPE" && where.webhookKey === key
      ? { id: "i", organizationId: "a" }
      : null,
  );
  expect(await webhookTarget("stripe", key)).toMatchObject({ organizationId: "a" });
  await expect(webhookTarget("meta", key)).rejects.toMatchObject({ status: 404 });
  const res = await POST(
    new Request("https://example.com/api/v1/webhooks/stripe/" + key, {
      method: "POST",
      headers: { Origin: process.env.APP_URL ?? "http://localhost:3000" },
      body: JSON.stringify({ organizationId: "b" }),
    }),
  );
  expect(res.status).toBe(404);
  expect(mock.record).not.toHaveBeenCalled();
  mock.lookup.mockResolvedValue(null);
  await expect(webhookTarget("stripe", key)).rejects.toMatchObject({ status: 404 });
});
