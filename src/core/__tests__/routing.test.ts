import { describe, expect, it } from "vitest";
import { chooseAssignee, type RoutingMember, type RoutingRuleInput } from "../routing";

const member = (id: string, patch: Partial<RoutingMember> = {}): RoutingMember => ({
  id,
  teamId: "t-sales",
  status: "ACTIVE",
  available: true,
  capacity: null,
  openLeadCount: 0,
  canWorkLeads: true,
  ...patch,
});

const rule = (patch: Partial<RoutingRuleInput> = {}): RoutingRuleInput => ({
  id: "r1",
  priority: 10,
  enabled: true,
  channel: null,
  sourceKey: null,
  serviceInterest: null,
  teamId: "t-sales",
  strategy: "ROUND_ROBIN",
  lastAssignedMemberId: null,
  ...patch,
});

const lead = {
  channel: "WHATSAPP",
  sourceKey: "whatsapp",
  serviceInterest: "Social media management",
};

describe("chooseAssignee", () => {
  it("keeps an existing eligible owner", () => {
    expect(
      chooseAssignee({
        existingOwnerId: "m-b",
        lead,
        rules: [rule()],
        members: [member("m-a"), member("m-b")],
      }),
    ).toEqual({ assigneeId: "m-b", reason: "EXISTING_OWNER" });
  });

  it("skips a deactivated owner and uses the rule", () => {
    const r = chooseAssignee({
      existingOwnerId: "m-b",
      lead,
      rules: [rule()],
      members: [member("m-a"), member("m-b", { status: "DEACTIVATED" })],
    });
    expect(r).toEqual({ assigneeId: "m-a", reason: "RULE_ROUND_ROBIN", ruleId: "r1" });
  });

  it("round-robin moves to the next person and wraps around", () => {
    const members = [member("m-a"), member("m-b"), member("m-c")];
    expect(
      chooseAssignee({
        existingOwnerId: null,
        lead,
        rules: [rule({ lastAssignedMemberId: "m-a" })],
        members,
      }).assigneeId,
    ).toBe("m-b");
    expect(
      chooseAssignee({
        existingOwnerId: null,
        lead,
        rules: [rule({ lastAssignedMemberId: "m-c" })],
        members,
      }).assigneeId,
    ).toBe("m-a");
  });

  it("capacity strategy picks the least busy eligible person", () => {
    const members = [
      member("m-a", { openLeadCount: 5 }),
      member("m-b", { openLeadCount: 2 }),
      member("m-c", { openLeadCount: 9, capacity: 9 }),
    ];
    expect(
      chooseAssignee({
        existingOwnerId: null,
        lead,
        rules: [rule({ strategy: "CAPACITY" })],
        members,
      }),
    ).toEqual({
      assigneeId: "m-b",
      reason: "RULE_CAPACITY",
      ruleId: "r1",
    });
  });

  it("rules are tried by priority; non-matching rules are skipped", () => {
    const rules = [
      rule({ id: "email-only", priority: 1, channel: "EMAIL", teamId: "t-email" }),
      rule({ id: "fallback", priority: 50 }),
    ];
    const r = chooseAssignee({ existingOwnerId: null, lead, rules, members: [member("m-a")] });
    expect(r).toMatchObject({ ruleId: "fallback" });
  });

  it("nobody eligible → unassigned queue", () => {
    const members = [
      member("m-a", { available: false }),
      member("m-b", { capacity: 3, openLeadCount: 3 }),
    ];
    expect(chooseAssignee({ existingOwnerId: null, lead, rules: [rule()], members })).toEqual({
      assigneeId: null,
      reason: "UNASSIGNED",
    });
  });
});

it("skips disabled, mismatched and empty teams before matching a service", () => {
  const rules = [
    rule({ priority: 1, enabled: false }),
    rule({ priority: 2, sourceKey: "website" }),
    rule({ priority: 3, serviceInterest: "Travel" }),
    rule({ priority: 4, teamId: "other" }),
    rule({
      priority: 5,
      id: "match",
      teamId: null,
      serviceInterest: " SOCIAL MEDIA MANAGEMENT ",
      strategy: "CAPACITY",
    }),
  ];
  const members = [member("b"), member("a"), member("0", { canWorkLeads: false })];
  expect(chooseAssignee({ lead, members, rules, existingOwnerId: "0" })).toMatchObject({
    ruleId: "match",
    assigneeId: "a",
  });
  expect(
    chooseAssignee({
      lead: { ...lead, serviceInterest: null },
      members,
      rules,
      existingOwnerId: null,
    }).reason,
  ).toBe("UNASSIGNED");
});
