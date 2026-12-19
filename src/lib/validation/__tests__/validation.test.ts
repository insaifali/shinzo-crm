import { describe, expect, it } from "vitest";
import { amount, text } from "../common";
import { createContactSchema } from "../contact";
import { websiteInquirySchema } from "../lead";
import { createQuotationSchema } from "../quotation";
import { automationRuleSchema } from "../automation";

describe("validation", () => {
  it("amounts are strings with up to 4 decimals", () => {
    expect(amount.safeParse("50000").success).toBe(true);
    expect(amount.safeParse("1250.50").success).toBe(true);
    expect(amount.safeParse("-5").success).toBe(false);
    expect(amount.safeParse("1e9").success).toBe(false);
    expect(amount.safeParse("12.12345").success).toBe(false);
    expect(amount.safeParse(5000).success).toBe(false);
  });

  it("text strips control characters and keeps injection strings as plain text", () => {
    expect(text(100).parse("  hi\u0000there ")).toBe("hithere");
    expect(text(100).parse("' OR '1'='1")).toBe("' OR '1'='1");
    expect(text(10).parse("\u0000   \u0000")).toBe("");
    expect(text(5).safeParse("toolong").success).toBe(false);
  });

  it("contacts need an email or phone and reject unknown fields", () => {
    expect(createContactSchema.safeParse({ firstName: "John" }).success).toBe(false);
    expect(
      createContactSchema.safeParse({ firstName: "John", phone: "077 123 4567" }).success,
    ).toBe(true);
    expect(
      createContactSchema.safeParse({ firstName: "John", phone: "0771234567", organizationId: "x" })
        .success,
    ).toBe(false);
  });

  it("website form requires consent and cannot choose an organization", () => {
    const base = {
      name: "John",
      phone: "0771234567",
      message: "Social media packages?",
      consentToContact: true,
    };
    expect(websiteInquirySchema.safeParse(base).success).toBe(true);
    expect(websiteInquirySchema.safeParse({ ...base, consentToContact: false }).success).toBe(
      false,
    );
    expect(websiteInquirySchema.safeParse({ ...base, organizationId: "org-b" }).success).toBe(
      false,
    );
  });

  it("quotation lines validate discounts", () => {
    const q = {
      dealId: "0193f5a0-0000-7000-8000-000000000001",
      currency: "lkr",
      validUntil: "2027-01-15",
      lines: [
        {
          description: "SMM",
          quantity: "3",
          unitPrice: "45000",
          discountType: "PERCENT",
          discountValue: "150",
        },
      ],
    };
    expect(createQuotationSchema.safeParse(q).success).toBe(false);
    const ok = createQuotationSchema.parse({
      ...q,
      lines: [{ ...q.lines[0], discountValue: "10" }],
    });
    expect(ok.currency).toBe("LKR");
  });

  it("automation rules accept only allow-listed actions", () => {
    const rule = {
      name: "Follow up on unanswered quotation",
      trigger: "quote.follow_up_due",
      conditions: [{ field: "deal.status", operator: "equals", value: "open" }],
      actions: [
        {
          type: "create_task",
          assignee: "deal.owner_id",
          title: "Follow up on quotation",
          priority: "high",
        },
      ],
    };
    expect(automationRuleSchema.safeParse(rule).success).toBe(true);
    expect(
      automationRuleSchema.safeParse({ ...rule, actions: [{ type: "run_shell", cmd: "rm -rf /" }] })
        .success,
    ).toBe(false);
    expect(
      automationRuleSchema.safeParse({
        ...rule,
        conditions: [{ field: "__proto__.x", operator: "equals" }],
      }).success,
    ).toBe(false);
    expect(automationRuleSchema.safeParse({ ...rule, trigger: "anything" }).success).toBe(false);
  });
});
