import { expect, it } from "vitest";
import {
  createCompanySchema,
  createDealSchema,
  moveStageSchema,
  closeDealSchema,
  createTaskSchema,
  createNoteSchema,
  createLeadSchema,
  pagination,
  conditionSchema,
  qualifyLeadSchema,
  quoteLineSchema,
} from "..";

const id = "0193f5a0-0000-7000-8000-000000000001";
const deal = {
  title: "Campaign",
  pipelineId: id,
  stageId: id,
  value: "172870.00",
  currency: "lkr",
};
const task = { title: "Call", assigneeId: id, dueAt: "2026-12-23T10:00:00+05:30" };

it("rejects extra fields even in pagination, conditions and nested quote lines", () => {
  expect(pagination.parse({ limit: "10" }).limit).toBe(10);
  expect(pagination.safeParse({ organizationId: id }).success).toBe(false);
  expect(conditionSchema.safeParse({ field: "a".repeat(201), operator: "is_empty" }).success).toBe(
    false,
  );
  expect(
    conditionSchema.safeParse({ field: "deal.status", operator: "is_empty", role: "admin" })
      .success,
  ).toBe(false);
  const line = { description: "Photo", quantity: "1", unitPrice: "25000" };
  expect(quoteLineSchema.parse(line).discountType).toBe("NONE");
  for (const patch of [{ quantity: "0" }, { unitPrice: 25000 }, { total: "0" }])
    expect(quoteLineSchema.safeParse({ ...line, ...patch }).success).toBe(false);
});

it("normalizes company domains and rejects URLs and injected ownership", () => {
  expect(createCompanySchema.parse({ name: " Example ", domain: "Example.LK" })).toEqual({
    name: "Example",
    domain: "example.lk",
  });
  for (const patch of [
    { domain: "https://example.lk/path" },
    { name: "x".repeat(201) },
    { ownerId: id },
    { organizationId: id },
  ])
    expect(createCompanySchema.safeParse({ name: "Example", ...patch }).success).toBe(false);
});

it("requires a currency even for a zero lead budget and removes empty optional text", () => {
  const lead = { contactId: id, sourceKey: "manual" };
  expect(createLeadSchema.parse(lead).priority).toBe("NORMAL");
  expect(createLeadSchema.safeParse({ ...lead, budget: "0" }).success).toBe(false);
  expect(
    createLeadSchema.parse({ ...lead, budget: "0", budgetCurrency: "lkr", campaign: "  " })
      .campaign,
  ).toBeUndefined();
  expect(createLeadSchema.parse({ ...lead, campaign: " Winter " }).campaign).toBe("Winter");
  expect(qualifyLeadSchema.safeParse({ decision: "DISQUALIFIED", reason: " " }).success).toBe(
    false,
  );
});

it("accepts either customer link, decimal strings and valid calendar dates", () => {
  expect(createDealSchema.safeParse(deal).success).toBe(false);
  expect(createDealSchema.parse({ ...deal, companyId: id }).currency).toBe("LKR");
  const linked = { ...deal, contactId: id, expectedClose: "2027-01-01" };
  expect(createDealSchema.parse(linked).value).toBe("172870.00");
  for (const patch of [
    { value: 172870 },
    { value: "0.00001" },
    { value: "1".repeat(16) },
    { expectedClose: "2027-02-29" },
    { outcome: "WON" },
    { organizationId: id },
  ])
    expect(createDealSchema.safeParse({ ...linked, ...patch }).success).toBe(false);
});

it("separates stage moves from versioned human close decisions", () => {
  const move = { stageId: id, version: 1 };
  expect(moveStageSchema.parse(move)).toEqual(move);
  for (const patch of [{ stageId: "bad" }, { version: 0 }, { version: 1.5 }, { result: "WON" }])
    expect(moveStageSchema.safeParse({ ...move, ...patch }).success).toBe(false);
  const won = { result: "WON", version: 1, wonEvidence: "Accepted Q-2026-0001 v1 on WhatsApp" };
  const lost = { result: "LOST", version: 2, lossReason: "Budget" };
  expect(closeDealSchema.parse(won)).toEqual(won);
  expect(closeDealSchema.parse(lost)).toEqual(lost);
  for (const input of [
    { ...won, actor: "USER" },
    { ...won, wonEvidence: "  " },
    { ...lost, lossReason: "no" },
    { ...won, version: undefined },
    { ...lost, wonEvidence: "yes" },
    { ...lost, lossReason: "x".repeat(501) },
  ])
    expect(closeDealSchema.safeParse(input).success).toBe(false);
});

it("requires a linked, assigned task with an unambiguous due time", () => {
  expect(createTaskSchema.safeParse(task).success).toBe(false);
  const linked = { ...task, leadId: id };
  expect(createTaskSchema.parse(linked).priority).toBe("NORMAL");
  for (const patch of [
    { dueAt: "2026-12-23T10:00:00" },
    { assigneeId: undefined },
    { source: "AUTOMATION" },
    { status: "COMPLETED" },
    { occurrenceKey: "fake" },
    { description: "x".repeat(5001) },
  ])
    expect(createTaskSchema.safeParse({ ...linked, ...patch }).success).toBe(false);
});

it("keeps linked notes as bounded plain text and rejects forged authors", () => {
  const note = { dealId: id, summary: "<b>Call</b>\u0000" };
  expect(createNoteSchema.parse(note).summary).toBe("<b>Call</b>");
  for (const patch of [
    { dealId: undefined },
    { summary: "  " },
    { summary: "x".repeat(1001) },
    { actorId: id },
  ])
    expect(createNoteSchema.safeParse({ ...note, ...patch }).success).toBe(false);
});
