import { describe, expect, it } from "vitest";
import {
  GROUP_INFO,
  SETTINGS,
  buildWebhookUrl,
  getSettingDef,
  maskedSecret,
  secretHint,
  settingAad,
  settingsFor,
  validateSettingValue,
} from "../settings-registry";

const def = (key: string) => getSettingDef(key)!;

describe("settings registry", () => {
  it("every key is unique and belongs to a group with the same scope", () => {
    const keys = SETTINGS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of SETTINGS) expect(GROUP_INFO[s.group].scope).toBe(s.scope);
  });

  it("every default value passes its own validation", () => {
    for (const s of SETTINGS.filter((x) => x.defaultValue)) {
      expect(validateSettingValue(s, s.defaultValue!), s.key).toMatchObject({ ok: true });
    }
  });

  it("all tokens, passwords and keys are marked secret", () => {
    for (const s of SETTINGS) {
      if (/token|secret|password|access_key/.test(s.key)) expect(s.secret, s.key).toBe(true);
    }
  });

  it("splits platform and company settings", () => {
    expect(settingsFor("platform").every((s) => s.scope === "platform")).toBe(true);
    expect(settingsFor("organization", "whatsapp").map((s) => s.key)).toContain(
      "whatsapp.access_token",
    );
  });
});

describe("validateSettingValue", () => {
  it("Redis must use TLS", () => {
    expect(validateSettingValue(def("redis.url"), "redis://x:y@host:6379")).toMatchObject({
      ok: false,
    });
    expect(
      validateSettingValue(def("redis.url"), "rediss://default:pw@eu1.upstash.io:6379"),
    ).toMatchObject({ ok: true });
  });

  it("storage endpoint must be https", () => {
    expect(validateSettingValue(def("storage.endpoint"), "http://s3.example.com")).toMatchObject({
      ok: false,
    });
    expect(validateSettingValue(def("storage.endpoint"), "javascript:alert(1)")).toMatchObject({
      ok: false,
    });
  });

  it("checks provider formats", () => {
    expect(validateSettingValue(def("stripe.webhook_secret"), "whsec_abc123")).toMatchObject({
      ok: true,
    });
    expect(validateSettingValue(def("stripe.webhook_secret"), "abc123")).toMatchObject({
      ok: false,
    });
    expect(validateSettingValue(def("whatsapp.phone_number_id"), "1234567890")).toMatchObject({
      ok: true,
    });
    expect(validateSettingValue(def("whatsapp.phone_number_id"), "+94 77 123")).toMatchObject({
      ok: false,
    });
    expect(
      validateSettingValue(def("form.allowed_origins"), "https://alpha.lk, https://beta.lk"),
    ).toMatchObject({ ok: true });
    expect(validateSettingValue(def("form.allowed_origins"), "http://alpha.lk")).toMatchObject({
      ok: false,
    });
  });

  it("numbers, selects, emails and empty values", () => {
    expect(validateSettingValue(def("automation.quote_follow_up_days"), "0")).toMatchObject({
      ok: false,
    });
    expect(validateSettingValue(def("automation.quote_follow_up_days"), "5")).toEqual({
      ok: true,
      value: "5",
    });
    expect(validateSettingValue(def("brand.accent"), "neon")).toMatchObject({ ok: false });
    expect(validateSettingValue(def("email.from_email"), "sales@company.lk")).toMatchObject({
      ok: true,
    });
    expect(validateSettingValue(def("email.from_email"), "   ")).toMatchObject({ ok: false });
    expect(validateSettingValue(def("email.username"), "a\u0000b")).toMatchObject({ ok: false });
  });
});

describe("secrets and webhooks", () => {
  it("only long secrets keep a 4-character hint", () => {
    expect(secretHint("sk_live_51ABCDEFGHIJKLmnop")).toBe("mnop");
    expect(secretHint("short")).toBeNull();
    expect(maskedSecret("mnop")).toBe("••••••••mnop");
    expect(maskedSecret(null)).toBe("••••••••");
  });

  it("encryption AAD binds a secret to its company and key", () => {
    expect(settingAad("organization", "stripe.secret_key", "org-1")).toBe(
      "org:org-1:stripe.secret_key",
    );
    expect(settingAad("platform", "redis.url")).toBe("platform:redis.url");
    expect(() => settingAad("organization", "x")).toThrow();
  });

  it("builds webhook URLs from APP_URL and an unguessable key", () => {
    const key = "Zm9vYmFyYmF6cXV4cXV1eHh5enp6MTIzNDU2Nzg";
    expect(buildWebhookUrl("https://crm.shinzo.lk/some/path", "whatsapp", key)).toBe(
      `https://crm.shinzo.lk/api/v1/webhooks/whatsapp/${key}`,
    );
    expect(() => buildWebhookUrl("https://crm.shinzo.lk", "stripe", "short")).toThrow();
    expect(() =>
      buildWebhookUrl(
        "https://crm.shinzo.lk",
        "stripe",
        "../../etc/passwd/aaaaaaaaaaaaaaaaaaaaaaaa",
      ),
    ).toThrow();
  });
});

it("checks malformed settings, lengths, ports and boolean values", () => {
  for (const [key, value] of [
    ["storage.endpoint", "bad"],
    ["storage.endpoint", "http://example.com"],
    ["system_email.smtp_port", "0"],
    ["system_email.smtp_port", "65536"],
    ["system_email.smtp_port", "1.5"],
    ["system_email.from_email", "bad"],
    ["storage.region", "x".repeat(2001)],
    ["storage.region", " "],
    ["storage.region", "a\nb"],
  ] as const)
    expect(validateSettingValue(def(key), value).ok, key).toBe(false);
  const flag = { ...def("storage.region"), kind: "boolean" as const };
  expect(validateSettingValue(flag, "false").ok).toBe(true);
  expect(validateSettingValue(flag, "1").ok).toBe(false);
});
