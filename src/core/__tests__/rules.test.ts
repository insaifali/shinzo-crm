import { describe, expect, it } from "vitest";
import { checkLeadTransition } from "../lead-rules";
import {
  checkClose,
  checkReopen,
  checkStageMove,
  openPipelineByCurrency,
  weightedPipelineByCurrency,
} from "../deal-rules";
import { checkCanSend, checkQuoteTransition, contentHash, editBehaviour } from "../quotation-rules";
import { D } from "../money";

describe("lead rules", () => {
  it("automation can capture but not qualify", () => {
    expect(
      checkLeadTransition({ from: "NEW", to: "QUALIFIED", actor: "AUTOMATION" }),
    ).toMatchObject({
      ok: false,
      code: "HUMAN_DECISION_REQUIRED",
    });
    expect(checkLeadTransition({ from: "NEW", to: "QUALIFIED", actor: "USER" })).toEqual({
      ok: true,
    });
  });

  it("disqualifying needs a reason", () => {
    expect(
      checkLeadTransition({ from: "CONTACTED", to: "DISQUALIFIED", actor: "USER" }),
    ).toMatchObject({
      code: "REASON_REQUIRED",
    });
    expect(
      checkLeadTransition({
        from: "CONTACTED",
        to: "DISQUALIFIED",
        actor: "USER",
        reason: "Outside service area",
      }),
    ).toEqual({ ok: true });
  });

  it("only qualified leads convert", () => {
    expect(checkLeadTransition({ from: "NEW", to: "CONVERTED", actor: "USER" })).toMatchObject({
      code: "INVALID_TRANSITION",
    });
    expect(checkLeadTransition({ from: "QUALIFIED", to: "CONVERTED", actor: "USER" }).ok).toBe(
      true,
    );
  });

  it("a converted lead cannot convert again", () => {
    expect(
      checkLeadTransition({ from: "CONVERTED", to: "CONVERTED", actor: "USER" }),
    ).toMatchObject({
      code: "NO_CHANGE",
    });
  });
});

describe("deal rules", () => {
  const discovery = { id: "s1", pipelineId: "p1", stageType: "OPEN" as const };
  const negotiation = { id: "s5", pipelineId: "p1", stageType: "OPEN" as const };
  const won = { id: "s6", pipelineId: "p1", stageType: "WON" as const };

  it("open stages move forward and backward", () => {
    expect(checkStageMove({ outcome: "OPEN", from: discovery, to: negotiation }).ok).toBe(true);
    expect(checkStageMove({ outcome: "OPEN", from: negotiation, to: discovery }).ok).toBe(true);
  });

  it("won/lost are reached only through Close deal", () => {
    expect(checkStageMove({ outcome: "OPEN", from: negotiation, to: won })).toMatchObject({
      code: "USE_CLOSE_ACTION",
    });
  });

  it("closed deals don't move", () => {
    expect(checkStageMove({ outcome: "WON", from: negotiation, to: discovery })).toMatchObject({
      code: "DEAL_CLOSED",
    });
  });

  it("closing requires a human and evidence/reason", () => {
    expect(
      checkClose({
        outcome: "OPEN",
        result: "WON",
        actor: "AUTOMATION",
        wonEvidence: "x".repeat(10),
      }),
    ).toMatchObject({
      code: "HUMAN_DECISION_REQUIRED",
    });
    expect(checkClose({ outcome: "OPEN", result: "LOST", actor: "USER" })).toMatchObject({
      code: "LOSS_REASON_REQUIRED",
    });
    expect(checkClose({ outcome: "OPEN", result: "WON", actor: "USER" })).toMatchObject({
      code: "EVIDENCE_REQUIRED",
    });
    expect(
      checkClose({
        outcome: "OPEN",
        result: "WON",
        actor: "USER",
        wonEvidence: "Accepted Q-2026-0001 v1 on WhatsApp",
      }).ok,
    ).toBe(true);
  });

  it("reopening needs permission", () => {
    expect(checkReopen({ outcome: "LOST", hasReopenPermission: false })).toMatchObject({
      code: "FORBIDDEN",
    });
    expect(checkReopen({ outcome: "LOST", hasReopenPermission: true }).ok).toBe(true);
  });

  it("pipeline totals exclude lost deals and never mix currencies", () => {
    const deals = [
      { outcome: "OPEN" as const, value: new D("172870"), currency: "LKR", probability: 50 },
      { outcome: "OPEN" as const, value: new D("100000"), currency: "LKR", probability: 25 },
      { outcome: "LOST" as const, value: new D("999999"), currency: "LKR", probability: 0 },
      { outcome: "OPEN" as const, value: new D("1200"), currency: "USD", probability: 10 },
    ];
    const open = openPipelineByCurrency(deals);
    expect(open.LKR?.toFixed(2)).toBe("272870.00");
    expect(open.USD?.toFixed(2)).toBe("1200.00");
    const weighted = weightedPipelineByCurrency(deals);
    expect(weighted.LKR?.toFixed(2)).toBe("111435.00"); // 86,435 + 25,000
    expect(weighted.USD?.toFixed(2)).toBe("120.00");
  });
});

describe("quotation rules", () => {
  it("draft goes to approval only when required", () => {
    expect(
      checkQuoteTransition({ from: "DRAFT", to: "APPROVED", approvalRequired: true }),
    ).toMatchObject({
      code: "APPROVAL_REQUIRED",
    });
    expect(
      checkQuoteTransition({ from: "DRAFT", to: "APPROVED", approvalRequired: false }).ok,
    ).toBe(true);
    expect(
      checkQuoteTransition({ from: "DRAFT", to: "PENDING_APPROVAL", approvalRequired: true }).ok,
    ).toBe(true);
  });

  it("sent quotations are never edited in place", () => {
    expect(editBehaviour("DRAFT")).toBe("EDIT_IN_PLACE");
    expect(editBehaviour("PENDING_APPROVAL")).toBe("RETURN_TO_DRAFT");
    expect(editBehaviour("APPROVED")).toBe("NEW_VERSION");
    expect(editBehaviour("SENT")).toBe("NEW_VERSION");
    expect(editBehaviour("ACCEPTED")).toBe("NOT_ALLOWED");
  });

  it("approval binds to the exact content", () => {
    const v1 = contentHash({ lines: [{ qty: "3", price: "45000" }], currency: "LKR" });
    const sameDifferentOrder = contentHash({
      currency: "LKR",
      lines: [{ price: "45000", qty: "3" }],
    });
    const edited = contentHash({ lines: [{ qty: "4", price: "45000" }], currency: "LKR" });
    expect(v1).toBe(sameDifferentOrder);
    expect(v1).not.toBe(edited);

    const base = {
      status: "APPROVED" as const,
      approvalRequired: true,
      validUntil: "2027-01-15",
      today: "2026-12-19",
    };
    expect(checkCanSend({ ...base, contentHash: v1, approvedHash: v1 }).ok).toBe(true);
    expect(checkCanSend({ ...base, contentHash: edited, approvedHash: v1 })).toMatchObject({
      code: "APPROVAL_STALE",
    });
    expect(
      checkCanSend({ ...base, contentHash: v1, approvedHash: v1, validUntil: "2026-12-01" }),
    ).toMatchObject({
      code: "EXPIRED",
    });
    expect(
      checkCanSend({ ...base, status: "DRAFT", contentHash: v1, approvedHash: v1 }),
    ).toMatchObject({
      code: "NOT_APPROVED",
    });
  });
});
