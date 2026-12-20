"use server";
import { revalidatePath } from "next/cache";
import { edit } from "@/lib/validation/settings";
import { GROUP_INFO, WEBHOOK_PROVIDERS, getSettingDef } from "@/core/settings-registry";
import { requireContext, requireCapability } from "@/server/auth/context";
import { operator, companyEdit, suspend } from "@/server/settings-admin";
import { writeLimiter } from "@/server/auth/request";
import { checkConnection } from "@/server/connections";
import {
  setOrganizationSetting,
  setPlatformSetting,
  regenerateOrganizationSecret,
} from "@/server/settings";
import { notFound, rateLimited, toSafeError, invalid } from "@/server/errors";

export type Result = {
  ok: boolean;
  message: string;
  token?: string;
  limited?: boolean;
  status?: number;
};
export async function change(scope: string, raw: unknown): Promise<Result> {
  try {
    const admin = scope === "platform" ? await operator() : null;
    const ctx = admin ? null : await requireContext();
    if (ctx && scope !== ctx.organizationId) throw notFound();
    if (!(await writeLimiter.check("settings:" + (admin?.userId ?? ctx?.membershipId))).allowed)
      throw rateLimited();
    const parsed = edit.safeParse(raw);
    if (!parsed.success)
      throw invalid("FIELDS", "Check your fields, timezone, country, currency and working days.");
    const input = parsed.data;
    if (admin) {
      if (input.op === "suspend") await suspend(admin, input.id);
      else if (input.op === "set") await setPlatformSetting(admin, input.key, input.value);
      else if (input.op === "test" && GROUP_INFO[input.group].scope === "platform")
        return checkConnection(input.group);
      else throw notFound();
    } else if (ctx) {
      if (input.op === "set") {
        if (getSettingDef(input.key)?.group === "general") throw notFound();
        await setOrganizationSetting(ctx, input.key, input.value);
      } else if (input.op === "test") {
        requireCapability(ctx, "integrations.manage");
        if (
          GROUP_INFO[input.group].scope !== "organization" ||
          ["general", "branding"].includes(input.group)
        )
          throw notFound();
        return checkConnection(input.group, ctx.organizationId);
      } else if (input.op === "token") {
        requireCapability(ctx, "integrations.manage");
        const key = WEBHOOK_PROVIDERS[input.provider].handshakeToken;
        if (!key) throw notFound();
        const token = await regenerateOrganizationSecret(ctx, key);
        revalidatePath("/settings/integrations");
        return { ok: true, message: "Copy now. This token is shown only once.", token };
      } else if (input.op !== "suspend") await companyEdit(ctx, input);
      else throw notFound();
    }
    revalidatePath("/", "layout");
    return { ok: true, message: "Saved" };
  } catch (error) {
    const safe = toSafeError(error, "settings");
    return { ok: false, status: safe.status, message: safe.body.error.message };
  }
}
