import { apiRoute, clientIpHash } from "@/server/http/handler";
import { RATE_LIMITS, createMemoryRateLimiter } from "@/server/rate-limit";
import { invalid } from "@/server/errors";
import { inquiry } from "@/server/modules/leads/website";
const limit = 64000;
export const POST = apiRoute(
  async (req) => {
    const bad = () => invalid("FORM", "Use a smaller, valid form submission.");
    const type = req.headers.get("content-type")?.split(";")[0]?.trim();
    if (!req.body || Number(req.headers.get("content-length")) > limit) throw bad();
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw bad();
      }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    let body: unknown;
    if (type === "application/json") {
      try {
        body = JSON.parse(text);
      } catch {
        throw bad();
      }
    } else if (type === "application/x-www-form-urlencoded") {
      const fields = new URLSearchParams(text);
      for (const name of ["phone", "email", "serviceInterest"])
        if (!fields.get(name)) fields.delete(name);
      body = {
        ...Object.fromEntries(fields),
        consentToContact: fields.get("consentToContact") === "true",
        marketingOptIn: fields.get("marketingOptIn") === "true",
      };
    } else throw bad();
    const message = await inquiry(
      new URL(req.url).pathname.split("/").at(-1)!,
      req.headers.get("origin"),
      body,
    );
    return type === "application/json"
      ? Response.json({ message })
      : new Response(message, {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
  },
  {
    allowCrossOrigin: true,
    rateLimiter: createMemoryRateLimiter(RATE_LIMITS.publicForm),
    rateLimitKey: clientIpHash,
  },
);
