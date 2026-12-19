import { describe, expect, it } from "vitest";
import { D } from "../money";
import {
  averageDealSize,
  bookedSales,
  cashCollected,
  leadConversionRate,
  percentLabel,
  winRate,
} from "../metrics";
import { formatDocumentNumber, nextSequence, parseDocumentNumber } from "../numbering";

describe("metrics", () => {
  it("counts converted leads within their original cohort", () => {
    expect(percentLabel(leadConversionRate([{ converted: true }, { converted: false }]))).toBe(
      "50.0%",
    );
  });

  it("win rate = won / (won + lost); open deals ignored", () => {
    const r = winRate([
      { outcome: "WON" },
      { outcome: "WON" },
      { outcome: "LOST" },
      { outcome: "OPEN" },
    ]);
    expect(percentLabel(r)).toBe("66.7%");
  });

  it("zero denominators show N/A", () => {
    expect(percentLabel(winRate([]))).toBe("N/A");
    expect(percentLabel(leadConversionRate([]))).toBe("N/A");
  });

  it("booked sales and average size stay per currency", () => {
    const won = [
      { amount: new D("172870"), currency: "LKR" },
      { amount: new D("100000"), currency: "LKR" },
      { amount: new D("500"), currency: "USD" },
    ];
    expect(bookedSales(won).LKR?.toFixed(2)).toBe("272870.00");
    expect(averageDealSize(won).LKR?.toFixed(2)).toBe("136435.00");
    expect(averageDealSize(won).USD?.toFixed(2)).toBe("500.00");
  });

  it("cash collected subtracts refunds", () => {
    const cash = cashCollected([
      { kind: "PAYMENT", amount: new D("100000"), currency: "LKR" },
      { kind: "REFUND", amount: new D("20000"), currency: "LKR" },
    ]);
    expect(cash.LKR?.toFixed(2)).toBe("80000.00");
  });
});

describe("document numbers", () => {
  it("formats, parses and increments per year", () => {
    expect(formatDocumentNumber("Q", 2026, 7)).toBe("Q-2026-0007");
    expect(parseDocumentNumber("INV-2026-0012")).toEqual({
      prefix: "INV",
      year: 2026,
      sequence: 12,
    });
    expect(nextSequence("Q-2026-0007", 2026)).toBe(8);
    expect(nextSequence("Q-2026-0007", 2027)).toBe(1);
    expect(nextSequence(null, 2026)).toBe(1);
  });
});
