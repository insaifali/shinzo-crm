/**
 * Deal pipeline rules (SYSTEM.md §6.4, spec §6.5).
 * Open stages move freely (with permission). Won/Lost are controlled outcomes
 * reached only through closeDeal, by a person, with evidence or a loss reason.
 */
import { D, type Dec, type Money, sumByCurrency } from "./money";
import { type ActorKind, type RuleResult, fail, ok } from "./result";

export type StageType = "OPEN" | "WON" | "LOST";
export type DealOutcome = "OPEN" | "WON" | "LOST";

export interface StageRef {
  id: string;
  pipelineId: string;
  stageType: StageType;
}

export function checkStageMove(input: {
  outcome: DealOutcome;
  from: StageRef;
  to: StageRef;
}): RuleResult {
  const { outcome, from, to } = input;
  if (outcome !== "OPEN") return fail("DEAL_CLOSED", "Reopen the deal before changing its stage");
  if (from.id === to.id) return fail("NO_CHANGE", "Deal is already in this stage");
  if (from.pipelineId !== to.pipelineId)
    return fail("WRONG_PIPELINE", "Stage belongs to another pipeline");
  if (to.stageType !== "OPEN") {
    return fail("USE_CLOSE_ACTION", "Use Close deal to mark it won or lost");
  }
  return ok();
}

export function checkClose(input: {
  outcome: DealOutcome;
  result: "WON" | "LOST";
  actor: ActorKind;
  lossReason?: string | null;
  wonEvidence?: string | null;
}): RuleResult {
  if (input.actor !== "USER")
    return fail("HUMAN_DECISION_REQUIRED", "Only an employee can close a deal");
  if (input.outcome !== "OPEN") return fail("ALREADY_CLOSED", "This deal is already closed");
  if (input.result === "LOST" && !hasText(input.lossReason)) {
    return fail("LOSS_REASON_REQUIRED", "Record why the deal was lost");
  }
  if (input.result === "WON" && !hasText(input.wonEvidence)) {
    return fail(
      "EVIDENCE_REQUIRED",
      "Record how the customer confirmed (e.g. 'Accepted Q-2026-0007 v2 by email')",
    );
  }
  return ok();
}

export function checkReopen(input: {
  outcome: DealOutcome;
  hasReopenPermission: boolean;
}): RuleResult {
  if (input.outcome === "OPEN") return fail("NOT_CLOSED", "Deal is already open");
  if (!input.hasReopenPermission)
    return fail("FORBIDDEN", "You do not have permission to reopen deals");
  return ok();
}

function hasText(v: string | null | undefined): boolean {
  return typeof v === "string" && v.trim().length >= 3;
}

export interface DealValue {
  outcome: DealOutcome;
  value: Dec;
  currency: string;
  /** Stage probability 0–100 */
  probability: number;
}

/** Open pipeline value per currency (lost and won deals excluded). Never mixes currencies. */
export function openPipelineByCurrency(deals: ReadonlyArray<DealValue>): Record<string, Dec> {
  return sumByCurrency(
    deals
      .filter((d) => d.outcome === "OPEN")
      .map<Money>((d) => ({ amount: d.value, currency: d.currency })),
  );
}

/** Weighted pipeline: value × probability / 100, per currency. This is an ESTIMATE. */
export function weightedPipelineByCurrency(deals: ReadonlyArray<DealValue>): Record<string, Dec> {
  return sumByCurrency(
    deals
      .filter((d) => d.outcome === "OPEN")
      .map<Money>((d) => ({
        amount: d.value
          .times(Math.max(0, Math.min(100, Math.trunc(d.probability))))
          .dividedBy(new D(100)),
        currency: d.currency,
      })),
  );
}
