import { NextResponse } from "next/server";
import { accountAction } from "@/lib/validation/accounts";
import { accountChange } from "@/server/auth/accounts";
import { ACTIVE_ORG_COOKIE, requireUser } from "@/server/auth/context";
import { parseAction, writeLimiter } from "@/server/auth/request";
import { apiRoute } from "@/server/http/handler";

// New users and invitation recipients may not have an active company yet.
export const POST = apiRoute(
  async (req) => {
    const user = await requireUser();
    const input = await parseAction(req, accountAction);
    const result = await accountChange(user, input);
    const response = NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    if (result.organizationId)
      response.cookies.set(ACTIVE_ORG_COOKIE, result.organizationId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.APP_URL?.startsWith("https://"),
        path: "/",
      });
    return response;
  },
  { rateLimiter: writeLimiter },
);
