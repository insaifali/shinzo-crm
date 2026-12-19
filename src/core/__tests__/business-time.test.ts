import { describe, expect, it } from "vitest";
import { addBusinessDays, followUpDate, isBusinessDay, localDate } from "../business-time";

const cal = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-12-25"] };

describe("business days", () => {
  it("Fri 18 Dec + 3 business days = Wed 23 Dec (skips the weekend)", () => {
    expect(addBusinessDays("2026-12-18", 3, cal)).toBe("2026-12-23");
  });

  it("Tue 22 Dec + 3 business days = Mon 28 Dec (skips Christmas and the weekend)", () => {
    expect(addBusinessDays("2026-12-22", 3, cal)).toBe("2026-12-28");
  });

  it("n = 0 returns the start date", () => {
    expect(addBusinessDays("2026-12-19", 0, cal)).toBe("2026-12-19");
  });

  it("knows weekends and holidays", () => {
    expect(isBusinessDay("2026-12-19", cal)).toBe(false); // Saturday
    expect(isBusinessDay("2026-12-25", cal)).toBe(false); // holiday
    expect(isBusinessDay("2026-12-24", cal)).toBe(true);
  });

  it("rejects impossible dates", () => {
    expect(() => addBusinessDays("2026-02-30", 1, cal)).toThrow();
  });
});

describe("timezones", () => {
  it("an instant late on Friday UTC is already Saturday in Colombo", () => {
    const instant = new Date("2026-12-18T19:00:00Z"); // 00:30 Sat in Asia/Colombo (UTC+5:30)
    expect(localDate(instant, "Asia/Colombo")).toBe("2026-12-19");
    expect(localDate(instant, "UTC")).toBe("2026-12-18");
  });

  it("quote sent Friday 4pm Colombo → follow up Wednesday", () => {
    const sentAt = new Date("2026-12-18T10:30:00Z"); // 16:00 Colombo
    expect(followUpDate(sentAt, "Asia/Colombo", 3, cal)).toBe("2026-12-23");
  });
});
