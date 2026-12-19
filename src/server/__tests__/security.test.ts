import { randomBytes, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AppError, notFound, toSafeError } from "../errors";
import { redact } from "../logger";
import { createMemoryRateLimiter } from "../rate-limit";
import { buildCsp } from "../security/csp";
import { decryptSecret, encryptSecret, parseKey } from "../security/crypto";
import { isFreshTimestamp, verifyHmacSignature } from "../security/webhook-signature";
import { isSameOrigin } from "../http/origin";
import { TenantScopeError, scopeArgs } from "../tenant-scope";

const ORG = "org-a";

describe("tenant scope", () => {
  it("adds organizationId to unique lookups", () => {
    expect(scopeArgs("Contact", "findUnique", { where: { id: "c1" } }, ORG)).toEqual({
      where: { id: "c1", organizationId: ORG },
    });
  });

  it("wraps list filters with AND so callers can't remove it", () => {
    expect(
      scopeArgs(
        "Lead",
        "findMany",
        { where: { OR: [{ status: "NEW" }, { organizationId: "org-b" }] } },
        ORG,
      ),
    ).toEqual({
      where: {
        AND: [{ OR: [{ status: "NEW" }, { organizationId: "org-b" }] }, { organizationId: ORG }],
      },
    });
    expect(scopeArgs("Lead", "count", undefined, ORG)).toEqual({ where: { organizationId: ORG } });
  });

  it("stamps creates and refuses a different organization", () => {
    expect(scopeArgs("Task", "create", { data: { title: "Call John" } }, ORG)).toEqual({
      data: { title: "Call John", organizationId: ORG },
    });
    expect(() => scopeArgs("Task", "create", { data: { organizationId: "org-b" } }, ORG)).toThrow(
      TenantScopeError,
    );
    expect(() =>
      scopeArgs("Deal", "update", { where: { id: "d1" }, data: { organizationId: "org-b" } }, ORG),
    ).toThrow(TenantScopeError);
  });

  it("scopes createMany and upsert", () => {
    const many = scopeArgs(
      "Activity",
      "createMany",
      { data: [{ summary: "a" }, { summary: "b" }] },
      ORG,
    ) as { data: object[] };
    expect(many.data.every((d) => (d as { organizationId: string }).organizationId === ORG)).toBe(
      true,
    );
    const up = scopeArgs(
      "Contact",
      "upsert",
      { where: { id: "c1" }, create: { firstName: "J" }, update: {} },
      ORG,
    );
    expect(up).toMatchObject({
      where: { id: "c1", organizationId: ORG },
      create: { organizationId: ORG },
    });
  });

  it("leaves global models alone and requires an org", () => {
    expect(scopeArgs("User", "findUnique", { where: { id: "u1" } }, ORG)).toEqual({
      where: { id: "u1" },
    });
    expect(() => scopeArgs("Contact", "findMany", {}, "")).toThrow(TenantScopeError);
  });
});

describe("safe errors", () => {
  it("unknown errors never leak details", () => {
    const { status, body } = toSafeError(
      new Error('relation "contacts" does not exist at db.internal:5432'),
      "corr-1",
    );
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toMatch(/contacts|5432|db\.internal/);
    expect(body.error.correlationId).toBe("corr-1");
  });

  it("app errors keep their status and public message", () => {
    expect(toSafeError(notFound(), "c").status).toBe(404);
    expect(toSafeError(new AppError(422, "X", "Nice message"), "c").body.error.message).toBe(
      "Nice message",
    );
  });
});

describe("log redaction", () => {
  it("removes secrets, bodies and masks emails/long numbers", () => {
    const out = redact({
      password: "hunter2",
      accessToken: "abc",
      headers: { authorization: "Bearer x", cookie: "s=1" },
      body: "Hi, my card is 4111111111111111",
      note: "contact john@restaurant.lk or 0771234567",
    }) as Record<string, unknown>;
    expect(out.password).toBe("[redacted]");
    expect(out.accessToken).toBe("[redacted]");
    expect(out.body).toBe("[redacted]");
    expect(JSON.stringify(out)).not.toMatch(/hunter2|Bearer|john@|0771234567/);
    expect(out.note).toContain("j***@restaurant.lk");
  });
});

describe("rate limiting", () => {
  it("blocks after the limit and resets after the window", async () => {
    let now = 0;
    const rl = createMemoryRateLimiter({ limit: 2, windowMs: 1000 }, () => now);
    expect((await rl.check("ip")).allowed).toBe(true);
    expect((await rl.check("ip")).allowed).toBe(true);
    expect((await rl.check("ip")).allowed).toBe(false);
    expect((await rl.check("other-ip")).allowed).toBe(true);
    now = 1001;
    expect((await rl.check("ip")).allowed).toBe(true);
  });
});

describe("CSP", () => {
  it("uses a nonce, blocks framing and objects; no unsafe-eval in production", () => {
    const prod = buildCsp({ nonce: "abc123", isDev: false });
    expect(prod).toContain("'nonce-abc123'");
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).not.toContain("unsafe-eval");
    expect(buildCsp({ nonce: "n", isDev: true })).toContain("'unsafe-eval'");
    expect(prod).not.toContain("upgrade-insecure-requests"); // plain http (local npm start) keeps working
    expect(buildCsp({ nonce: "n", isDev: false, https: true })).toContain(
      "upgrade-insecure-requests",
    );
  });
});

describe("encryption at rest", () => {
  const key = parseKey(randomBytes(32).toString("base64"));

  it("round-trips and binds to the record", () => {
    const blob = encryptSecret("provider-token-123", key, "integration:abc");
    expect(blob.toString("utf8")).not.toContain("provider-token-123");
    expect(decryptSecret(blob, key, "integration:abc")).toBe("provider-token-123");
    expect(() => decryptSecret(blob, key, "integration:other")).toThrow();
  });

  it("detects tampering and wrong keys", () => {
    const blob = encryptSecret("secret", key, "x");
    blob[blob.length - 1]! ^= 1;
    expect(() => decryptSecret(blob, key, "x")).toThrow();
    expect(() => parseKey("dG9vLXNob3J0")).toThrow(/32 bytes/);
  });
});

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const raw = '{"event":"payment.succeeded"}';
  const sig = createHmac("sha256", secret).update(raw).digest("hex");

  it("accepts the right signature and rejects everything else", () => {
    expect(
      verifyHmacSignature({ rawBody: raw, signature: `sha256=${sig}`, secret, prefix: "sha256=" }),
    ).toBe(true);
    expect(
      verifyHmacSignature({
        rawBody: raw + " ",
        signature: `sha256=${sig}`,
        secret,
        prefix: "sha256=",
      }),
    ).toBe(false);
    expect(verifyHmacSignature({ rawBody: raw, signature: null, secret })).toBe(false);
    expect(verifyHmacSignature({ rawBody: raw, signature: "zz", secret })).toBe(false);
  });

  it("rejects stale timestamps (replay)", () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0);
    expect(isFreshTimestamp(now / 1000 - 60, now)).toBe(true);
    expect(isFreshTimestamp(now / 1000 - 3600, now)).toBe(false);
  });
});

describe("CSRF origin check", () => {
  it("allows safe methods and same-origin writes only", () => {
    expect(isSameOrigin("GET", null, "http://localhost:3000")).toBe(true);
    expect(isSameOrigin("POST", "http://localhost:3000", "http://localhost:3000")).toBe(true);
    expect(isSameOrigin("POST", "https://evil.example", "http://localhost:3000")).toBe(false);
    expect(isSameOrigin("DELETE", null, "http://localhost:3000")).toBe(false);
  });
});
