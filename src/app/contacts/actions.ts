"use server";
import { revalidatePath } from "next/cache";
import { command } from "@/lib/validation/people";
import { execute } from "@/server/modules/contacts";
import type { Preview } from "@/server/modules/contacts/import";
import { requireContext, requireCapability } from "@/server/auth/context";
import { writeLimiter } from "@/server/auth/request";
import { notFound, rateLimited, invalid, toSafeError, conflict } from "@/server/errors";
export type Outcome = {
  message: string;
  href?: string;
  open?: string;
  headers?: string[];
  preview?: Preview[];
  status?: number;
};
export async function submit(org: string, raw: unknown): Promise<Outcome> {
  try {
    const ctx = await requireContext();
    requireCapability(ctx, "contacts.read");
    if (org !== ctx.organizationId) throw notFound();
    if (!(await writeLimiter.check("people:" + ctx.membershipId)).allowed) throw rateLimited();
    const parsed = command.safeParse(raw);
    if (!parsed.success)
      throw invalid("FIELDS", "Check the required fields, email, phone and column choices.");
    const result = await execute(ctx, parsed.data);
    if (!["headers", "preview"].includes(parsed.data.op)) {
      revalidatePath("/contacts", "layout");
      revalidatePath("/companies", "layout");
    }
    return result;
  } catch (e) {
    const safe = toSafeError(
      e &&
        typeof e === "object" &&
        "code" in e &&
        ["P2002", "P2025", "P2034"].includes(String(e.code))
        ? conflict()
        : e,
      "people",
    );
    return { message: safe.body.error.message, status: safe.status };
  }
}
