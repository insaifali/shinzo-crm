"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/server/auth/context";
import { writeLimiter } from "@/server/auth/request";
import { invalid, notFound, rateLimited, toSafeError } from "@/server/errors";
import { workCommand } from "@/lib/validation/work";
import { execute } from "@/server/modules/tasks/service";
export async function save(org: string, raw: unknown) {
  try {
    const ctx = await requireContext();
    if (ctx.organizationId !== org) throw notFound();
    if (!(await writeLimiter.check("work:" + ctx.membershipId)).allowed) throw rateLimited();
    const parsed = workCommand.safeParse(raw);
    if (!parsed.success) throw invalid("FIELDS", "Check the required fields and date.");
    await execute(ctx, parsed.data);
    revalidatePath("/", "layout");
    return { message: "Saved", failed: false };
  } catch (e) {
    return { failed: true, message: toSafeError(e, "tasks").body.error.message };
  }
}
