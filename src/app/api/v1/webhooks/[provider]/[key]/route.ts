import { timingSafeEqual } from "node:crypto";
import { apiRoute, clientIpHash } from "@/server/http/handler";
import { provider } from "@/lib/validation/settings";
import { WEBHOOK_PROVIDERS, isValidWebhookKey } from "@/core/settings-registry";
import { notFound } from "@/server/errors";
import { readOrganizationSetting } from "@/server/settings";
import { webhookTarget } from "@/server/settings-admin";
import { createMemoryRateLimiter, RATE_LIMITS } from "@/server/rate-limit";
const options = {
  rateLimiter: createMemoryRateLimiter(RATE_LIMITS.webhook),
  rateLimitKey: clientIpHash,
};
async function resolve(req: Request) {
  const url = new URL(req.url);
  const parts = url.pathname.split("/");
  const p = provider.safeParse(parts.at(-2));
  const key = parts.at(-1);
  if (!p.success || !key || !isValidWebhookKey(key)) throw notFound();
  const target = await webhookTarget(p.data, key);
  return { target, params: url.searchParams, handshake: WEBHOOK_PROVIDERS[p.data].handshakeToken };
}
export const GET = apiRoute(async (req) => {
  const { target, params, handshake } = await resolve(req);
  const challenge = params.get("hub.challenge");
  if (
    !handshake ||
    params.get("hub.mode") !== "subscribe" ||
    !challenge ||
    !/^\d{1,128}$/.test(challenge)
  )
    throw notFound();
  const expected = await readOrganizationSetting(target.organizationId, handshake);
  const supplied = Buffer.from(params.get("hub.verify_token") ?? "");
  if (
    !expected ||
    supplied.length !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(expected), supplied)
  )
    throw notFound();
  return new Response(challenge, {
    headers: { "cache-control": "no-store", "content-type": "text/plain" },
  });
}, options);
// Signed event consumers arrive in the messaging and payment phases. Never acknowledge unsigned data.
export const POST = apiRoute(async (req) => {
  await resolve(req);
  throw notFound();
}, options);
