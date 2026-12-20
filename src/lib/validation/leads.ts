import { z } from "zod";
import { id, optionalText, requiredText } from "./common";
import { createLeadSchema, qualifyLeadSchema } from "./lead";
export const statuses = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "DISQUALIFIED",
  "CONVERTED",
  "ARCHIVED",
] as const;
export const sources = ["WEBSITE_FORM", "WHATSAPP", "EMAIL", "PHONE", "OTHER"] as const;
const version = z.number().int().positive();
export const operation = z.enum(["assign", "qualify", "disqualify", "convert", "contacted"]);
export const changes = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("assign"), version, ownerId: id }),
  z.strictObject({
    op: z.literal("qualify"),
    version,
    notes: qualifyLeadSchema.options[0].shape.notes,
  }),
  z.strictObject({
    op: z.literal("disqualify"),
    version,
    reason: qualifyLeadSchema.options[1].shape.reason,
  }),
  z.strictObject({ op: z.literal("convert"), version }),
  z.strictObject({ op: z.literal("contacted"), version }),
]);
export type Change = z.infer<typeof changes>;
export const manual = z.strictObject({ requestId: id, lead: createLeadSchema });
export const admin = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("rule"),
    requestId: id,
    name: requiredText(100),
    priority: z.coerce.number().int().min(1).max(9999),
    strategy: z.enum(["ROUND_ROBIN", "CAPACITY"]),
    teamId: id.optional(),
    sourceId: id.optional(),
    channel: z.enum(sources).optional(),
    serviceInterest: optionalText(200),
  }),
  z.strictObject({ op: z.literal("toggle"), id, enabled: z.boolean() }),
  z.strictObject({
    op: z.literal("form"),
    previous: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,64}$/)
      .nullable(),
  }),
]);
export const filters = z.strictObject({
  status: z.union([z.enum(statuses), z.literal("")]).optional(),
  source: id.or(z.literal("")).optional(),
  owner: z.enum(["mine", ""]).optional(),
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().positive().max(100000).default(1),
});
