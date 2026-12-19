import { describe, expect, it } from "vitest";
import {
  actionKey,
  canCascade,
  evaluateConditions,
  occurrenceKey,
  readPath,
  retryDelayMs,
} from "../automation";

// Spec §8 example: "Follow up on unanswered quotation"
const conditions = [
  { field: "deal.status", operator: "equals" as const, value: "open" },
  { field: "quote.response_received", operator: "equals" as const, value: false },
];

describe("evaluateConditions", () => {
  it("creates the follow-up when the deal is open and no reply arrived", () => {
    expect(
      evaluateConditions(conditions, {
        deal: { status: "open" },
        quote: { response_received: false },
      }),
    ).toBe(true);
  });

  it("suppresses it if a reply arrived before the timer fired", () => {
    expect(
      evaluateConditions(conditions, {
        deal: { status: "open" },
        quote: { response_received: true },
      }),
    ).toBe(false);
  });

  it("suppresses it if the deal closed", () => {
    expect(
      evaluateConditions(conditions, {
        deal: { status: "won" },
        quote: { response_received: false },
      }),
    ).toBe(false);
  });

  it("missing fields fail closed", () => {
    expect(evaluateConditions(conditions, { deal: {} })).toBe(false);
    expect(evaluateConditions([{ field: "x", operator: "not_equals", value: 1 }], {})).toBe(false);
  });

  it("numeric and list operators", () => {
    const facts = { lead: { age_hours: 30, source: "whatsapp", tags: [] } };
    expect(
      evaluateConditions([{ field: "lead.age_hours", operator: "gt", value: 24 }], facts),
    ).toBe(true);
    expect(
      evaluateConditions([{ field: "lead.age_hours", operator: "gt", value: "24" }], facts),
    ).toBe(false);
    expect(
      evaluateConditions(
        [{ field: "lead.source", operator: "in", value: ["whatsapp", "email"] }],
        facts,
      ),
    ).toBe(true);
    expect(evaluateConditions([{ field: "lead.tags", operator: "is_empty" }], facts)).toBe(true);
  });

  it("does not read inherited properties", () => {
    expect(readPath({}, "constructor")).toBeUndefined();
    expect(readPath({ a: {} }, "a.__proto__")).toBeUndefined();
  });
});

describe("idempotency and safety", () => {
  it("action keys are stable and distinct", () => {
    expect(actionKey("r1", 2, "e1", 0)).toBe(actionKey("r1", 2, "e1", 0));
    expect(actionKey("r1", 2, "e1", 0)).not.toBe(actionKey("r1", 3, "e1", 0));
    expect(actionKey("r1", 2, "e1", 0)).toHaveLength(64);
  });

  it("occurrence keys", () => {
    expect(occurrenceKey("quote-follow-up", "ver_123", 1)).toBe("quote-follow-up:ver_123:1");
  });

  it("stops rule loops at depth 3", () => {
    expect(canCascade(2)).toBe(true);
    expect(canCascade(3)).toBe(false);
  });

  it("backs off exponentially, capped at one hour", () => {
    expect(retryDelayMs(0)).toBe(30_000);
    expect(retryDelayMs(3)).toBe(240_000);
    expect(retryDelayMs(20)).toBe(3_600_000);
  });
});
