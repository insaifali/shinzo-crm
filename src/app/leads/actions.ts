"use server";
import { revalidatePath } from "next/cache";
import { requireCapability, requireContext } from "@/server/auth/context";
import { writeLimiter } from "@/server/auth/request";
import { invalid, notFound, rateLimited, toSafeError } from "@/server/errors";
import { admin, manual } from "@/lib/validation/leads";
import { configure, create } from "@/server/modules/leads/service";

export async function save(org: string, raw: unknown) {
  try {
    const ctx = await requireContext();
    if (ctx.organizationId !== org) throw notFound();
    if (!(await writeLimiter.check("leads:" + ctx.membershipId)).allowed) throw rateLimited();
    const parsed = admin.safeParse(raw);
    if (parsed.success) {
      await configure(ctx, parsed.data);
      revalidatePath(parsed.data.op === "form" ? "/settings/integrations" : "/leads/routing");
      return { message: "Saved" };
    }
    requireCapability(ctx, "leads.write");
    const data = manual.safeParse(raw);
    if (!data.success) throw invalid("FIELDS", "Check the required fields, budget and currency.");
    await create(ctx, data.data);
    revalidatePath("/leads");
    return {
      message:
        "Lead created. It will appear in the assigned employee’s list or the unassigned queue.",
      created: true,
    };
  } catch (e) {
    return { message: toSafeError(e, "leads").body.error.message, failed: true };
  }
}
