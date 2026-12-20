"use server";
import { revalidatePath } from "next/cache";
import { requireContext, requireCapability } from "@/server/auth/context";
import { writeLimiter } from "@/server/auth/request";
import { newDeal, stageSettings } from "@/lib/validation/pipeline";
import { configure, create } from "@/server/modules/deals/service";
import { invalid, notFound, rateLimited, toSafeError } from "@/server/errors";
export async function save(org: string, action: "create" | "configure", raw: unknown) {
  try {
    const ctx = await requireContext();
    if (ctx.organizationId !== org) throw notFound();
    if (!(await writeLimiter.check("deals:" + ctx.membershipId)).allowed) throw rateLimited();
    if (action === "create") {
      requireCapability(ctx, "deals.write");
      const input = newDeal.safeParse(raw);
      if (!input.success)
        throw invalid(
          "INPUT",
          "Choose a contact or company, a valid amount and a three-letter currency.",
        );
      const id = await create(ctx, input.data);
      revalidatePath("/deals");
      return { href: "/deals/" + id };
    }
    if (action !== "configure") throw notFound();
    requireCapability(ctx, "org.settings.manage");
    const input = stageSettings.safeParse(raw);
    if (!input.success) throw invalid("INPUT", "Check the name, probability and position.");
    await configure(ctx, input.data);
    revalidatePath("/deals", "layout");
    return { saved: true };
  } catch (e) {
    return { error: toSafeError(e, "pipeline").body.error.message };
  }
}
