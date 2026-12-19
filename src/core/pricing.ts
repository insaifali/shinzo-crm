/**
 * Quotation pricing (SYSTEM.md §6.2). Deterministic: same input → same totals.
 *
 * Per line:
 *   subtotal = round(quantity × unitPrice)
 *   discount = PERCENT: round(subtotal × pct / 100) | FIXED: round(value)  (never > subtotal)
 *   tax      = round((subtotal − discount) × taxRate / 100)               (tax-exclusive prices)
 *   total    = subtotal − discount + tax
 * Quote totals are sums of the already-rounded line values, so the PDF always adds up.
 */
import { D, type Dec, dec, roundMoney, assertCurrency } from "./money";

export type DiscountType = "NONE" | "PERCENT" | "FIXED";

export interface QuoteLineInput {
  description: string;
  quantity: string;
  unitPrice: string;
  /** Catalog price at the time of quoting; used to detect manual price overrides. */
  catalogUnitPrice?: string | null;
  discountType: DiscountType;
  discountValue: string;
  taxRatePercent: string;
}

export interface QuoteLineResult {
  description: string;
  quantity: Dec;
  unitPrice: Dec;
  lineSubtotal: Dec;
  lineDiscount: Dec;
  lineTax: Dec;
  lineTotal: Dec;
  /** Effective discount as % of subtotal (for approval checks) */
  effectiveDiscountPercent: Dec;
  priceOverridden: boolean;
}

export interface QuoteTotals {
  currency: string;
  lines: QuoteLineResult[];
  subtotal: Dec;
  discountTotal: Dec;
  taxTotal: Dec;
  total: Dec;
}

export class PricingError extends Error {
  constructor(
    public readonly code: string,
    public readonly lineIndex: number | null,
    message: string,
  ) {
    super(message);
    this.name = "PricingError";
  }
}

const HUNDRED = new D(100);

export function calculateLine(line: QuoteLineInput, currency: string, index = 0): QuoteLineResult {
  const quantity = dec(line.quantity);
  const unitPrice = dec(line.unitPrice);
  const discountValue = dec(line.discountValue || "0");
  const taxRate = dec(line.taxRatePercent || "0");

  if (quantity.lte(0))
    throw new PricingError("QUANTITY_NOT_POSITIVE", index, "Quantity must be > 0");
  if (unitPrice.lt(0))
    throw new PricingError("NEGATIVE_PRICE", index, "Unit price cannot be negative");
  if (taxRate.lt(0) || taxRate.gt(100))
    throw new PricingError("INVALID_TAX_RATE", index, "Tax rate must be 0–100%");
  if (discountValue.lt(0))
    throw new PricingError("NEGATIVE_DISCOUNT", index, "Discount cannot be negative");

  const lineSubtotal = roundMoney(quantity.times(unitPrice), currency);

  let lineDiscount = new D(0);
  if (line.discountType === "PERCENT") {
    if (discountValue.gt(100))
      throw new PricingError("DISCOUNT_OVER_100", index, "Discount cannot exceed 100%");
    lineDiscount = roundMoney(lineSubtotal.times(discountValue).dividedBy(HUNDRED), currency);
  } else if (line.discountType === "FIXED") {
    lineDiscount = roundMoney(discountValue, currency);
    if (lineDiscount.gt(lineSubtotal))
      throw new PricingError("DISCOUNT_OVER_SUBTOTAL", index, "Discount exceeds line subtotal");
  }

  const taxable = lineSubtotal.minus(lineDiscount);
  const lineTax = roundMoney(taxable.times(taxRate).dividedBy(HUNDRED), currency);
  const lineTotal = taxable.plus(lineTax);

  const effectiveDiscountPercent = lineSubtotal.isZero()
    ? new D(0)
    : lineDiscount.dividedBy(lineSubtotal).times(HUNDRED).toDecimalPlaces(4);

  const priceOverridden =
    line.catalogUnitPrice != null && !dec(line.catalogUnitPrice).equals(unitPrice);

  return {
    description: line.description,
    quantity,
    unitPrice,
    lineSubtotal,
    lineDiscount,
    lineTax,
    lineTotal,
    effectiveDiscountPercent,
    priceOverridden,
  };
}

export function calculateQuote(
  lines: ReadonlyArray<QuoteLineInput>,
  currency: string,
): QuoteTotals {
  assertCurrency(currency);
  if (lines.length === 0)
    throw new PricingError("NO_LINES", null, "A quotation needs at least one line");
  const results = lines.map((l, i) => calculateLine(l, currency, i));
  const sum = (pick: (r: QuoteLineResult) => Dec) =>
    results.reduce((acc, r) => acc.plus(pick(r)), new D(0));
  return {
    currency,
    lines: results,
    subtotal: sum((r) => r.lineSubtotal),
    discountTotal: sum((r) => r.lineDiscount),
    taxTotal: sum((r) => r.lineTax),
    total: sum((r) => r.lineTotal),
  };
}

export interface ApprovalPolicyInput {
  currency: string;
  maxDiscountPercent: string;
  maxTotalWithoutApproval?: string | null;
  requireApprovalOnPriceEdit: boolean;
}

export type ApprovalReason =
  "NO_POLICY_FOR_CURRENCY" | "DISCOUNT_ABOVE_LIMIT" | "PRICE_OVERRIDDEN" | "TOTAL_ABOVE_LIMIT";

/**
 * Does this quote need a human approver? Fails safe: no policy → approval required.
 */
export function approvalRequirement(
  quote: QuoteTotals,
  policy: ApprovalPolicyInput | null | undefined,
): { required: boolean; reasons: ApprovalReason[] } {
  if (!policy || policy.currency !== quote.currency) {
    return { required: true, reasons: ["NO_POLICY_FOR_CURRENCY"] };
  }
  const reasons: ApprovalReason[] = [];
  const maxDiscount = dec(policy.maxDiscountPercent);
  if (quote.lines.some((l) => l.effectiveDiscountPercent.gt(maxDiscount))) {
    reasons.push("DISCOUNT_ABOVE_LIMIT");
  }
  if (policy.requireApprovalOnPriceEdit && quote.lines.some((l) => l.priceOverridden)) {
    reasons.push("PRICE_OVERRIDDEN");
  }
  if (
    policy.maxTotalWithoutApproval != null &&
    quote.total.gt(dec(policy.maxTotalWithoutApproval))
  ) {
    reasons.push("TOTAL_ABOVE_LIMIT");
  }
  return { required: reasons.length > 0, reasons };
}
