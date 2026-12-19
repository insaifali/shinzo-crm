import { describe, expect, it } from "vitest";
import { D } from "../money";
import { type InvoiceState, type PaymentEvent, reconcilePayment } from "../reconciliation";

const invoice: InvoiceState = {
  invoiceNumber: "INV-2026-0001",
  currency: "LKR",
  total: new D("172870"),
  status: "ISSUED",
  dueDate: "2027-01-05",
  applied: [],
};

const pay = (patch: Partial<PaymentEvent> = {}): PaymentEvent => ({
  providerTransactionId: "txn_1",
  kind: "PAYMENT",
  amount: "100000",
  currency: "LKR",
  invoiceReference: "INV-2026-0001",
  verified: true,
  ...patch,
});

const TODAY = "2026-12-20";

describe("reconcilePayment — worked example (John pays in two parts)", () => {
  it("first payment of 100,000 → partially paid, balance 72,870", () => {
    const r = reconcilePayment(invoice, pay(), TODAY);
    expect(r).toMatchObject({ outcome: "APPLIED", status: "PARTIALLY_PAID" });
    if (r.outcome === "APPLIED") expect(r.balance.toFixed(2)).toBe("72870.00");
  });

  it("second payment of 72,870 → paid, balance 0", () => {
    const after1 = {
      ...invoice,
      applied: [
        { providerTransactionId: "txn_1", kind: "PAYMENT" as const, amount: new D("100000") },
      ],
    };
    const r = reconcilePayment(
      after1,
      pay({ providerTransactionId: "txn_2", amount: "72870" }),
      TODAY,
    );
    expect(r).toMatchObject({ outcome: "APPLIED", status: "PAID" });
    if (r.outcome === "APPLIED") expect(r.balance.toFixed(2)).toBe("0.00");
  });

  it("the same webhook twice changes nothing", () => {
    const after1 = {
      ...invoice,
      applied: [
        { providerTransactionId: "txn_1", kind: "PAYMENT" as const, amount: new D("100000") },
      ],
    };
    expect(reconcilePayment(after1, pay(), TODAY)).toEqual({ outcome: "DUPLICATE" });
  });
});

describe("reconcilePayment — quarantine anything suspicious", () => {
  it.each([
    [{ verified: false }, "UNVERIFIED_EVENT"],
    [{ currency: "USD" }, "CURRENCY_MISMATCH"],
    [{ invoiceReference: "INV-2026-0099" }, "REFERENCE_MISMATCH"],
    [{ amount: "0" }, "NON_POSITIVE_AMOUNT"],
    [{ amount: "-50" }, "NON_POSITIVE_AMOUNT"],
    [{ amount: "200000" }, "OVERPAYMENT"],
    [{ kind: "REFUND" as const, amount: "10" }, "REFUND_EXCEEDS_PAID"],
  ])("%o → %s", (patch, reason) => {
    expect(reconcilePayment(invoice, pay(patch), TODAY)).toEqual({
      outcome: "QUARANTINED",
      reason,
    });
  });

  it("draft or void invoices cannot take payments", () => {
    expect(reconcilePayment({ ...invoice, status: "VOID" }, pay(), TODAY)).toEqual({
      outcome: "QUARANTINED",
      reason: "INVOICE_NOT_PAYABLE",
    });
  });
});

describe("refunds, reversals and overdue", () => {
  const paidInFull = {
    ...invoice,
    status: "PAID" as const,
    applied: [
      { providerTransactionId: "txn_1", kind: "PAYMENT" as const, amount: new D("172870") },
    ],
  };

  it("a partial refund brings it back to partially paid", () => {
    const r = reconcilePayment(
      paidInFull,
      pay({ providerTransactionId: "rf_1", kind: "REFUND", amount: "20000" }),
      TODAY,
    );
    expect(r).toMatchObject({ outcome: "APPLIED", status: "PARTIALLY_PAID" });
  });

  it("a full reversal → REFUNDED", () => {
    const r = reconcilePayment(
      paidInFull,
      pay({ providerTransactionId: "rv_1", kind: "REVERSAL", amount: "172870" }),
      TODAY,
    );
    expect(r).toMatchObject({ outcome: "APPLIED", status: "REFUNDED" });
  });

  it("partial payment after the due date → OVERDUE", () => {
    const r = reconcilePayment(invoice, pay(), "2027-01-10");
    expect(r).toMatchObject({ outcome: "APPLIED", status: "OVERDUE" });
  });
});

it("quarantines malformed amounts even on verified events", () => {
  expect(reconcilePayment(invoice, pay({ amount: "1e3" }), TODAY)).toMatchObject({
    outcome: "QUARANTINED",
    reason: "NON_POSITIVE_AMOUNT",
  });
});

it("allows a replacement payment after a reversal", () => {
  const applied: InvoiceState["applied"] = [
    { providerTransactionId: "initial", kind: "PAYMENT", amount: invoice.total },
    { providerTransactionId: "reversed", kind: "REVERSAL", amount: invoice.total },
  ];
  const result = reconcilePayment(
    { ...invoice, applied, status: "REFUNDED" },
    pay({ amount: "172870" }),
    TODAY,
  );
  expect(result).toMatchObject({ outcome: "APPLIED", status: "PAID" });
});
