import { describe, expect, it } from "vitest";
import { CAPABILITIES, DEFAULT_ROLES, canAccessRecord, mergeGrants } from "../permissions";

const role = (key: string) => DEFAULT_ROLES.find((r) => r.key === key)!.grants;

describe("permissions", () => {
  it("admin has every capability", () => {
    const admin = mergeGrants(role("admin"));
    expect(CAPABILITIES.every((c) => admin.get(c) === "organization")).toBe(true);
  });

  it("finance cannot read customer messages by default", () => {
    expect(mergeGrants(role("finance")).has("messages.read")).toBe(false);
  });

  it("sales cannot assign leads, approve discounts or export data by default", () => {
    const sales = mergeGrants(role("sales"));
    expect(sales.has("leads.assign")).toBe(false);
    expect(sales.has("discounts.approve_nonstandard")).toBe(false);
    expect(sales.has("data.export")).toBe(false);
  });

  it("multiple roles keep the widest scope", () => {
    const grants = mergeGrants([...role("sales"), ...role("finance")]);
    expect(grants.get("deals.read")).toBe("organization");
    expect(grants.get("deals.write")).toBe("assigned");
  });

  it("unknown capabilities or scopes are ignored (deny by default)", () => {
    const grants = mergeGrants([
      { capability: "everything", scope: "organization" },
      { capability: "leads.read", scope: "universe" },
    ]);
    expect(grants.size).toBe(0);
  });

  describe("record access", () => {
    const sarah = { membershipId: "m-sarah", teamId: "t-sales" };
    const sarahsLead = { ownerId: "m-sarah", ownerTeamId: "t-sales" };
    const kamalsLead = { ownerId: "m-kamal", ownerTeamId: "t-sales" };
    const otherTeamLead = { ownerId: "m-nimal", ownerTeamId: "t-export" };

    it("sales sees only assigned records", () => {
      const g = mergeGrants(role("sales"));
      expect(canAccessRecord(g, "leads.read", sarah, sarahsLead)).toBe(true);
      expect(canAccessRecord(g, "leads.read", sarah, kamalsLead)).toBe(false);
      expect(
        canAccessRecord(g, "leads.read", sarah, { ...kamalsLead, sharedWith: ["m-sarah"] }),
      ).toBe(true);
    });

    it("a manager sees the team, not other teams", () => {
      const g = mergeGrants(role("manager"));
      expect(canAccessRecord(g, "leads.read", sarah, kamalsLead)).toBe(true);
      expect(canAccessRecord(g, "leads.read", sarah, otherTeamLead)).toBe(false);
    });

    it("no grant → no access", () => {
      expect(canAccessRecord(mergeGrants([]), "leads.read", sarah, sarahsLead)).toBe(false);
    });
  });
});

it("allows an administrator to read an unassigned lead within the active company", () => {
  expect(
    canAccessRecord(
      mergeGrants(role("admin")),
      "leads.read",
      { membershipId: "admin", teamId: null },
      { ownerId: null, ownerTeamId: null },
    ),
  ).toBe(true);
});
