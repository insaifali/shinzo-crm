/**
 * Lead assignment (SYSTEM.md §6.9, spec §8 "Assignment logic"). Order:
 *  1. Existing record owner, if still eligible
 *  2. First enabled rule (by priority) that matches channel/source/service
 *     and has an eligible member → round-robin or capacity
 *  3. Unassigned queue
 */

export interface RoutingMember {
  id: string;
  teamId: string | null;
  status: "INVITED" | "ACTIVE" | "DEACTIVATED";
  available: boolean;
  capacity: number | null;
  openLeadCount: number;
  /** Has the leads.write capability (resolved by caller) */
  canWorkLeads: boolean;
}

export interface RoutingRuleInput {
  id: string;
  priority: number;
  enabled: boolean;
  channel: string | null;
  sourceKey: string | null;
  serviceInterest: string | null;
  teamId: string | null;
  strategy: "ROUND_ROBIN" | "CAPACITY";
  lastAssignedMemberId: string | null;
}

export interface RoutingLead {
  channel: string;
  sourceKey: string;
  serviceInterest: string | null;
}

export type RoutingDecision =
  | { assigneeId: string; reason: "EXISTING_OWNER" }
  | { assigneeId: string; reason: "RULE_ROUND_ROBIN" | "RULE_CAPACITY"; ruleId: string }
  | { assigneeId: null; reason: "UNASSIGNED" };

export function isEligible(m: RoutingMember): boolean {
  return (
    m.status === "ACTIVE" &&
    m.available &&
    m.canWorkLeads &&
    (m.capacity === null || m.openLeadCount < m.capacity)
  );
}

function ruleMatches(rule: RoutingRuleInput, lead: RoutingLead): boolean {
  if (!rule.enabled) return false;
  if (rule.channel !== null && rule.channel !== lead.channel) return false;
  if (rule.sourceKey !== null && rule.sourceKey !== lead.sourceKey) return false;
  if (
    rule.serviceInterest !== null &&
    rule.serviceInterest.trim().toLowerCase() !== (lead.serviceInterest ?? "").trim().toLowerCase()
  )
    return false;
  return true;
}

export function pickRoundRobin(
  pool: ReadonlyArray<RoutingMember>,
  lastId: string | null,
): RoutingMember {
  const sorted = [...pool].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (lastId === null) return sorted[0]!;
  return sorted.find((m) => m.id > lastId) ?? sorted[0]!;
}

export function pickByCapacity(pool: ReadonlyArray<RoutingMember>): RoutingMember {
  return [...pool].sort((a, b) => a.openLeadCount - b.openLeadCount || (a.id < b.id ? -1 : 1))[0]!;
}

export function chooseAssignee(input: {
  existingOwnerId: string | null;
  lead: RoutingLead;
  rules: ReadonlyArray<RoutingRuleInput>;
  members: ReadonlyArray<RoutingMember>;
}): RoutingDecision {
  const { existingOwnerId, lead, rules, members } = input;

  if (existingOwnerId) {
    const owner = members.find((m) => m.id === existingOwnerId);
    // Existing owner keeps the customer even if at capacity, as long as active and available.
    if (owner && owner.status === "ACTIVE" && owner.available && owner.canWorkLeads) {
      return { assigneeId: owner.id, reason: "EXISTING_OWNER" };
    }
  }

  const ordered = [...rules].sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1));
  for (const rule of ordered) {
    if (!ruleMatches(rule, lead)) continue;
    const pool = members.filter(
      (m) => isEligible(m) && (rule.teamId === null || m.teamId === rule.teamId),
    );
    if (pool.length === 0) continue;
    const chosen =
      rule.strategy === "CAPACITY"
        ? pickByCapacity(pool)
        : pickRoundRobin(pool, rule.lastAssignedMemberId);
    return {
      assigneeId: chosen.id,
      reason: rule.strategy === "CAPACITY" ? "RULE_CAPACITY" : "RULE_ROUND_ROBIN",
      ruleId: rule.id,
    };
  }
  return { assigneeId: null, reason: "UNASSIGNED" };
}
