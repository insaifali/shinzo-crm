import { describe, expect, it } from "vitest";
import { normalizeEmail, normalizePhone, resolveIdentity, type KnownIdentity } from "../identity";

describe("normalization", () => {
  it("emails: trim and lower-case only", () => {
    expect(normalizeEmail("  John.Perera@Example.COM ")).toBe("john.perera@example.com");
    expect(normalizeEmail("john+offers@gmail.com")).toBe("john+offers@gmail.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });

  it("phones: Sri Lankan local formats become E.164", () => {
    expect(normalizePhone("077 123 4567", "LK")).toBe("+94771234567");
    expect(normalizePhone("+94 77 123 4567")).toBe("+94771234567");
    expect(normalizePhone("0094771234567", "LK")).toBe("+94771234567");
  });

  it("phones: other countries and invalid numbers", () => {
    expect(normalizePhone("090-1234-5678", "JP")).toBe("+819012345678");
    expect(normalizePhone("12345", "LK")).toBeNull();
    expect(normalizePhone("hello", "LK")).toBeNull();
  });
});

describe("resolveIdentity", () => {
  const known: KnownIdentity[] = [
    { contactId: "c-john", channel: "PHONE", value: "+94771234567", verified: true },
    { contactId: "c-john", channel: "EMAIL", value: "john@restaurant.lk", verified: true },
    { contactId: "c-mary", channel: "EMAIL", value: "mary@cafe.lk", verified: true },
    { contactId: "c-unverified", channel: "EMAIL", value: "spoof@x.lk", verified: false },
  ];

  it("WhatsApp from John's phone matches John (phone-like channels share numbers)", () => {
    expect(resolveIdentity([{ channel: "WHATSAPP", value: "+94771234567" }], known)).toEqual({
      kind: "MATCH",
      contactId: "c-john",
    });
  });

  it("unknown identifiers → new contact", () => {
    expect(resolveIdentity([{ channel: "EMAIL", value: "new@person.lk" }], known)).toEqual({
      kind: "NEW",
    });
  });

  it("unverified identities are never used to match", () => {
    expect(resolveIdentity([{ channel: "EMAIL", value: "spoof@x.lk" }], known)).toEqual({
      kind: "NEW",
    });
  });

  it("identifiers pointing at two different people → ambiguous (a human decides)", () => {
    expect(
      resolveIdentity(
        [
          { channel: "PHONE", value: "+94771234567" },
          { channel: "EMAIL", value: "mary@cafe.lk" },
        ],
        known,
      ),
    ).toEqual({ kind: "AMBIGUOUS", contactIds: ["c-john", "c-mary"] });
  });
});
