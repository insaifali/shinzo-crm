import { memberAction } from "@/lib/validation/accounts";
import { changeMember, membersContext } from "@/server/auth/accounts";
import { parseAction, writeLimiter } from "@/server/auth/request";
import { apiRoute } from "@/server/http/handler";

export const POST = apiRoute(
  async (req) => {
    const ctx = await membersContext();
    const result = await changeMember(ctx, await parseAction(req, memberAction));
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  },
  { rateLimiter: writeLimiter },
);
