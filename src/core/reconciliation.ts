/**
 * Invoice payment reconciliation (SYSTEM.md §6.6, spec §6.9).
 * - Only VERIFIED provider events can change a balance (never a redirect or screenshot).
 * - A provider transaction is applied at most once (idempotent).
 * - Anything that doesn't match exactly is QUARANTINED for finance to review.
 */
import { D, type Dec, dec, roundMoney } from "./money";

export type InvoiceStatus =
  "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "VOID" | "REFUNDED";
export type PaymentKind = "PAYMENT" | "REFUND" | "REVERSAL";

export interface InvoiceState {
  invoiceNumber: string;
  currency: string;
  total: Dec;
  status: InvoiceStatus;
  /** YYYY-MM-DD or null */
  dueDate: string | null;
  /** Transactions already applied (status SUCCEEDED) */
  applied: ReadonlyArray<{ providerTransactionId: string; kind: PaymentKind; amount: Dec }>;
}

export interface PaymentEvent {
  providerTransactionId: string;
  kind: PaymentKind;
  amount: string;
  currency: string;
  /** Invoice number the provider says this is for */
  invoiceReference: string;
  /** true only after signature verification AND/OR provider lookup */
  verified: boolean;
}

export type QuarantineReason =
  | "UNVERIFIED_EVENT"
  | "CURRENCY_MISMATCH"
  | "REFERENCE_MISMATCH"
  | "INVOICE_NOT_PAYABLE"
  | "NON_POSITIVE_AMOUNT"
  | "OVERPAYMENT"
  | "REFUND_EXCEEDS_PAID";

export type ReconcileResult =
  | { outcome: "DUPLICATE" }
  | { outcome: "QUARANTINED"; reason: QuarantineReason }
  | { outcome: "APPLIED"; amountPaid: Dec; balance: Dec; status: InvoiceStatus };

export function amountPaid(invoice: Pick<InvoiceState, "applied">): Dec {
  return invoice.applied.reduce(
    (acc, p) => (p.kind === "PAYMENT" ? acc.plus(p.amount) : acc.minus(p.amount)),
    new D(0),
  );
}

export function invoiceStatusFor(input: {
  total: Dec;
  paid: Dec;
  dueDate: string | null;
  today: string;
  hadRefund: boolean;
}): InvoiceStatus {
  const { total, paid, dueDate, today, hadRefund } = input;
  if (paid.gte(total) && total.gt(0)) return "PAID";
  if (paid.isZero() && hadRefund) return "REFUNDED";
  const overdue = dueDate !== null && dueDate < today;
  if (paid.gt(0)) return overdue ? "OVERDUE" : "PARTIALLY_PAID";
  return overdue ? "OVERDUE" : "ISSUED";
}

export function reconcilePayment(
  invoice: InvoiceState,
  event: PaymentEvent,
  today: string,
): ReconcileResult {
  if (invoice.applied.some((p) => p.providerTransactionId === event.providerTransactionId)) {
    return { outcome: "DUPLICATE" };
  }
  if (!event.verified) return { outcome: "QUARANTINED", reason: "UNVERIFIED_EVENT" };
  if (event.currency !== invoice.currency)
    return { outcome: "QUARANTINED", reason: "CURRENCY_MISMATCH" };
  if (event.invoiceReference !== invoice.invoiceNumber) {
    return { outcome: "QUARANTINED", reason: "REFERENCE_MISMATCH" };
  }
  if (invoice.status === "DRAFT" || invoice.status === "VOID") {
    return { outcome: "QUARANTINED", reason: "INVOICE_NOT_PAYABLE" };
  }

  let amount: Dec;
  try {
    amount = roundMoney(dec(event.amount), invoice.currency);
  } catch {
    return { outcome: "QUARANTINED", reason: "NON_POSITIVE_AMOUNT" };
  }
  if (amount.lte(0)) return { outcome: "QUARANTINED", reason: "NON_POSITIVE_AMOUNT" };

  const paid = amountPaid(invoice);
  const balance = invoice.total.minus(paid);

  let newPaid: Dec;
  if (event.kind === "PAYMENT") {
    if (amount.gt(balance)) return { outcome: "QUARANTINED", reason: "OVERPAYMENT" };
    newPaid = paid.plus(amount);
  } else {
    if (amount.gt(paid)) return { outcome: "QUARANTINED", reason: "REFUND_EXCEEDS_PAID" };
    newPaid = paid.minus(amount);
  }

  const hadRefund = event.kind !== "PAYMENT" || invoice.applied.some((p) => p.kind !== "PAYMENT");
  return {
    outcome: "APPLIED",
    amountPaid: newPaid,
    balance: invoice.total.minus(newPaid),
    status: invoiceStatusFor({
      total: invoice.total,
      paid: newPaid,
      dueDate: invoice.dueDate,
      today,
      hadRefund,
    }),
  };
}
