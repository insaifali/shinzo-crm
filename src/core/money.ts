/**
 * Money helpers. ALL money in this app goes through here.
 *
 * Rules (SYSTEM.md §6.1):
 *  - Never use JavaScript `number` for money. Use Decimal (decimal.js) in code
 *    and Decimal(19,4) columns in the database.
 *  - Round only at defined points (per quote line, per payment) using
 *    ROUND_HALF_UP to the currency's minor unit (LKR 2 dp, JPY 0 dp).
 *  - Never add amounts in different currencies.
 */
import Decimal from "decimal.js";

/** Decimal configured for money: high precision, half-up rounding. */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;
export type MoneyInput = string | Dec | Decimal;

export class MoneyError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "MoneyError";
  }
}

const CURRENCY_RE = /^[A-Z]{3}$/;

export function assertCurrency(code: string): string {
  if (!CURRENCY_RE.test(code)) {
    throw new MoneyError("INVALID_CURRENCY", `Invalid currency code: ${code}`);
  }
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
  } catch {
    throw new MoneyError("INVALID_CURRENCY", `Unknown currency code: ${code}`);
  }
  return code;
}

/** Number of minor-unit digits for a currency (LKR → 2, JPY → 0). From ISO 4217 via Intl. */
export function currencyDecimals(code: string): number {
  assertCurrency(code);
  return (
    new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

/**
 * Parse a money/quantity value. Accepts strings ("1250.50") or Decimals.
 * Integers given as `number` are accepted; fractional numbers are rejected
 * because they may already carry floating-point error.
 */
export function dec(value: MoneyInput | number): Dec {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new MoneyError("FLOAT_NOT_ALLOWED", "Pass fractional amounts as strings, not numbers");
    }
    return new D(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
      throw new MoneyError("INVALID_AMOUNT", `Not a valid amount: "${value}"`);
    }
    return new D(trimmed);
  }
  const d = new D(value.toString());
  if (!d.isFinite()) throw new MoneyError("INVALID_AMOUNT", "Amount must be finite");
  return d;
}

/** Round to the currency's minor unit, half-up. */
export function roundMoney(amount: MoneyInput, currency: string): Dec {
  return dec(amount).toDecimalPlaces(currencyDecimals(currency), D.ROUND_HALF_UP);
}

/** 1250.5 LKR → 125050n (cents). Throws if the amount has more precision than the currency allows. */
export function toMinorUnits(amount: MoneyInput, currency: string): bigint {
  const dp = currencyDecimals(currency);
  const d = dec(amount);
  if (d.decimalPlaces() > dp) {
    throw new MoneyError("TOO_PRECISE", `${currency} allows ${dp} decimal places`);
  }
  return BigInt(d.times(new D(10).pow(dp)).toFixed(0));
}

export function fromMinorUnits(minor: bigint, currency: string): Dec {
  const dp = currencyDecimals(currency);
  return new D(minor.toString()).dividedBy(new D(10).pow(dp));
}

export interface Money {
  amount: Dec;
  currency: string;
}

/** Sum amounts grouped by currency. Never mixes currencies. */
export function sumByCurrency(items: ReadonlyArray<Money>): Record<string, Dec> {
  const totals: Record<string, Dec> = {};
  for (const item of items) {
    assertCurrency(item.currency);
    totals[item.currency] = (totals[item.currency] ?? new D(0)).plus(item.amount);
  }
  return totals;
}

export function assertSameCurrency(a: string, b: string): void {
  if (a !== b) throw new MoneyError("CURRENCY_MISMATCH", `Currency mismatch: ${a} vs ${b}`);
}

/** Display only. Never parse a formatted string back into money. */
export function formatMoney(amount: MoneyInput, currency: string, locale = "en-LK"): string {
  const dp = currencyDecimals(currency);
  const rounded = roundMoney(amount, currency);
  // Intl takes a string for exact formatting of large/precise values.
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
  }).format(rounded.toFixed(dp) as unknown as number);
}

/** Fixed string for storage/transport, e.g. "1250.5000" for Decimal(19,4). */
export function toStorage(amount: MoneyInput): string {
  return dec(amount).toFixed(4);
}
