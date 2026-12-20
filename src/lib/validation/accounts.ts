import { z } from "zod";
import { currency, email, id, requiredText } from "./common";

export const timezone = requiredText(64).refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});
const logo = z
  .string()
  .max(87384)
  .regex(/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)
  .optional();
export const accountAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      requestId: id,
      name: requiredText(200),
      timezone,
      currency,
      country: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/),
      logo,
      ownerEmail: email.optional(),
    })
    .strict(),
  z.object({ action: z.literal("switch"), organizationId: id }).strict(),
  z
    .object({
      action: z.literal("accept"),
      token: z
        .string()
        .trim()
        .regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
]);
export const memberAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), email, roleId: id }).strict(),
  z
    .object({
      action: z.literal("assign"),
      membershipId: id,
      roleIds: z.array(id).min(1).max(50),
      teamId: id.nullable(),
    })
    .strict(),
  z.object({ action: z.literal("deactivate"), membershipId: id }).strict(),
]);
export type AccountAction = z.infer<typeof accountAction>;
export type MemberAction = z.infer<typeof memberAction>;
