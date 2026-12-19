import { it, expect } from "vitest";
import {
  addBusinessDays,
  assertSameCurrency,
  can,
  canAccessRecord,
  checkClose,
  checkReopen,
  checkStageMove,
  checkQuoteTransition,
  D,
  evaluateCondition,
  followUpCompliance,
  formatDocumentNumber,
  invoiceStatusFor,
  isoWeekday,
  mergeGrants,
  minutesBetween,
  percentLabel,
  resolveIdentity,
  retryDelayMs,
  toStorage,
} from "..";

it("denies absent capabilities and distinguishes team, shared and unrelated records", () => {
  const grants = mergeGrants([{ capability: "leads.read", scope: "team" }]);
  const viewer = { membershipId: "sales", teamId: null };
  const record = { ownerId: "other", ownerTeamId: null };
  expect(can(grants, "leads.read")).toBe(true);
  expect(can(grants, "leads.assign")).toBe(false);
  expect(canAccessRecord(grants, "leads.assign", viewer, record)).toBe(false);
  expect(canAccessRecord(grants, "leads.read", viewer, record)).toBe(false);
  expect(canAccessRecord(grants, "leads.read", viewer, { ...record, sharedWith: ["sales"] })).toBe(
    true,
  );
  expect(canAccessRecord(grants, "leads.read", viewer, { ...record, ownerId: "sales" })).toBe(true);
});

it("rejects cross-pipeline moves and repeated close or reopen actions", () => {
  const from = { id: "first", pipelineId: "p", stageType: "OPEN" as const };
  expect(
    checkStageMove({ outcome: "OPEN", from, to: { ...from, id: "second", pipelineId: "other" } }),
  ).toMatchObject({ code: "WRONG_PIPELINE" });
  expect(checkStageMove({ outcome: "OPEN", from, to: from })).toMatchObject({ code: "NO_CHANGE" });
  expect(checkClose({ outcome: "WON", actor: "USER", result: "LOST" })).toMatchObject({
    code: "ALREADY_CLOSED",
  });
  expect(checkReopen({ outcome: "OPEN", hasReopenPermission: true })).toMatchObject({
    code: "NOT_CLOSED",
  });
});

it("blocks skipped quotation steps and unnecessary approval requests", () => {
  expect(
    checkQuoteTransition({ from: "DRAFT", to: "SENT", approvalRequired: false }),
  ).toMatchObject({ code: "INVALID_TRANSITION" });
  expect(
    checkQuoteTransition({ from: "DRAFT", to: "PENDING_APPROVAL", approvalRequired: false }),
  ).toMatchObject({ code: "APPROVAL_NOT_REQUIRED" });
});

it("keeps provider-specific identities separate", () => {
  for (const channel of ["INSTAGRAM", "OTHER"] as const) {
    const incoming = { channel, value: "same" };
    const known = { ...incoming, contactId: "one", verified: true };
    expect(resolveIdentity([incoming], [{ ...known, providerAccountId: "different" }]).kind).toBe(
      "NEW",
    );
    expect(resolveIdentity([incoming], [known]).kind).toBe("MATCH");
  }
});

it("preserves decimal storage and rejects mixed currencies and invalid sequences", () => {
  expect(toStorage("1250.50")).toBe("1250.5000");
  expect(() => assertSameCurrency("LKR", "USD")).toThrow("Currency mismatch");
  expect(() => formatDocumentNumber("Q", 2026, 0)).toThrow();
  expect(() => formatDocumentNumber("INV", 1999, 1)).toThrow();
});

it("marks an unpaid invoice overdue only after the due date", () => {
  const state = { total: new D(10), paid: new D(0), today: "2027-01-05", hadRefund: false };
  expect(invoiceStatusFor({ ...state, dueDate: state.today })).toBe("ISSUED");
  expect(invoiceStatusFor({ ...state, dueDate: null })).toBe("ISSUED");
  expect(invoiceStatusFor({ ...state, dueDate: "2027-01-04" })).toBe("OVERDUE");
});

it("reports on-time follow-ups and whole elapsed minutes", () => {
  expect(percentLabel(followUpCompliance([]))).toBe("N/A");
  expect(
    percentLabel(followUpCompliance([{ completedOnTime: true }, { completedOnTime: false }])),
  ).toBe("50.0%");
  expect(minutesBetween(new Date(0), new Date(119999))).toBe(1);
});

it("guards against invalid calendar input and endless business-day searches", () => {
  expect(() => isoWeekday("12/31/26")).toThrow();
  const cal = { workingDays: [1], holidays: [] };
  expect(() => addBusinessDays("2026-12-01", -1, cal)).toThrow();
  expect(() => addBusinessDays("2026-12-01", 1, { ...cal, workingDays: [] })).toThrow();
  expect(() => addBusinessDays("2026-12-01", 1, { ...cal, workingDays: [8] })).toThrow();
});

it("checks strict and inclusive comparisons at equality", () => {
  for (const operator of ["gt", "gte", "lt", "lte"] as const) {
    expect(evaluateCondition({ field: "n", operator, value: 5 }, { n: 5 })).toBe(
      operator === "gte" || operator === "lte",
    );
    expect(evaluateCondition({ field: "n", operator, value: "5" }, { n: 5 })).toBe(false);
  }
  expect(() => retryDelayMs(-1)).toThrow();
});

it("handles empty arrays, missing nested fields and exclusion lists", () => {
  expect(evaluateCondition({ field: "tags", operator: "is_not_empty" }, { tags: [] })).toBe(false);
  expect(evaluateCondition({ field: "tags", operator: "is_not_empty" }, { tags: ["a"] })).toBe(
    true,
  );
  const condition = { field: "deal.status", operator: "not_in" as const, value: ["won", "lost"] };
  expect(evaluateCondition(condition, { deal: null })).toBe(false);
  expect(evaluateCondition(condition, { deal: { status: "open" } })).toBe(true);
  expect(evaluateCondition(condition, { deal: { status: "lost" } })).toBe(false);
  expect(evaluateCondition({ ...condition, value: "lost" }, { deal: { status: "open" } })).toBe(
    false,
  );
});
