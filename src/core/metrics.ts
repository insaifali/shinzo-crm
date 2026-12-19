/**
 * Report metrics (SYSTEM.md §6.11, spec §13).
 * Zero denominators → null (shown as "N/A"). Money is always per currency.
 */
import { D, type Dec, type Money, sumByCurrency } from "./money";

/** Ratio as a Decimal fraction (0–1) rounded to 4 dp, or null when the denominator is 0. */
export function ratio(numerator: number, denominator: number): Dec | null {
  if (denominator === 0) return null;
  return new D(numerator).dividedBy(denominator).toDecimalPlaces(4);
}

export function percentLabel(value: Dec | null): string {
  return value === null ? "N/A" : `${value.times(100).toDecimalPlaces(1).toFixed(1)}%`;
}

/** Won / (won + lost) for deals CLOSED in the period. */
export function winRate(closed: ReadonlyArray<{ outcome: "WON" | "LOST" | "OPEN" }>): Dec | null {
  const won = closed.filter((d) => d.outcome === "WON").length;
  const lost = closed.filter((d) => d.outcome === "LOST").length;
  return ratio(won, won + lost);
}

/** Leads CREATED in the period (the cohort) that have converted to a deal. */
export function leadConversionRate(cohort: ReadonlyArray<{ converted: boolean }>): Dec | null {
  return ratio(cohort.filter((l) => l.converted).length, cohort.length);
}

export function followUpCompliance(
  tasksDue: ReadonlyArray<{ completedOnTime: boolean }>,
): Dec | null {
  return ratio(tasksDue.filter((t) => t.completedOnTime).length, tasksDue.length);
}

/** Booked sales = value of WON deals by close date, per currency. NOT cash and NOT accounting revenue. */
export function bookedSales(won: ReadonlyArray<Money>): Record<string, Dec> {
  return sumByCurrency(won);
}

/** Cash collected = settled payments minus refunds/reversals, per currency. */
export function cashCollected(
  payments: ReadonlyArray<Money & { kind: "PAYMENT" | "REFUND" | "REVERSAL" }>,
): Record<string, Dec> {
  return sumByCurrency(
    payments.map((p) => ({
      currency: p.currency,
      amount: p.kind === "PAYMENT" ? p.amount : p.amount.negated(),
    })),
  );
}

export function averageDealSize(won: ReadonlyArray<Money>): Record<string, Dec> {
  const totals = sumByCurrency(won);
  const out: Record<string, Dec> = {};
  for (const [currency, total] of Object.entries(totals)) {
    const count = won.filter((w) => w.currency === currency).length;
    out[currency] = total.dividedBy(count).toDecimalPlaces(4);
  }
  return out;
}

/** Whole minutes between two instants (for first-response time). */
export function minutesBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 60_000);
}
