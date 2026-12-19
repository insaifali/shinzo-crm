import { describe, expect, it } from "vitest";
import {
  D,
  MoneyError,
  currencyDecimals,
  dec,
  formatMoney,
  fromMinorUnits,
  roundMoney,
  sumByCurrency,
  toMinorUnits,
} from "../money";

describe("money", () => {
  it("knows minor units per currency (ISO 4217)", () => {
    expect(currencyDecimals("LKR")).toBe(2);
    expect(currencyDecimals("USD")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
  });

  it("rejects invalid currency codes", () => {
    expect(() => currencyDecimals("lkr")).toThrow(MoneyError);
    expect(() => currencyDecimals("XYZQ")).toThrow(MoneyError);
  });

  it("avoids floating point error: 0.1 + 0.2 = 0.3 exactly", () => {
    expect(dec("0.1").plus(dec("0.2")).equals(dec("0.3"))).toBe(true);
  });

  it("refuses fractional JS numbers (they may already be wrong)", () => {
    expect(() => dec(0.1)).toThrow(/strings/);
    expect(dec(5).toString()).toBe("5");
  });

  it("rejects junk input", () => {
    expect(() => dec("12abc")).toThrow(MoneyError);
    expect(() => dec("")).toThrow(MoneyError);
    expect(() => dec("1e5")).toThrow(MoneyError);
  });

  it("rounds half-up to the currency's minor unit", () => {
    expect(roundMoney("10.005", "LKR").toFixed(2)).toBe("10.01");
    expect(roundMoney("10.004", "LKR").toFixed(2)).toBe("10.00");
    expect(roundMoney("1500.5", "JPY").toFixed(0)).toBe("1501");
  });

  it("converts to and from minor units", () => {
    expect(toMinorUnits("1250.50", "LKR")).toBe(125050n);
    expect(toMinorUnits("1500", "JPY")).toBe(1500n);
    expect(fromMinorUnits(125050n, "LKR").toFixed(2)).toBe("1250.50");
    expect(() => toMinorUnits("1.005", "LKR")).toThrow(/decimal places/);
  });

  it("sums per currency and never mixes currencies", () => {
    const totals = sumByCurrency([
      { amount: new D("100.50"), currency: "LKR" },
      { amount: new D("200"), currency: "LKR" },
      { amount: new D("1500"), currency: "JPY" },
    ]);
    expect(totals.LKR?.toFixed(2)).toBe("300.50");
    expect(totals.JPY?.toFixed(0)).toBe("1500");
  });

  it("formats for display", () => {
    expect(formatMoney("172870", "LKR", "en-US")).toMatch(/172,870\.00/);
    expect(formatMoney("1500000", "JPY", "en-US")).toMatch(/1,500,000$/);
  });
});
