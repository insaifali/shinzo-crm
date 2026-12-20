import { it, expect, vi } from "vitest";
import { command } from "@/lib/validation/people";
import { normalize } from "./identity";
import { readCsv, spreadsheetCell } from "./import";
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({}));
it("normalizes using the company country and preserves email tags", () => {
  expect(
    normalize(
      { email: " Dot.Name+list@Example.org ", phone: "077 123 4567", channel: "SMS" },
      "LK",
    ),
  ).toEqual([
    { channel: "EMAIL", value: "dot.name+list@example.org" },
    { channel: "SMS", value: "+94771234567" },
  ]);
  expect(() => normalize({ phone: "123" }, "LK")).toThrow("phone");
});
it("reads quoted commas and multiline text without evaluating spreadsheet formulas", () => {
  const { rows } = readCsv('First,Last\r\n"Hello, world","Long\nname"\r\n=1+1,Test');
  expect(rows).toEqual([
    ["Hello, world", "Long\nname"],
    ["=1+1", "Test"],
  ]);
  for (const value of ["=1", "+123", "-10", "@hello", "  =2"])
    expect(spreadsheetCell(value)).toBe("'" + value);
  expect(spreadsheetCell("Regular")).toBe("Regular");
});
it("bounds uploads by rows, encoded bytes and columns", () => {
  expect(readCsv("a\n" + "x\n".repeat(100)).rows).toHaveLength(100);
  for (const csv of [
    "a\n" + "x\n".repeat(101),
    "a\n" + "é".repeat(100000),
    "x,".repeat(30) + "z\n1",
    'a\n"unfinished',
  ])
    expect(() => readCsv(csv)).toThrow("CSV");
});
it("rejects forged owner fields, unconfirmed identities and reused columns", () => {
  const data = { op: "create", firstName: "Example", email: "sample@example.org" };
  expect(command.safeParse(data).success).toBe(false);
  expect(command.safeParse({ ...data, verified: "confirmed", ownerId: "other" }).success).toBe(
    false,
  );
  expect(
    command.safeParse({ op: "preview", csv: "a\nb", mapping: { firstName: 0, email: 0 } }).success,
  ).toBe(false);
});
