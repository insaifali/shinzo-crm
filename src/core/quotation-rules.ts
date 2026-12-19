/**
 * Quotation version state machine (SYSTEM.md §6.5, spec §6.8).
 * - Approval binds to an exact version via contentHash.
 * - Editing an APPROVED/SENT version never changes it: a new version is created.
 * - Sent versions are immutable.
 */
import { createHash } from "node:crypto";
import { type RuleResult, fail, ok } from "./result";

export type QuotationStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "SENT"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "SUPERSEDED"
  | "CANCELLED";

export const QUOTE_TRANSITIONS: Readonly<Record<QuotationStatus, readonly QuotationStatus[]>> = {
  DRAFT: ["PENDING_APPROVAL", "APPROVED", "CANCELLED"],
  PENDING_APPROVAL: ["APPROVED", "DRAFT", "CANCELLED"],
  APPROVED: ["SENT", "SUPERSEDED", "CANCELLED"],
  SENT: ["ACCEPTED", "REJECTED", "EXPIRED", "SUPERSEDED"],
  ACCEPTED: [],
  REJECTED: [],
  EXPIRED: [],
  SUPERSEDED: [],
  CANCELLED: [],
};

export function checkQuoteTransition(input: {
  from: QuotationStatus;
  to: QuotationStatus;
  approvalRequired: boolean;
}): RuleResult {
  const { from, to, approvalRequired } = input;
  if (!QUOTE_TRANSITIONS[from].includes(to)) {
    return fail("INVALID_TRANSITION", `A quotation cannot move from ${from} to ${to}`);
  }
  if (from === "DRAFT" && to === "APPROVED" && approvalRequired) {
    return fail("APPROVAL_REQUIRED", "This quotation needs approval before it can be sent");
  }
  if (from === "DRAFT" && to === "PENDING_APPROVAL" && !approvalRequired) {
    return fail("APPROVAL_NOT_REQUIRED", "This quotation does not need approval");
  }
  return ok();
}

/** What happens when someone edits a version in this status. */
export function editBehaviour(
  status: QuotationStatus,
): "EDIT_IN_PLACE" | "RETURN_TO_DRAFT" | "NEW_VERSION" | "NOT_ALLOWED" {
  switch (status) {
    case "DRAFT":
      return "EDIT_IN_PLACE";
    case "PENDING_APPROVAL":
      return "RETURN_TO_DRAFT"; // pending approval is invalidated
    case "APPROVED":
    case "SENT":
      return "NEW_VERSION";
    default:
      return "NOT_ALLOWED";
  }
}

export interface SendCheckInput {
  status: QuotationStatus;
  contentHash: string;
  /** contentHash recorded on the latest APPROVED decision, if any */
  approvedHash: string | null;
  approvalRequired: boolean;
  /** YYYY-MM-DD */
  validUntil: string;
  /** YYYY-MM-DD in the organization's timezone */
  today: string;
}

export function checkCanSend(input: SendCheckInput): RuleResult {
  if (input.status !== "APPROVED")
    return fail("NOT_APPROVED", "Only an approved quotation can be sent");
  if (input.approvalRequired && input.approvedHash !== input.contentHash) {
    return fail("APPROVAL_STALE", "The quotation changed after approval. Request approval again.");
  }
  if (input.validUntil < input.today) return fail("EXPIRED", "The validity date has passed");
  return ok();
}

/** Stable JSON: object keys sorted, so the same content always gives the same hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function contentHash(content: unknown): string {
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}
