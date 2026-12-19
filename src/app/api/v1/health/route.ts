import { apiRoute } from "@/server/http/handler";

/** Liveness check for hosting/monitoring. Returns nothing sensitive. */
export const GET = apiRoute(async () =>
  Response.json(
    { status: "ok", time: new Date().toISOString() },
    { headers: { "cache-control": "no-store" } },
  ),
);
