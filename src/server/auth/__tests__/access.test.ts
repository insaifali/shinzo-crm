import { beforeEach, expect, it, vi } from "vitest";
import { membersContext } from "../accounts";
import { requireContext, verifiedProfile } from "../context";
import { memberAction, accountAction } from "@/lib/validation/accounts";
import { clerkOrigins } from "../../security/csp";

const state = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  find: vi.fn(),
  cookie: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ auth: state.auth, currentUser: state.currentUser }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: state.cookie }) }));
vi.mock("../../db", () => ({ rawDb: () => ({ user: { findUnique: state.find } }) }));

beforeEach(() => {
  vi.clearAllMocks();
  state.auth.mockResolvedValue({ userId: "clerk-a" });
  state.cookie.mockReturnValue({ value: "org-a" });
  state.find.mockResolvedValue({
    id: "user",
    status: "ACTIVE",
    memberships: [
      {
        id: "a",
        organizationId: "org-a",
        roles: [
          {
            role: {
              organizationId: "org-a",
              permissions: [{ capability: "leads.read", scope: "assigned" }],
            },
          },
        ],
      },
    ],
  });
});
it("rejects signed-out callers before a database query", async () => {
  state.auth.mockResolvedValue({ userId: null });
  await expect(requireContext()).rejects.toMatchObject({ status: 401 });
  expect(state.find).not.toHaveBeenCalled();
});
it("does not fall back to company A when a cookie selects B", async () => {
  state.cookie.mockReturnValue({ value: "org-b" });
  await expect(requireContext()).rejects.toMatchObject({ status: 404 });
});
it("checks active membership on every request, including after deactivation", async () => {
  await expect(requireContext()).resolves.toMatchObject({ membershipId: "a" });
  expect(state.find).toHaveBeenCalledWith(
    expect.objectContaining({
      select: expect.objectContaining({
        memberships: expect.objectContaining({
          where: { status: "ACTIVE", organization: { status: "ACTIVE" } },
        }),
      }),
    }),
  );
  state.find.mockResolvedValue({ status: "ACTIVE", memberships: [] });
  await expect(requireContext()).rejects.toMatchObject({ status: 404 });
});
it("blocks sales from the members page", async () => {
  await expect(membersContext()).rejects.toMatchObject({ status: 403 });
});
it("rejects an unverified address", async () => {
  state.currentUser.mockResolvedValue({
    id: "x",
    primaryEmailAddress: { verification: { status: "unverified" } },
  });
  await expect(verifiedProfile("x")).rejects.toMatchObject({ status: 403 });
});
it("rejects injected role flags and invalid time zones", () => {
  const id = "0193f5a0-0000-7000-8000-000000000001";
  const input = {
    action: "create",
    requestId: id,
    name: "Sample",
    timezone: "Asia/Colombo",
    country: "LK",
    currency: "LKR",
  };
  expect(accountAction.safeParse(input).success).toBe(true);
  expect(accountAction.safeParse({ ...input, isPlatformAdmin: true }).success).toBe(false);
  expect(accountAction.safeParse({ ...input, timezone: "Somewhere" }).success).toBe(false);
  expect(
    memberAction.safeParse({ action: "deactivate", membershipId: id, organizationId: id }).success,
  ).toBe(false);
});
it("limits Clerk connections to the configured host and protection service", () => {
  const origins = clerkOrigins("pk_test_" + Buffer.from("sample.example.com$").toString("base64"));
  expect(origins?.["connect-src"]).toContain("https://sample.example.com");
  expect(clerkOrigins("invalid")).toEqual({});
});
