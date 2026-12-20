import { z } from "zod";
import { apiRoute } from "@/server/http/handler";
import { requireContext, requireCapability } from "@/server/auth/context";
import { parseAction, writeLimiter } from "@/server/auth/request";
import { invalid, notFound } from "@/server/errors";
import { operation, changes } from "@/lib/validation/leads";
import { change, permissions } from "@/server/modules/leads/service";
export const POST = apiRoute(
  async (req) => {
    const ctx = await requireContext();
    if (req.headers.has("x-workspace") && req.headers.get("x-workspace") !== ctx.organizationId)
      throw notFound();
    const parts = new URL(req.url).pathname.split("/");
    const id = z.uuid().safeParse(parts.at(-2));
    const op = operation.safeParse(parts.at(-1));
    if (!id.success || !op.success) throw notFound();
    requireCapability(ctx, permissions[op.data]);
    const fields = await parseAction(req, z.record(z.string(), z.unknown()));
    const input = changes.safeParse({ ...fields, op: op.data });
    if ("op" in fields || !input.success)
      throw invalid("FIELDS", "Check the lead version, employee or reason.");
    return Response.json(await change(ctx, id.data, input.data));
  },
  { rateLimiter: writeLimiter },
);
