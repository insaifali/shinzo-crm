/**
 * Lead status rules (SYSTEM.md §6.3, spec §6.2).
 * Automation may CAPTURE leads; only a HUMAN may qualify or disqualify them.
 */
import { type ActorKind, type RuleResult, fail, ok } from "./result";

export type LeadStatus =
  "NEW" | "CONTACTED" | "QUALIFIED" | "DISQUALIFIED" | "CONVERTED" | "ARCHIVED";

export const LEAD_TRANSITIONS: Readonly<Record<LeadStatus, readonly LeadStatus[]>> = {
  NEW: ["CONTACTED", "QUALIFIED", "DISQUALIFIED", "ARCHIVED"],
  CONTACTED: ["QUALIFIED", "DISQUALIFIED", "ARCHIVED"],
  QUALIFIED: ["CONVERTED", "DISQUALIFIED", "ARCHIVED"],
  DISQUALIFIED: ["CONTACTED", "ARCHIVED"],
  CONVERTED: ["ARCHIVED"],
  ARCHIVED: [],
};

/** Decisions only a person may make. */
const HUMAN_ONLY: ReadonlySet<LeadStatus> = new Set(["QUALIFIED", "DISQUALIFIED", "CONVERTED"]);

export interface LeadTransitionInput {
  from: LeadStatus;
  to: LeadStatus;
  actor: ActorKind;
  reason?: string | null;
}

export function checkLeadTransition({ from, to, actor, reason }: LeadTransitionInput): RuleResult {
  if (from === to) return fail("NO_CHANGE", "Lead already has this status");
  if (!LEAD_TRANSITIONS[from].includes(to)) {
    return fail("INVALID_TRANSITION", `A lead cannot move from ${from} to ${to}`);
  }
  if (HUMAN_ONLY.has(to) && actor !== "USER") {
    return fail("HUMAN_DECISION_REQUIRED", `Only an employee can mark a lead ${to}`);
  }
  if (to === "DISQUALIFIED" && (!reason || reason.trim().length < 3)) {
    return fail("REASON_REQUIRED", "Give a reason for disqualifying this lead");
  }
  return ok();
}
