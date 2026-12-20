import { z } from "zod";
import { id } from "@/lib/validation/common";
import { dealRequest, endpoints } from "@/lib/validation/pipeline";
import { apiRoute } from "@/server/http/handler";
import { requireContext, requireCapability } from "@/server/auth/context";
import { writeLimiter, parseAction } from "@/server/auth/request";
import { invalid, notFound } from "@/server/errors";
import { mutate, capabilities } from "@/server/modules/deals/service";
export const POST = apiRoute(
  async (req) => {
    const ctx = await requireContext();
    const parts = new URL(req.url).pathname.split("/");
    const target = id.safeParse(parts.at(-2)),
      action = endpoints.safeParse(parts.at(-1));
    if (
      !target.success ||
      !action.success ||
      (req.headers.has("x-workspace") && req.headers.get("x-workspace") !== ctx.organizationId)
    )
      throw notFound();
    requireCapability(ctx, capabilities[action.data]);
    const body = await parseAction(req, z.record(z.string(), z.unknown()));
    const input = dealRequest.safeParse({ action: action.data, body });
    if (!input.success)
      throw invalid(
        "FIELDS",
        action.data === "close"
          ? "Give evidence or a loss reason of at least three characters."
          : "Check the fields and try again.",
      );
    return Response.json(await mutate(ctx, target.data, input.data));
  },
  { rateLimiter: writeLimiter },
);
