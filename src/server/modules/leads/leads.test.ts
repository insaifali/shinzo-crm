import { expect, it, vi } from "vitest";
import { changes, manual } from "@/lib/validation/leads";
import { checkLeadTransition } from "@/core/lead-rules";
import { randomUUID } from "node:crypto";
import { POST } from "@/app/api/v1/forms/[formKey]/route";
vi.mock("server-only", () => ({}));
vi.mock("./website", () => ({ inquiry: vi.fn(async () => "Thank you") }));
it("rejects automated qualification and ignores no extra command fields", () => {
  expect(checkLeadTransition({ from: "NEW", to: "QUALIFIED", actor: "AUTOMATION" })).toMatchObject({
    ok: false,
    code: "HUMAN_DECISION_REQUIRED",
  });
  expect(changes.safeParse({ op: "qualify", version: 1, actor: "USER" }).success).toBe(false);
  expect(changes.safeParse({ op: "qualify", version: 1 }).success).toBe(true);
  expect(changes.safeParse({ op: "disqualify", version: 1, reason: " " }).success).toBe(false);
  expect(changes.safeParse({ op: "convert", version: 1, stageId: randomUUID() }).success).toBe(
    false,
  );
});
it("requires a currency with budget and rejects supplied owners", () => {
  const lead = { contactId: randomUUID(), sourceKey: "manual", budget: "120.90" };
  const requestId = randomUUID();
  expect(manual.safeParse({ requestId, lead }).success).toBe(false);
  expect(manual.safeParse({ requestId, lead: { ...lead, budgetCurrency: "LKR" } }).success).toBe(
    true,
  );
  expect(
    manual.safeParse({ requestId, lead: { ...lead, budgetCurrency: "LKR", ownerId: randomUUID() } })
      .success,
  ).toBe(false);
});
it("caps body size and rate limits public submissions across keys", async () => {
  const send = (body: string) =>
    POST(
      new Request("https://example.org/api/v1/forms/" + randomUUID(), {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      }),
    );
  expect((await send("a".repeat(64001))).status).toBe(422);
  for (let i = 0; i < 9; i++) expect((await send("{}")).status).toBe(200);
  expect((await send("{}")).status).toBe(429);
});
