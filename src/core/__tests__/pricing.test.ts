import { describe, expect, it } from "vitest";
import {
  PricingError,
  approvalRequirement,
  calculateLine,
  calculateQuote,
  type QuoteLineInput,
} from "../pricing";

// Worked example from SYSTEM.md §6.2 — John's restaurant, quoted by Sarah.
const johnsQuote: QuoteLineInput[] = [
  {
    description: "Social media management (monthly)",
    quantity: "3",
    unitPrice: "45000",
    catalogUnitPrice: "45000",
    discountType: "PERCENT",
    discountValue: "10",
    taxRatePercent: "18",
  },
  {
    description: "Content photo shoot",
    quantity: "1",
    unitPrice: "25000",
    catalogUnitPrice: "25000",
    discountType: "NONE",
    discountValue: "0",
    taxRatePercent: "18",
  },
];

describe("calculateQuote — worked example", () => {
  const q = calculateQuote(johnsQuote, "LKR");

  it("line 1: 3 × 45,000 = 135,000; 10% off = 13,500; VAT 18% on 121,500 = 21,870; total 143,370", () => {
    const l = q.lines[0]!;
    expect(l.lineSubtotal.toFixed(2)).toBe("135000.00");
    expect(l.lineDiscount.toFixed(2)).toBe("13500.00");
    expect(l.lineTax.toFixed(2)).toBe("21870.00");
    expect(l.lineTotal.toFixed(2)).toBe("143370.00");
  });

  it("line 2: 25,000 + VAT 4,500 = 29,500", () => {
    expect(q.lines[1]!.lineTotal.toFixed(2)).toBe("29500.00");
  });

  it("quote totals add up from rounded lines", () => {
    expect(q.subtotal.toFixed(2)).toBe("160000.00");
    expect(q.discountTotal.toFixed(2)).toBe("13500.00");
    expect(q.taxTotal.toFixed(2)).toBe("26370.00");
    expect(q.total.toFixed(2)).toBe("172870.00");
  });
});

describe("calculateLine — rounding and validation", () => {
  const base: QuoteLineInput = {
    description: "x",
    quantity: "1",
    unitPrice: "0",
    discountType: "NONE",
    discountValue: "0",
    taxRatePercent: "0",
  };

  it("rounds each step half-up to cents", () => {
    // 3 × 33.335 = 100.005 → 100.01 ; tax 18% = 18.0018 → 18.00
    const l = calculateLine(
      { ...base, quantity: "3", unitPrice: "33.335", taxRatePercent: "18" },
      "LKR",
    );
    expect(l.lineSubtotal.toFixed(2)).toBe("100.01");
    expect(l.lineTax.toFixed(2)).toBe("18.00");
    expect(l.lineTotal.toFixed(2)).toBe("118.01");
  });

  it("supports fixed discounts and reports the effective %", () => {
    const l = calculateLine(
      { ...base, unitPrice: "50000", discountType: "FIXED", discountValue: "7500" },
      "LKR",
    );
    expect(l.lineDiscount.toFixed(2)).toBe("7500.00");
    expect(l.effectiveDiscountPercent.toFixed(2)).toBe("15.00");
  });

  it.each([
    [{ quantity: "0" }, "QUANTITY_NOT_POSITIVE"],
    [{ quantity: "-1" }, "QUANTITY_NOT_POSITIVE"],
    [{ unitPrice: "-5" }, "NEGATIVE_PRICE"],
    [{ discountType: "PERCENT", discountValue: "101" }, "DISCOUNT_OVER_100"],
    [{ unitPrice: "100", discountType: "FIXED", discountValue: "150" }, "DISCOUNT_OVER_SUBTOTAL"],
    [{ taxRatePercent: "150" }, "INVALID_TAX_RATE"],
  ] as const)("rejects %o with %s", (patch, code) => {
    expect(() =>
      calculateLine({ ...base, unitPrice: "100", ...patch } as QuoteLineInput, "LKR"),
    ).toThrow(expect.objectContaining({ code }));
  });

  it("rejects an empty quote", () => {
    expect(() => calculateQuote([], "LKR")).toThrow(PricingError);
  });
});

describe("approvalRequirement", () => {
  const policy = {
    currency: "LKR",
    maxDiscountPercent: "10",
    maxTotalWithoutApproval: "500000",
    requireApprovalOnPriceEdit: true,
  };

  it("John's quote (10% discount, catalog prices) needs no approval", () => {
    expect(approvalRequirement(calculateQuote(johnsQuote, "LKR"), policy)).toEqual({
      required: false,
      reasons: [],
    });
  });

  it("a 15% discount needs approval", () => {
    const lines = [{ ...johnsQuote[0]!, discountValue: "15" }];
    expect(approvalRequirement(calculateQuote(lines, "LKR"), policy).reasons).toContain(
      "DISCOUNT_ABOVE_LIMIT",
    );
  });

  it("a manually changed price needs approval", () => {
    const lines = [{ ...johnsQuote[0]!, unitPrice: "40000" }];
    expect(approvalRequirement(calculateQuote(lines, "LKR"), policy).reasons).toContain(
      "PRICE_OVERRIDDEN",
    );
  });

  it("a large total needs approval", () => {
    const lines = [{ ...johnsQuote[0]!, quantity: "12" }];
    expect(approvalRequirement(calculateQuote(lines, "LKR"), policy).reasons).toContain(
      "TOTAL_ABOVE_LIMIT",
    );
  });

  it("fails safe: no policy for the currency → approval required", () => {
    expect(approvalRequirement(calculateQuote(johnsQuote, "LKR"), null).required).toBe(true);
    expect(
      approvalRequirement(calculateQuote(johnsQuote, "LKR"), { ...policy, currency: "USD" })
        .reasons,
    ).toEqual(["NO_POLICY_FOR_CURRENCY"]);
  });
});

it("rejects a negative discount before calculating tax", () => {
  expect(() => calculateLine({ ...johnsQuote[0]!, discountValue: "-0.01" }, "LKR")).toThrow(
    "Discount cannot be negative",
  );
});

it("handles a free line without dividing by zero", () => {
  const free = calculateLine(
    { ...johnsQuote[0]!, unitPrice: "0", discountValue: "", taxRatePercent: "" },
    "LKR",
  );
  expect(free.lineTotal.isZero()).toBe(true);
  expect(free.effectiveDiscountPercent.isZero()).toBe(true);
});
