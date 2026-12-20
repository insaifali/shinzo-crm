import { describe, it, expect, vi } from "vitest";
import { matches, templates, parseRule } from "./rules";
import { backoff } from "@/worker/engine";
import { manage } from "@/app/automations/actions";
import { requireContext } from "@/server/auth/context";
import { randomUUID } from "node:crypto";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
vi.mock("@/server/auth/context", async (original) => ({
  ...(await original<typeof import("@/server/auth/context")>()),
  requireContext: vi.fn(),
}));
describe("company automation", () => {
  it("starts all templates disabled and rejects unapproved actions", () => {
    expect(templates).toHaveLength(12);
    for (const t of templates) {
      expect(t.enabled).toBe(false);
      expect(parseRule(t).success).toBe(true);
      expect(parseRule({ ...t, actions: [{ type: "send_message" }] }).success).toBe(false);
    }
  });
  it("fails closed even for is_empty when a fact is unavailable", () => {
    expect(matches([{ field: "quote.response_received", operator: "is_empty" }], {})).toBe(false);
  });
  it("uses capped exponential retries with jitter", () => {
    expect(backoff(1)).toBeGreaterThanOrEqual(30000);
    expect(backoff(2)).toBeLessThan(72000);
    expect(backoff(8)).toBe(3600000);
  });
  it("denies a non-admin and rejects a stale company before preview or write", async () => {
    const organizationId = randomUUID();
    vi.mocked(requireContext).mockResolvedValue({
      organizationId,
      membershipId: randomUUID(),
      teamId: null,
      userId: randomUUID(),
      isPlatformAdmin: false,
      grants: new Map(),
    });
    const cmd = { op: "preview", samples: ["new"], rule: templates[0] };
    expect((await manage(organizationId, cmd)).message).toContain("permission");
    expect(
      (await manage(randomUUID(), { op: "disable", id: randomUUID(), version: 1 })).message,
    ).toContain("find that");
    vi.mocked(requireContext).mockResolvedValue({
      organizationId,
      membershipId: randomUUID(),
      teamId: null,
      userId: randomUUID(),
      isPlatformAdmin: false,
      grants: new Map([["automation.manage", "organization"]]),
    });
    expect((await manage(organizationId, cmd)).message).toContain("Sample matches");
    expect((await manage(organizationId, { ...cmd, samples: ["closed"] })).message).toContain(
      "does not match",
    );
  });
});
